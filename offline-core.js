/* CrewStock local-first network helpers. */
(function(root){
"use strict";
function deadlineFetch(fetcher,ms=12000){
 return async function(input,init={}){
  const controller=new AbortController(),signal=init.signal||input?.signal;
  const abort=()=>controller.abort();
  if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});
  const timer=setTimeout(abort,ms);
  try{return await fetcher(input,{...init,signal:controller.signal})}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",abort)}
 };
}
function scheduler(run,ready,delay=600){
 let timer=null,running=false,again=false,failures=0;
 function schedule(wait=delay){
  if(running){again=true;return}
  if(timer!==null)return;
  timer=setTimeout(async()=>{
   timer=null;if(!ready())return;
   running=true;let ok=false;
   try{ok=(await run())!==false}catch{}
   finally{running=false;failures=ok?0:Math.min(failures+1,5);const repeat=again||!ok;again=false;if(repeat&&ready())schedule(ok?delay:Math.min(60000,2000*2**failures))}
  },wait);
 }
 return {schedule,cancel(){if(timer!==null)clearTimeout(timer);timer=null;again=false}};
}
const api={deadlineFetch,scheduler};if(typeof module!=="undefined"&&module.exports)module.exports=api;if(!root)return;
let pending=null;
function library(){
 if(root.supabase)return Promise.resolve(root.supabase);
 if(pending)return pending;
 pending=new Promise((resolve,reject)=>{
  const s=root.document.createElement("script");let timer;
  const finish=(error)=>{clearTimeout(timer);if(error){s.remove();reject(error)}else resolve(root.supabase)};
  s.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";s.async=true;
  s.onload=()=>finish(root.supabase?null:Error("Облачный модуль не запустился"));
  s.onerror=()=>finish(Error("Облачный модуль недоступен"));
  timer=setTimeout(()=>finish(Error("Нет ответа от облачного модуля")),8000);root.document.head.appendChild(s);
 }).finally(()=>{pending=null});return pending;
}
async function workerRequest(type){
 const reg=await root.navigator.serviceWorker?.getRegistration("./");
 if(!reg?.active)throw Error("Нет активного офлайн-модуля. Открой приложение с интернетом и обнови.");
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error("Нет ответа от офлайн-модуля. Проверь связь и повтори."))},type==="PREPARE_OFFLINE"?60000:5000);
  channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();if(e.data?.error)reject(Error(e.data.error));else resolve(e.data)};
  reg.active.postMessage({type},[channel.port2]);
 });
}
function openPreparation(){
 const d=root.document,el=d.createElement("div");el.className="modal-backdrop";el.style.zIndex="210000";
 el.innerHTML='<div class="modal wide"><div class="modal-head"><h3>Подготовка к офлайн</h3><button class="close" type="button">✕</button></div><div class="modal-scroll"><p>Проверка сохранённых файлов. PDF / Excel нужно заранее загрузить при хорошей связи. Склад должен быть синхронизирован отдельно.</p><div id="cs52-status"></div><button class="secondary full" id="cs52-check">Проверить файлы</button><button class="primary full" id="cs52-prepare">Загрузить библиотеки PDF и Excel</button><p>Проверка не подтверждает сохранность кэша после очистки iOS. Паспорта, партии, возвратное имущество и проведение накладной пока требуют интернета для записи.</p></div></div>';
 d.body.append(el);el.querySelector(".close").onclick=()=>el.remove();
 const status=el.querySelector("#cs52-status"),prepare=el.querySelector("#cs52-prepare"),check=el.querySelector("#cs52-check");
 async function run(type){prepare.disabled=check.disabled=true;status.textContent=type==="PREPARE_OFFLINE"?"Загружаю библиотеки…":"Проверяю…";try{const r=await workerRequest(type);status.textContent="Версия кэша: "+r.version+" · файлы приложения: "+r.shell.ready+"/"+r.shell.total+" · PDF/Excel: "+r.optional.ready+"/"+r.optional.total+(r.shell.missing.length?" · отсутствуют файлы приложения":"")+(r.optional.missing.length?" · не все библиотеки доступны офлайн":" · библиотеки сохранены")}catch(e){status.textContent=e.message}finally{prepare.disabled=!root.navigator.onLine;check.disabled=false}}
 check.onclick=()=>run("CHECK_OFFLINE");prepare.onclick=()=>run("PREPARE_OFFLINE");void run("CHECK_OFFLINE");
}
root.CREWSTOCK_OFFLINE={...api,library,options:()=>({global:{fetch:deadlineFetch(root.fetch.bind(root))}}),openPreparation};
})(typeof window!=="undefined"?window:null);