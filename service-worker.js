const VERSION = '5.2.6-beta.2';
const CACHE = `kambuz-shell-${VERSION}`;
const SCOPE = self.registration.scope;
const POLICY_CACHE = `crewstock-network-policy:${SCOPE}`;
const POLICY_KEY = new URL('./__crewstock_voyage_policy__',SCOPE).href;
async function getVoyage(){
 const c=await caches.open(POLICY_CACHE),r=await c.match(POLICY_KEY);
 return !!r&&(await r.text())==='1';
}
async function putVoyage(enabled){
 const c=await caches.open(POLICY_CACHE);
 await c.put(POLICY_KEY,new Response(enabled?'1':'0'));
}
const url = path => new URL(path, SCOPE).href;

const CORE = [
  './','./index.html','./contract-addon.js?v=5.2.6-beta.2','./styles.css?v=1.2.6','./maritime-theme.css?v=0.7.1','./impa-catalog.css?v=5.2.6-beta.2','./app.js?v=5.2.6-beta.2','./cost-core.js?v=5.2.6-beta.2','./offline-core.js?v=5.2.6-beta.2','./recovery-core.js?v=5.2.6-beta.2','./recovery-addon.js?v=5.2.6-beta.2','./reliability-core.js?v=5.2.6-beta.2','./navigation-core.js?v=5.2.6-beta.2','./navigation.css?v=5.2.6-beta.2','./assistant-core.js?v=5.2.6-beta.2','./assistant-addon.js?v=5.2.6-beta.2','./work-core.js?v=5.2.6-beta.2','./work-addon.js?v=5.2.6-beta.2','./assets-core.js?v=5.2.6-beta.2','./assets-addon.js?v=5.2.6-beta.2','./stores-core.js?v=5.2.6-beta.2','./stores-addon.js?v=5.2.6-beta.2','./supply-core.js?v=5.2.6-beta.2','./supply-addon.js?v=5.2.6-beta.2','./supply.css?v=5.2.6-beta.2','./crewstock-41-addon.js?v=5.2.6-beta.2','./crewstock-41.css?v=5.2.6-beta.2','./config.js?v=1.2.4',
  './auth-addon.js?v=5.2.6-beta.2','./merge-tombstone-addon.js?v=5.2.6-beta.2','./local-ops-sanitizer.js?v=5.2.6-beta.2',
  './classification-addon.js?v=5.2.6-beta.2','./sync-resilience-addon.js?v=5.2.6-beta.2','./impa-data.js?v=0.5.3','./impa-bulk-data.js?v=1.0.0','./impa-bulk-addon.js?v=0.6.3','./impa-audit-addon.js?v=5.2.6-beta.2','./impa-full-audit.js?v=5.2.6-beta.2','./impa-revision-addon.js?v=5.2.6-beta.2','./impa-quality-addon.js?v=5.2.6-beta.2','./impa-expansion-addon.js?v=5.2.6-beta.2','./impa-search-core.js?v=5.2.6-beta.2','./impa-catalog-addon.js?v=5.2.6-beta.2',
  './offline-receipt-addon.js?v=5.2.6-beta.2','./inventory-addon.js?v=5.2.6-beta.2',
  './duplicate-cleanup-addon.js?v=5.2.6-beta.2','./bulk-writeoff-addon.js?v=5.2.6-beta.2',
  './imo-report-addon.js?v=5.2.6-beta.2','./item-card-addon.js?v=5.2.6-beta.2',
  './food-cost-addon.js?v=5.2.6-beta.2','./sync-queue-ui-addon.js?v=5.2.6-beta.2',
  './version-addon.js?v=5.2.6-beta.2','./manifest.webmanifest?v=5.2.6-beta.2','./icons/crewstock-192.png','./icons/crewstock-512.webp'
].map(url);

const PDF_ASSETS = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/pdfmake.min.js',
  'https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/vfs_fonts.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
];

async function oldShells(){return (await caches.keys()).filter(k=>k.startsWith('kambuz-shell-')&&k!==CACHE)}
async function reuseOptional(cache){
 for(const resource of PDF_ASSETS){
  if(await cache.match(resource))continue;
  for(const key of await oldShells()){
   const saved=await (await caches.open(key)).match(resource);
   if(saved?.ok){await cache.put(resource,saved);break}
  }
 }
}
async function fetchAndCache(cache, resource){
 if(await getVoyage())throw Error("Обновление приостановлено: режим В рейсе");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{
  const response=await fetch(new Request(resource,{cache:'reload',signal:controller.signal}));
  if(!response||!response.ok)throw Error(`Failed to cache ${resource}: ${response?.status||'network'}`);
  if(resource===url('./index.html')||resource===url('./')){const html=await response.clone().text();if(!html.includes('app.js?v='+VERSION)||!html.includes('impa-search-core.js?v='+VERSION))throw Error('Release HTML mismatch')}
  await cache.put(resource,response);
 }finally{clearTimeout(timer)}
}

