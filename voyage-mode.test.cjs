const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
(async()=>{
 const storage=new Map(), browser={navigator:{onLine:true},localStorage:{getItem:k=>storage.get(k)??null}};
 vm.runInNewContext(fs.readFileSync("offline-core.js","utf8"),{window:browser});
 const mode=browser.CREWSTOCK_OFFLINE;
 assert.equal(mode.isOnline(),true);
 storage.set("crewstock_voyage_mode_v1","1");
 assert.equal(mode.voyageEnabled(),true);
 assert.equal(mode.isOnline(),false);
 await assert.rejects(mode.library(),/Облако отключено/);
 browser.navigator.onLine=false; storage.set("crewstock_voyage_mode_v1","0");
 assert.equal(mode.isOnline(),false);

 const scope="https://crewstock.example/kambuz/",version="5.2.6-beta.2",handlers={},cacheMap=new Map();
 const key=x=>typeof x==="string"?x:x.url;
 const caches={async open(name){if(!cacheMap.has(name))cacheMap.set(name,new Map());const m=cacheMap.get(name);return {async match(req){return m.get(key(req))?.clone()},async put(req,res){m.set(key(req),res.clone())}}},async keys(){return [...cacheMap.keys()]},async delete(name){return cacheMap.delete(name)}};
 let calls=0,otherWindow=false;
 const self={registration:{scope},location:{origin:new URL(scope).origin},addEventListener:(type,fn)=>handlers[type]=fn,skipWaiting:async()=>{},clients:{matchAll:async()=>otherWindow?[{id:"other",url:scope}]:[{id:"page",url:scope}],claim:async()=>{}}};
 const fetch=async req=>{calls++;return new Response("server")};
 const ctx=vm.createContext({self,caches,URL,Request,Response,fetch,AbortController,setTimeout,clearTimeout});
 vm.runInContext(fs.readFileSync("service-worker.js","utf8"),ctx);
 const core=vm.runInContext("CORE",ctx),optional=vm.runInContext("PDF_ASSETS",ctx),shell=await caches.open("kambuz-shell-"+version);
 async function msg(type,extra={}){let reply,job;handlers.message({data:{type,...extra},source:{id:"page"},ports:[{postMessage:x=>reply=x}],waitUntil:p=>job=p});await job;return reply}
 async function request(url,method="GET",mode="cors"){let result;handlers.fetch({request:{url,method,mode},respondWith:p=>result=p});return result?await result:null}
 let result=await msg("SET_VOYAGE",{enabled:true,version});assert.match(result.error,/Не все файлы/);
 for(const u of core)await shell.put(u,new Response("cached"));
 await shell.put(optional[0],new Response("export-lib"));
 otherWindow=true;result=await msg("SET_VOYAGE",{enabled:true,version});assert.match(result.error,/Закрой другие окна/);otherWindow=false;
 result=await msg("SET_VOYAGE",{enabled:true,version});assert.equal(result.voyage,true);assert.equal(result.shell.ready,core.length);
 assert.equal((await request(scope+"index.html","GET","navigate")).type,"default");
 assert.equal(await (await request(optional[0])).text(),"export-lib");
 for(const [u,m] of [[scope+"missing.js","GET"],[optional[1],"GET"],["https://cloud.example/rest","GET"],["https://cloud.example/rest","POST"],["https://images.example/file.jpg","GET"]])assert.equal((await request(u,m)).type,"error");
 assert.equal((await msg("PREPARE_OFFLINE")).error.includes("Выключи"),true);
 let job;handlers.install({waitUntil:p=>job=p});await assert.rejects(job,/Обновление приостановлено/);
 assert.equal(calls,0);
 result=await msg("SET_VOYAGE",{enabled:false,version});assert.equal(result.voyage,false);
 assert.equal(await (await request("https://cloud.example/rest","POST")).text(),"server");
 assert.equal(calls,1);
 const old=await caches.open("kambuz-shell-old");await old.put(optional[1],new Response("old-export"));
 const unrelated=await caches.open("unrelated-cache");await unrelated.put("keep",new Response("keep"));
 otherWindow=true;assert.match((await msg("CLEAN_OLD_CACHES",{version})).error,/Закрой другие окна/);otherWindow=false;
 assert.equal((await msg("CHECK_OFFLINE")).oldCaches,1);
 result=await msg("CLEAN_OLD_CACHES",{version});assert.equal(result.oldCaches,0);
 assert.equal(await (await shell.match(optional[1])).text(),"old-export");
 assert.equal(result.shell.ready,core.length);assert.ok((await caches.keys()).includes("unrelated-cache"));
 assert.ok((await caches.keys()).some(k=>k.startsWith("crewstock-network-policy:")));
 assert.equal(calls,1);
 // Every versioned local script/style referenced by the HTML must exist in the shell list.
 const html=fs.readFileSync("index.html","utf8").replace(/\\u003c/g,"<").replace(/\\"/g,'"');
 for(const m of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|webmanifest)(?:\?[^"]*)?)"/g))assert(core.includes(new URL(m[1],scope).href),m[1]);
 console.log("Voyage: Wi-Fi-independent policy, cached exports, cloud/POST/image blocking, no network on cache miss, safe toggle, update suspension and shell version consistency passed");
})().catch(e=>{console.error(e);process.exitCode=1});
