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
const VOYAGE_KEY="crewstock_voyage_mode_v1", VERSION="5.2.6-beta.1";
function voyageEnabled(){try{return root.localStorage.getItem(VOYAGE_KEY)==="1"}catch{return false}}
let switching=false;
function isOnline(){return !switching&&!voyageEnabled()&&root.navigator.onLine}
let pending=null;
function library(){
 if(!isOnline())return Promise.reject(Error("Облако отключено: офлайн или режим «В рейсе»"));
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
async function workerRequest(type,extra={}){
 const worker=root.navigator.serviceWorker?.controller;
 if(!worker)throw Error("Нет активного офлайн-модуля. Открой приложение с интернетом и обнови.");
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error("Нет ответа от офлайн-модуля. Проверь связь и повтори."))},type==="PREPARE_OFFLINE"?60000:15000);
  channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();if(e.data?.error)reject(Error(e.data.error));else resolve(e.data)};
  worker.postMessage({type,...extra},[channel.port2]);
 });
}
async function setVoyage(enabled){
 if(root.CREWSTOCK_CAN_SWITCH_NETWORK?.()===false)throw Error("Дождись завершения текущей операции или синхронизации.");
 const checked=await workerRequest("CHECK_OFFLINE");
 if(checked.version!==VERSION||typeof checked.voyage!=="boolean")throw Error("Обнови приложение до "+VERSION+" и открой заново.");
 if(enabled&&checked.shell.missing.length)throw Error("Не все файлы приложения сохранены. Обнови приложение на берегу.");
 if(root.CREWSTOCK_CAN_SWITCH_NETWORK?.()===false)throw Error("Дождись завершения синхронизации.");
 const previous=voyageEnabled();
 switching=true;
 try{
 // Test local persistence before changing the worker policy.
 root.localStorage.setItem(VOYAGE_KEY,previous?"1":"0");
 const r=await workerRequest("SET_VOYAGE",{enabled,version:VERSION});
 if(r.version!==VERSION||r.voyage!==enabled)throw Error("Режим не подтверждён офлайн-модулем.");
 try{root.localStorage.setItem(VOYAGE_KEY,enabled?"1":"0")}
 catch(e){await workerRequest("SET_VOYAGE",{enabled:previous,version:VERSION}).catch(()=>{});throw Error("Не удалось сохранить режим на устройстве. Проверь статус повторно.")}
 root.location.reload();
 }catch(e){switching=false;throw e}
}
function openPreparation(){
 const d=root.document,el=d.createElement("div");el.className="modal-backdrop";el.style.zIndex="210000";
 el.innerHTML='<div class="modal wide"><div class="modal-head"><h3>Режим «В рейсе»</h3><button class="close" type="button">✕</button></div><div class="modal-scroll"><p id="cs52-mode"></p><button class="primary full" id="cs52-voyage" disabled></button><p>В рейсе приложение сохраняет локальные операции и не отправляет их автоматически, даже при подключении к судовому Wi-Fi. Выключай режим только при разрешённой связи.</p><div id="cs52-status" role="status"></div><button class="secondary full" id="cs52-check">Проверить файлы</button><button class="secondary full" id="cs52-prepare">Загрузить библиотеки PDF и Excel</button><p>Вход в аккаунт и синхронизацию склада выполни на берегу. Паспорта, партии, возвратное имущество и проведение накладной пока требуют интернета. Кэш iOS может быть очищен системой; сохрани резервную копию.</p></div></div>';
 d.body.append(el);el.querySelector(".close").onclick=()=>el.remove();
 const status=el.querySelector("#cs52-status"),prepare=el.querySelector("#cs52-prepare"),check=el.querySelector("#cs52-check"),toggle=el.querySelector("#cs52-voyage"),label=el.querySelector("#cs52-mode");
 let checked=null;
 function paint(){
  const local=voyageEnabled(),active=checked?.voyage===true||local;
  label.textContent=active?"⚓ В рейсе — локальная работа":"☁ Береговой режим — автоматическая синхронизация";
  if(checked&&checked.voyage!==local)label.textContent="Настройки режима не совпадают. Выключи режим и проверь снова.";
  toggle.textContent=active?"Выключить режим «В рейсе»":"Включить режим «В рейсе»";
  toggle.disabled=!checked||checked.version!==VERSION||typeof checked.voyage!=="boolean"||(!active&&!!checked.shell.missing.length);
  prepare.disabled=!isOnline()||checked?.voyage===true;
 }
 async function run(type){
  prepare.disabled=check.disabled=toggle.disabled=true;
  status.textContent=type==="PREPARE_OFFLINE"?"Загружаю библиотеки…":"Проверяю…";
  try{
   checked=await workerRequest(type);
   const r=checked;
   status.textContent="Версия кэша: "+r.version+" · файлы приложения: "+r.shell.ready+"/"+r.shell.total+" · PDF/Excel: "+r.optional.ready+"/"+r.optional.total+(r.shell.missing.length?" · отсутствуют файлы приложения":"")+(r.optional.missing.length?" · не все библиотеки доступны офлайн":" · библиотеки сохранены");
  }catch(e){checked=null;status.textContent=e.message}
  finally{check.disabled=false;paint()}
 }
 toggle.onclick=async()=>{
  const enabled=!(voyageEnabled()||checked?.voyage===true);
  const optional=checked?.optional?.missing?.length?" Не все библиотеки PDF/Excel сохранены.":"";
  if(!root.confirm(enabled?"Включить режим? Приложение перезапустится. Сохрани незавершённые формы."+optional:"Выключить режим? После перезапуска при наличии Wi-Fi синхронизация возобновится."))return;
  toggle.disabled=check.disabled=prepare.disabled=true;
  status.textContent="Переключаю режим…";
  try{await setVoyage(enabled)}catch(e){status.textContent=e.message;check.disabled=false;paint()}
 };
 check.onclick=()=>run("CHECK_OFFLINE");prepare.onclick=()=>run("PREPARE_OFFLINE");paint();void run("CHECK_OFFLINE");
}
root.CREWSTOCK_OFFLINE={...api,library,isOnline,voyageEnabled,options:()=>({global:{fetch:deadlineFetch(root.fetch.bind(root))}}),openPreparation};
})(typeof window!=="undefined"?window:null);