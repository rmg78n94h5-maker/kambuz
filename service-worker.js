const VERSION = '5.2.5-beta.4';
const CACHE = `kambuz-shell-${VERSION}`;
const SCOPE = self.registration.scope;
const url = path => new URL(path, SCOPE).href;

const CORE = [
  './','./index.html','./contract-addon.js?v=5.2.5-beta.4','./styles.css?v=1.2.6','./maritime-theme.css?v=0.7.1','./impa-catalog.css?v=0.5.0','./app.js?v=5.2.5-beta.4','./cost-core.js?v=5.2.5-beta.4','./offline-core.js?v=5.2.5-beta.4','./recovery-core.js?v=5.2.5-beta.4','./recovery-addon.js?v=5.2.5-beta.4','./reliability-core.js?v=5.2.5-beta.4','./navigation-core.js?v=5.2.5-beta.4','./navigation.css?v=5.2.5-beta.4','./assistant-core.js?v=5.2.5-beta.4','./assistant-addon.js?v=5.2.5-beta.4','./work-core.js?v=5.2.5-beta.4','./work-addon.js?v=5.2.5-beta.4','./assets-core.js?v=5.2.5-beta.4','./assets-addon.js?v=5.2.5-beta.4','./stores-core.js?v=5.2.5-beta.4','./stores-addon.js?v=5.2.5-beta.4','./supply-core.js?v=5.2.5-beta.4','./supply-addon.js?v=5.2.5-beta.4','./supply.css?v=5.2.5-beta.4','./crewstock-41-addon.js?v=5.2.5-beta.4','./crewstock-41.css?v=5.2.5-beta.4','./config.js?v=1.2.4',
  './auth-addon.js?v=5.2.5-beta.4','./merge-tombstone-addon.js?v=5.2.5-beta.4','./local-ops-sanitizer.js?v=5.2.5-beta.4',
  './classification-addon.js?v=5.2.5-beta.4','./sync-resilience-addon.js?v=5.2.5-beta.4','./impa-data.js?v=0.5.3','./impa-bulk-data.js?v=1.0.0','./impa-bulk-addon.js?v=0.6.3','./impa-audit-addon.js?v=5.2.5-beta.4','./impa-full-audit.js?v=5.2.5-beta.4','./impa-revision-addon.js?v=5.2.5-beta.4','./impa-quality-addon.js?v=5.2.5-beta.4','./impa-catalog-addon.js?v=5.2.5-beta.4',
  './offline-receipt-addon.js?v=5.2.5-beta.4','./inventory-addon.js?v=5.2.5-beta.4',
  './duplicate-cleanup-addon.js?v=5.2.5-beta.4','./bulk-writeoff-addon.js?v=5.2.5-beta.4',
  './imo-report-addon.js?v=5.2.5-beta.4','./item-card-addon.js?v=5.2.5-beta.4',
  './food-cost-addon.js?v=5.2.5-beta.4','./sync-queue-ui-addon.js?v=5.2.5-beta.4',
  './version-addon.js?v=5.2.5-beta.4','./manifest.webmanifest?v=5.2.5-beta.4','./icons/crewstock-192.png','./icons/crewstock-512.webp'
].map(url);

const PDF_ASSETS = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/pdfmake.min.js',
  'https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/vfs_fonts.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
];

async function fetchAndCache(cache, resource){
  const response = await fetch(new Request(resource,{cache:'reload'}));
  if(!response || !response.ok) throw new Error(`Failed to cache ${resource}: ${response?.status || 'network'}`);
  if(resource===url('./index.html')||resource===url('./')){const html=await response.clone().text();if(!html.includes('app.js?v='+VERSION)||!html.includes('reliability-core.js?v='+VERSION))throw Error('Release HTML mismatch')}
  await cache.put(resource,response.clone());
}

self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache = await caches.open(CACHE);

    // Core shell is atomic: a new worker does not activate unless every
    // local app asset for this release is available.
    await Promise.all(CORE.map(resource=>fetchAndCache(cache,resource)));

    // Optional CDN assets are cached on demand. They never delay installation.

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
  if(!['CHECK_OFFLINE','PREPARE_OFFLINE'].includes(event.data?.type)||!event.ports?.[0])return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    try{
      const cache=await caches.open(CACHE);
      if(event.data.type==='PREPARE_OFFLINE'){
        await Promise.allSettled(PDF_ASSETS.map(async resource=>{
          if(await cache.match(resource))return;
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
          try{const response=await fetch(new Request(resource,{cache:'reload',signal:controller.signal}));if(!response.ok)throw Error('Library unavailable');await cache.put(resource,response)}finally{clearTimeout(timer)}
        }));
      }
      async function status(resources){const missing=[];for(const resource of resources)if(!await cache.match(resource))missing.push(resource);return {total:resources.length,ready:resources.length-missing.length,missing}}
      port.postMessage({version:VERSION,shell:await status(CORE),optional:await status(PDF_ASSETS)});
    }catch(e){port.postMessage({error:e.message||'Ошибка проверки кэша'})}
  })());
});

async function currentCached(request){
  const cache = await caches.open(CACHE);
  return (await cache.match(request)) || null;
}

function delay(ms){return new Promise(resolve=>setTimeout(()=>resolve(null),ms))}

self.addEventListener('fetch', event => {
  if(event.request.method !== 'GET') return;

  const u = new URL(event.request.url);
  const isLocal = u.origin === self.location.origin;
  const isPdfAsset = PDF_ASSETS.includes(u.href);
  if(!isLocal && !isPdfAsset) return;

  if(isLocal && event.request.mode === 'navigate' && u.href.startsWith(SCOPE)){
    // Serve the version-matched, fully installed shell, not newer HTML with older scripts.
    event.respondWith((async()=>{
      const cached=await currentCached(url('./index.html'));
      return cached||new Response('CrewStock: открой приложение с интернетом.',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
    })());
    return;
  }
  if(isLocal&&!u.href.startsWith(SCOPE))return;
  event.respondWith((async()=>{
    const cached = await currentCached(event.request);
    if(cached) return cached;
    // Exact URL only: old tabs may still need files from their own release.
    if(isLocal||isPdfAsset){for(const key of (await caches.keys()).filter(k=>k.startsWith('kambuz-shell-')&&k!==CACHE)){const old=await (await caches.open(key)).match(event.request);if(old)return old}}

    try{
      const fresh = await fetch(event.request,{cache:'no-store'});
      if(fresh?.ok){
        const cache = await caches.open(CACHE);
        await cache.put(event.request,fresh.clone());
      }
      return fresh;
    }catch{
      return new Response('',{status:503});
    }
  })());
});