self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    if(await getVoyage())throw Error("Обновление приостановлено: режим В рейсе");
    const cache = await caches.open(CACHE);

    // Core shell is atomic: a new worker does not activate unless every
    // local app asset for this release is available.
    // Bound concurrency for slow satellite/mobile links. Failed batches settle
    // before leaving the incomplete release cache; the old worker remains active.
    for(let i=0;i<CORE.length;i+=6){
      const results=await Promise.allSettled(CORE.slice(i,i+6).map(resource=>fetchAndCache(cache,resource)));
      const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;
    }
    // Preserve already downloaded, version-pinned export libraries without network traffic.
    await reuseOptional(cache).catch(()=>{});
    if(await getVoyage())throw Error("Обновление приостановлено: режим В рейсе");
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    // Keep previous shell caches for clients still executing an older release.
    // Do not delete application data or old caches during activation.
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if(event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if(!['CHECK_OFFLINE','PREPARE_OFFLINE','SET_VOYAGE','CLEAN_OLD_CACHES'].includes(event.data?.type)||!event.ports?.[0])return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    try{
      const cache=await caches.open(CACHE);
      if(event.data.type==='SET_VOYAGE'){
        if(event.data.version!==VERSION||typeof event.data.enabled!=='boolean')throw Error('Обнови приложение и повтори');
        if(event.data.enabled){
          const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
          if(windows.some(c=>c.id!==event.source?.id&&c.url.startsWith(SCOPE)))throw Error('Закрой другие окна CrewStock и повтори');
          for(const resource of CORE)if(!await cache.match(resource))throw Error('Не все файлы приложения сохранены');
        }
        await putVoyage(event.data.enabled);
      }
      if(event.data.type==='CLEAN_OLD_CACHES'){
        if(event.data.version!==VERSION)throw Error('Обнови приложение и повтори');
        const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
        if(windows.some(c=>c.id!==event.source?.id&&c.url.startsWith(SCOPE)))throw Error('Закрой другие окна CrewStock и повтори');
        for(const resource of CORE)if(!await cache.match(resource))throw Error('Не все файлы текущей версии сохранены');
        await reuseOptional(cache);
        for(const key of await oldShells())await caches.delete(key);
      }
      if(event.data.type==='PREPARE_OFFLINE'){
        if(await getVoyage())throw Error('Выключи режим «В рейсе», чтобы загрузить библиотеки');
        await reuseOptional(cache);
        await Promise.allSettled(PDF_ASSETS.map(async resource=>{
          if(await cache.match(resource))return;
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
          try{const response=await fetch(new Request(resource,{cache:'reload',signal:controller.signal}));if(!response.ok)throw Error('Library unavailable');await cache.put(resource,response)}finally{clearTimeout(timer)}
        }));
      }
      async function status(resources){const missing=[];for(const resource of resources)if(!await cache.match(resource))missing.push(resource);return {total:resources.length,ready:resources.length-missing.length,missing}}
      port.postMessage({version:VERSION,voyage:await getVoyage(),shell:await status(CORE),optional:await status(PDF_ASSETS),oldCaches:(await oldShells()).length});
    }catch(e){port.postMessage({error:e.message||'Ошибка проверки кэша'})}
  })());
});

async function currentCached(request){
  const cache = await caches.open(CACHE);
  return (await cache.match(request)) || null;
}

function delay(ms){return new Promise(resolve=>setTimeout(()=>resolve(null),ms))}

self.addEventListener('fetch', event => {
  const request=event.request,u=new URL(request.url);
  if(!['http:','https:'].includes(u.protocol))return;
  const isLocal=u.origin===self.location.origin&&u.href.startsWith(SCOPE);
  const isPdfAsset=PDF_ASSETS.includes(u.href);
  event.respondWith((async()=>{
    // Failed policy lookup must not silently permit traffic.
    const voyage=await getVoyage().catch(()=>true);
    if(request.method!=='GET')return voyage?Response.error():fetch(request);
    if(isLocal&&request.mode==='navigate'){
      return await currentCached(url('./index.html'))||new Response('CrewStock: открой приложение с интернетом.',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
    }
    if(!isLocal&&!isPdfAsset)return voyage?Response.error():fetch(request);
    const cached=await currentCached(request);
    if(cached)return cached;
    // Exact URL only: old tabs may still need files from their own release.
    for(const key of (await caches.keys()).filter(k=>k.startsWith('kambuz-shell-')&&k!==CACHE)){
      const old=await (await caches.open(key)).match(request);if(old)return old;
    }
    if(voyage)return Response.error();
    try{
      const fresh=await fetch(request,{cache:'no-store'});
      if(fresh?.ok){const cache=await caches.open(CACHE);await cache.put(request,fresh.clone())}
      return fresh;
    }catch{return new Response('',{status:503})}
  })());
});