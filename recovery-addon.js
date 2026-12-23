/* Recovery screen: never replay an old warehouse queue automatically. */
(function(root){
"use strict";
if(!root?.document)return;
const api=root.KAMBUZ_CONTRACTS,store=api.storage,core=root.CREWSTOCK_RECOVERY_CORE,doc=root.document;
const result=core.inspect(store);
root.CREWSTOCK_RECOVERY={blocked:result.blocked,open};
if(!result.blocked)return;
// Guard the normal storage facade; emergency repair uses the saved raw methods.
const original={getItem:store.getItem,setItem:store.setItem,removeItem:store.removeItem};
store.setItem=(k,v)=>{if(core.KEYS.includes(k))throw Error("Аварийный режим: склад защищён");original.setItem(k,v)};
store.removeItem=k=>{if(core.KEYS.includes(k))throw Error("Аварийный режим: склад защищён");original.removeItem(k)};
function node(tag,t){const n=doc.createElement(tag);if(t!=null)n.textContent=t;return n}
function download(v,name){const a=node("a"),u=URL.createObjectURL(new Blob([JSON.stringify(v,null,2)],{type:"application/json"}));a.href=u;a.download=name;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000)}
function open(){
 const el=doc.getElementById("app");el.replaceChildren();el.style.cssText="padding:calc(env(safe-area-inset-top) + 22px) 18px 30px;font:15px system-ui;color:#122b40";
 const status=node("p"),review=node("div");let exported=false,backup=null,busy=false;
 const button=(t,fn)=>{const b=node("button",t);b.type="button";b.className="secondary full";b.style.margin="8px 0";b.onclick=fn;el.append(b);return b};
 const bundle=()=>({format:"crewstock-emergency",owner:api.owner,contract:api.active.id,created_at:new Date().toISOString(),raw:result.raw,issues:result.issues,backup_queue:backup});
 el.append(node("h2","Аварийное восстановление"),node("p","Работа со складом остановлена. Исходные данные не удалены. "+api.active.name));
 for(const i of result.issues)el.append(node("p",i.key+": "+i.message));
 el.append(node("p","Сначала сохрани аварийный файл вне CrewStock. Он содержит исходные остатки, историю и очередь без паролей и токенов."));
 button("Сохранить аварийный JSON",()=>{download(bundle(),"crewstock-emergency-"+Date.now()+".json");exported=true;status.textContent="Проверь, что файл появился в «Файлах»."});
 const file=node("input");file.type="file";file.accept=".json,application/json";el.append(node("p","Дополнительно: выбери предыдущую резервную копию для сверки очереди."),file,review);
 file.onchange=async()=>{try{const f=file.files?.[0];if(!f)return;if(f.size>20*1024*1024)throw Error("Файл больше 20 МБ");const b=JSON.parse(await f.text());if(b.format!=="crewstock-local-backup"||b.schema!==1||b.owner!==api.owner||!Array.isArray(b.workspaces)||(b.checksum&&b.checksum!==core.checksum(b)))throw Error("Копия повреждена или принадлежит другому аккаунту");const w=b.workspaces.find(w=>w.id===api.active.id);if(!w)throw Error("Контракт отсутствует");const q=core.parse(core.KEYS[2],w.data.kambuz_pending_ops??null)||[];backup=q;exported=false;review.textContent="В копии "+q.length+" задач. Сохрани аварийный файл повторно, чтобы включить их."}catch(e){review.textContent=e.message}};
 async function lib(){if(root.supabase)return;await new Promise((resolve,reject)=>{const s=node("script"),t=setTimeout(()=>{s.remove();reject(Error("Нет связи с модулем облака"))},15000);s.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";s.onload=()=>{clearTimeout(t);resolve()};s.onerror=()=>{clearTimeout(t);reject(Error("Модуль облака недоступен"))};doc.head.append(s)})}
 button("Восстановить склад из облака",async()=>{
  if(busy)return;if(!exported||!root.confirm("Аварийный файл точно сохранён вне приложения? Склад будет заменён серверными данными. Локальная очередь останется только в аварийном файле для ручной сверки. Продолжить?"))return;
  busy=true;status.textContent="Читаю сервер…";
  try{
   if(!api.owner||!root.CREWSTOCK_OFFLINE.isOnline())throw Error("Нужен интернет и вход в тот же аккаунт");
   await lib();const client=api.wrapClient(await api.registryClient());
   if(api.isContract&&!(await api.refresh()).some(c=>c.id===api.active.id&&c.status==="active"))throw Error("Контракт закрыт или недоступен");
   if(!api.isContract){const {data,error}=await client.from("crew_members").select("role").eq("user_id",api.owner).single();if(error||data?.role!=="admin")throw Error("Нет доступа к старому складу")}
   async function all(table){let rows=[];for(let i=0;;i+=500){const {data,error}=await client.from(table).select("*").order(table==="operation_deletions"?"operation_id":"id").range(i,i+499);if(error)throw error;if(!Array.isArray(data))throw Error("Нет полного ответа сервера");rows.push(...data);if(data.length<500)return rows}}
   const [items,ops,deleted]=await Promise.all([all("items"),all("operations"),all("operation_deletions")]);
   const queue=[...(result.data.kambuz_pending_ops||[]),...(backup||[])];const unique=[...new Map(queue.map(x=>[JSON.stringify(x),x])).values()];
   download({...bundle(),server_review:core.review(unique,ops,deleted),server_items:items.length,server_operations:ops.length},"crewstock-reconciliation-"+Date.now()+".json");
   if(!root.confirm("Сервер: "+items.length+" карточек, "+ops.length+" операций. Файл сверки сформирован. Заменить локальный снимок и очистить рабочую очередь? Неотправленные операции останутся в сохранённых файлах."))return;
   // Keep the quarantined data inside the contract as well as in the exported file.
   const archive={...bundle(),server_review:core.review(unique,ops,deleted)};
   const archiveKey="kambuz_recovery_archive_v514";
   const prior=original.getItem(archiveKey);
   if(prior!==null){let same=false;try{const p=JSON.parse(prior);same=p.owner===api.owner&&p.contract===api.active.id&&JSON.stringify(p.raw)===JSON.stringify(result.raw)&&JSON.stringify(p.backup_queue)===JSON.stringify(backup)}catch{}
    if(!same){download({format:"crewstock-prior-emergency",raw_archive:prior},"crewstock-prior-emergency.json");if(!root.confirm("Предыдущий аварийный архив выгружен. Убедись, что он сохранён вне приложения. Заменить локальный архив?"))return}
   }
   original.setItem(archiveKey,JSON.stringify(archive));
   core.replaceSnapshot(original,result.raw,items,ops);
   original.removeItem("kambuz_last_clean_sync");original.removeItem("kambuz_last_sync");root.location.reload();
  }catch(e){status.textContent=e.message||"Восстановление не выполнено"}finally{busy=false}
 });
 button("Режим «В рейсе» / подготовка к офлайн",()=>root.CREWSTOCK_OFFLINE.openPreparation());
 button("Проверить обновление приложения",async()=>{try{if(!root.CREWSTOCK_OFFLINE.isOnline())throw Error("Для обновления нужен интернет");if(!root.navigator.serviceWorker)throw Error("Обновление недоступно в этом браузере");status.textContent="Проверяю обновление…";const reg=await root.navigator.serviceWorker.register("service-worker.js",{scope:"./",updateViaCache:"none"});await reg.update();status.textContent="Проверка завершена. Закрой и снова открой приложение."}catch(e){status.textContent=e.message}});
 if(api.active.id==="legacy")button("Закрыть предыдущий контракт без восстановления",async()=>{if(!exported){status.textContent="Сначала сохрани аварийный JSON";return}try{await api.closeCurrent()}catch(e){status.textContent=e.message}});
 el.append(status,node("p","Без интернета восстановление склада не выполняется. Можно сохранить аварийный файл и закрыть приложение."));
}
})(typeof window!=="undefined"?window:null);