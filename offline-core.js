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
const VOYAGE_KEY="crewstock_voyage_mode_v1", VERSION="5.2.6-beta.2";
function voyageEnabled(){try{return root.localStorage.getItem(VOYAGE_KEY)==="1"}catch{return true}}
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
  try{worker.postMessage({type,...extra},[channel.port2])}catch(e){clearTimeout(timer);channel.port1.close();reject(e)}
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
 el.innerHTML='<div class="modal wide"><div class="modal-head"><h3>Режим «В рейсе»</h3><button class="close" type="button">✕</button></div><div class="modal-scroll"><p id="cs52-mode"></p><button class="primary full" id="cs52-voyage" disabled></button><p>В рейсе приложение сохраняет локальные операции и не отправляет их автоматически, даже при подключении к судовому Wi-Fi. Выключай режим только при разрешённой связи.</p><div id="cs52-status" role="status"></div><button class="secondary full" id="cs52-check">Проверить файлы</button><button class="secondary full" id="cs52-prepare">Загрузить библиотеки PDF и Excel</button><div id="cs52-storage" role="status"></div><button class="secondary full" id="cs52-persist">Закрепить офлайн-файлы (если поддерживается)</button><button class="secondary full" id="cs52-clean" disabled>Удалить кэш старых версий</button><button class="secondary full" id="cs52-backup" hidden>Создать резервную копию склада</button><p>Вход в аккаунт и синхронизацию склада выполни на берегу. Паспорта, партии, возвратное имущество и проведение накладной пока требуют интернета. Кэш iOS может быть очищен системой; сохрани резервную копию.</p></div></div>';
 d.body.append(el);el.querySelector(".close").onclick=()=>el.remove();
 const status=el.querySelector("#cs52-status"),prepare=el.querySelector("#cs52-prepare"),check=el.querySelector("#cs52-check"),toggle=el.querySelector("#cs52-voyage"),label=el.querySelector("#cs52-mode");
 const clean=el.querySelector("#cs52-clean"),persist=el.querySelector("#cs52-persist"),storage=el.querySelector("#cs52-storage");
 let checked=null;
 async function showStorage(){
  try{
   const manager=root.navigator.storage;
   if(!manager?.estimate){storage.textContent="Браузер не показывает объём хранилища.";persist.disabled=true;return}
   const e=await manager.estimate(),fixed=await manager.persisted?.();
   const mb=n=>Number.isFinite(n)?(n/1048576).toFixed(1)+" МБ":"неизвестно";
   storage.textContent="Хранилище сайта: "+mb(e.usage)+" / "+mb(e.quota)+(fixed?" · защищённое хранение":" · обычное хранение")+". Оценка всего сайта, не только склада.";
   persist.disabled=!!fixed||!manager.persist;
  }catch{storage.textContent="Не удалось проверить хранилище.";persist.disabled=!root.navigator.storage?.persist}
 }
 persist.onclick=async()=>{persist.disabled=true;try{const ok=await root.navigator.storage.persist();await showStorage();if(!ok)storage.textContent+=" · Браузер не предоставил защищённое хранение."}catch{storage.textContent="Закрепление не поддерживается браузером.";persist.disabled=true}};
 clean.onclick=async()=>{if(!root.confirm("Удалить только кэш старых версий CrewStock? Текущая версия, документы, склад, история и очередь не будут удалены."))return;await run("CLEAN_OLD_CACHES")};
 const backup=el.querySelector("#cs52-backup");if(root.CREWSTOCK_41?.openBackup&&!root.CREWSTOCK_RECOVERY?.blocked){backup.hidden=false;backup.onclick=()=>{el.remove();root.CREWSTOCK_41.openBackup()}}
 void showStorage();
 function paint(){
  const local=voyageEnabled(),active=checked?.voyage===true||local;
  label.textContent=active?"⚓ В рейсе — локальная работа":"☁ Береговой режим — автоматическая синхронизация";
  if(checked&&checked.voyage!==local)label.textContent="Настройки режима не совпадают. Выключи режим и проверь снова.";
  toggle.textContent=active?"Выключить режим «В рейсе»":"Включить режим «В рейсе»";
  toggle.disabled=!checked||checked.version!==VERSION||typeof checked.voyage!=="boolean"||(!active&&!!checked.shell.missing.length);
  prepare.disabled=!isOnline()||checked?.voyage===true;
  clean.disabled=!checked||checked.version!==VERSION||!!checked.shell.missing.length||!checked.oldCaches;
 }
 async function run(type){
  prepare.disabled=check.disabled=toggle.disabled=clean.disabled=true;
  status.textContent=type==="PREPARE_OFFLINE"?"Загружаю библиотеки…":type==="CLEAN_OLD_CACHES"?"Освобождаю кэш…":"Проверяю…";
  try{
   checked=await workerRequest(type,{version:VERSION});
   const r=checked;
   status.textContent="Версия кэша: "+r.version+" · файлы приложения: "+r.shell.ready+"/"+r.shell.total+" · PDF/Excel: "+r.optional.ready+"/"+r.optional.total+(r.shell.missing.length?" · отсутствуют файлы приложения":"")+(r.optional.missing.length?" · не все библиотеки доступны офлайн":" · библиотеки сохранены")+" · старые кэши: "+(r.oldCaches??"—");void showStorage();
  }catch(e){checked=null;status.textContent=e.message}
  finally{check.disabled=false;paint()}
 }
 toggle.onclick=async()=>{
  const enabled=!(voyageEnabled()||checked?.voyage===true);
  const optional=checked?.optional?.missing?.length?" Не все библиотеки PDF/Excel сохранены.":"";
  if(!root.confirm(enabled?"Включить режим? Приложение перезапустится. Сохрани незавершённые формы."+optional:"Выключить режим? После перезапуска при наличии Wi-Fi синхронизация возобновится."))return;
  toggle.disabled=check.disabled=prepare.disabled=clean.disabled=true;
  status.textContent="Переключаю режим…";
  try{await setVoyage(enabled)}catch(e){status.textContent=e.message;check.disabled=false;paint()}
 };
 check.onclick=()=>run("CHECK_OFFLINE");prepare.onclick=()=>run("PREPARE_OFFLINE");paint();void run("CHECK_OFFLINE");
}
root.CREWSTOCK_OFFLINE={...api,library,isOnline,voyageEnabled,options:()=>({global:{fetch:deadlineFetch(root.fetch.bind(root))}}),openPreparation};
})(typeof window!=="undefined"?window:null);