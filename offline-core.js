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
root.CREWSTOCK_OFFLINE={...api,library,options:()=>({global:{fetch:deadlineFetch(root.fetch.bind(root))}})};
})(typeof window!=="undefined"?window:null);