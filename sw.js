/* BECKHAM WAQAR — العمل بدون إنترنت
   shell: هيكل التطبيق (يتجدد مع كل نسخة)
   data:  نصوص القرآن/الترجمات/التفسير/الحديث/الخطوط (تفضل محفوظة)
   media: صفحات المصحف والتلاوات اللي اتفتحت/اتسمعت (تفضل محفوظة) */
const SHELL='beckham-waqar-v4';
const DATA='beckham-waqar-data-v1';
const MEDIA='beckham-waqar-media-v1';
const SHELL_ASSETS=['./','index.html','manifest.json','icon-192.png','icon-512.png','salawat.mp3'];
const FONT_CSS='https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&family=Amiri:ital,wght@0,400;0,700;1,400&family=Scheherazade+New:wght@400;700&display=swap';
const LIVE_HOSTS=['radio.xecod.com','n12.radiojar.com'];
const DATA_HOSTS=['api.alquran.cloud','cdn.jsdelivr.net','raw.githubusercontent.com','buruja.com','www.mp3quran.net','fonts.googleapis.com','fonts.gstatic.com'];
const MUSHAF_HOSTS=['android.quran.com','files.quran.app'];

async function cacheFonts(){
  try{
    const cache=await caches.open(DATA);
    const res=await fetch(FONT_CSS);
    if(!res.ok)return;
    const css=await res.clone().text();
    await cache.put(FONT_CSS,res);
    const urls=[...css.matchAll(/url\((https:[^)]+)\)/g)].map(m=>m[1]);
    await Promise.all(urls.map(async u=>{
      try{
        if(await cache.match(u,{ignoreVary:true}))return;
        const r=await fetch(u);
        if(r.ok)await cache.put(u,r);
      }catch(e){}
    }));
  }catch(e){}
}

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const cache=await caches.open(SHELL);
    await cache.addAll(SHELL_ASSETS);
    await cacheFonts();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    /* نقل أي بيانات/وسائط من كاش النسخ القديمة قبل مسحها */
    const keys=await caches.keys();
    for(const k of keys){
      if(k===SHELL||k===DATA||k===MEDIA)continue;
      try{
        const old=await caches.open(k);
        const reqs=await old.keys();
        for(const req of reqs){
          const url=new URL(req.url);
          if(url.origin===self.location.origin)continue;
          const target=(MUSHAF_HOSTS.includes(url.hostname)||/\.mp3($|\?)/.test(url.pathname))?MEDIA:DATA;
          const dest=await caches.open(target);
          if(!(await dest.match(req,{ignoreVary:true}))){
            const res=await old.match(req,{ignoreVary:true});
            if(res)await dest.put(req,res);
          }
        }
      }catch(err){}
      await caches.delete(k);
    }
    await clients.claim();
  })());
});

async function cacheFirst(req,cacheName){
  const cache=await caches.open(cacheName);
  const hit=await cache.match(req,{ignoreVary:true});
  if(hit)return hit;
  const res=await fetch(req);
  if(res&&(res.ok||res.type==='opaque')){
    try{await cache.put(req,res.clone())}catch(e){}
  }
  return res;
}

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);

  /* الإذاعة المباشرة: بث حي، ما يتخزنش أبدًا */
  if(LIVE_HOSTS.includes(url.hostname))return;

  /* فتح التطبيق: من الكاش أولًا عشان يشتغل من غير نت */
  if(req.mode==='navigate'){
    e.respondWith((async()=>{
      const cache=await caches.open(SHELL);
      const hit=await cache.match('index.html',{ignoreVary:true});
      const net=fetch(req).then(async res=>{
        if(res&&res.ok){try{await cache.put('index.html',res.clone())}catch(err){}}
        return res;
      }).catch(()=>null);
      if(hit){e.waitUntil(net);return hit}
      return (await net)||hit||Response.error();
    })());
    return;
  }

  /* ملفات التطبيق نفسه */
  if(url.origin===self.location.origin){
    e.respondWith((async()=>{
      const cache=await caches.open(SHELL);
      const hit=await cache.match(req,{ignoreVary:true});
      if(hit){
        e.waitUntil(fetch(req).then(async res=>{
          if(res&&res.ok)await cache.put(req,res.clone());
        }).catch(()=>{}));
        return hit;
      }
      const res=await fetch(req);
      if(res&&res.ok){try{await cache.put(req,res.clone())}catch(err){}}
      return res;
    })());
    return;
  }

  /* صفحات المصحف: اللي اتفتح يتخزن ويشتغل أوفلاين */
  if(MUSHAF_HOSTS.includes(url.hostname)){
    e.respondWith(cacheFirst(req,MEDIA));
    return;
  }

  /* الصوتيات (تلاوات/أذان): لو متخزنة كاملة تتسمع أوفلاين،
     ولو لا، الشبكة زي ما هي (طلبات Range ما بتتخزنش ناقصة) */
  if(/\.mp3($|\?)/.test(url.pathname)||req.destination==='audio'){
    e.respondWith((async()=>{
      const cache=await caches.open(MEDIA);
      const hit=await cache.match(url.href,{ignoreVary:true});
      if(hit)return hit;
      return fetch(req);
    })());
    return;
  }

  /* بيانات القرآن/الترجمة/التفسير/الحديث/الخطوط: كاش أولًا */
  if(DATA_HOSTS.includes(url.hostname)){
    e.respondWith(cacheFirst(req,DATA));
    return;
  }

  /* أي حاجة تانية: شبكة، ولو وقعت جرّب الكاش */
  e.respondWith(fetch(req).catch(async()=>{
    const hit=await caches.match(req,{ignoreVary:true});
    if(hit)return hit;
    throw new Error('offline');
  }));
});
