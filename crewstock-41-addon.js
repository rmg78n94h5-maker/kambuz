/* CrewStock 4.1: local backup and non-destructive recovery. */
(function(root){
"use strict";
const GLOBAL=["kambuz_user","kambuz_stock_filters","kambuz_stock_sort","kambuz_impa_favorites_v1"];
const DATA=["kambuz_recovery_archive_v514","kambuz_nav_favorites_v51","kambuz_work_v45","kambuz_assets_cache_v44","kambuz_loan_pending_v44","kambuz_stores_impa_links_v43","kambuz_supply_draft_v42","kambuz_items","kambuz_ops","kambuz_pending_ops","kambuz_inventories","kambuz_active_inventory_id","kambuz_receipt_import_history","kambuz_last_receipt_import","kambuz_impa_draft_v1","kambuz_impa_vessel","kambuz_bulk_writeoff_draft","kambuz_duplicate_ignored_pairs","kambuz_invalid_ops_backup","kambuz_merge_tombstone_reload","kambuz_last_sync","kambuz_last_clean_sync","kambuz_last_network_fail_at"];
const RECOVER=["kambuz_nav_favorites_v51","kambuz_work_v45","kambuz_assets_cache_v44","kambuz_loan_pending_v44","kambuz_stores_impa_links_v43","kambuz_supply_draft_v42","kambuz_impa_draft_v1","kambuz_impa_vessel","kambuz_bulk_writeoff_draft","kambuz_receipt_import_history","kambuz_last_receipt_import","kambuz_duplicate_ignored_pairs"];
const arr=s=>{try{const a=JSON.parse(s);return Array.isArray(a)?a:[]}catch{return []}};
const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s||"");
function collect(raw,api){
 if(!uuid(api.owner))throw Error("Сначала войди в аккаунт CrewStock");
 const pick=(keys,id)=>Object.fromEntries(keys.map(k=>[k,raw.getItem(id?api.scopeKey(k,id):k)]).filter(([k,v])=>{if(v===null)return false;if(!["kambuz_nav_favorites_v51","kambuz_work_v45","kambuz_stores_impa_links_v43","kambuz_assets_cache_v44","kambuz_loan_pending_v44"].includes(k))return true;try{const x=JSON.parse(v);return x.owner===api.owner&&x.contract===id&&(k!=="kambuz_stores_impa_links_v43"||Array.isArray(x.links))}catch{return false}}));
 const b={format:"crewstock-local-backup",schema:1,owner:api.owner,created_at:new Date().toISOString(),active:api.active.id,globals:pick(GLOBAL),workspaces:api.list().map(c=>({id:c.id,name:c.name,status:c.status,data:pick(DATA,c.id)}))};
 if(root?.CREWSTOCK_RECOVERY_CORE)b.checksum=root.CREWSTOCK_RECOVERY_CORE.checksum(b);return b;
}
function validate(b,owner){
 if(!b||b.format!=="crewstock-local-backup"||b.schema!==1||!uuid(owner)||b.owner!==owner||!Array.isArray(b.workspaces)||b.workspaces.length>500)throw Error("Это не резервная копия текущего аккаунта CrewStock");
 const check=(v,keys)=>{if(!v||typeof v!=="object"||Array.isArray(v)||Object.entries(v).some(([k,s])=>!keys.includes(k)||typeof s!=="string"))throw Error("Некорректный формат файла")};
 if(b.checksum&&root?.CREWSTOCK_RECOVERY_CORE&&b.checksum!==root.CREWSTOCK_RECOVERY_CORE.checksum(b))throw Error("Контрольная сумма не совпадает. Файл повреждён.");
 check(b.globals,GLOBAL);const seen=new Set();
 for(const w of b.workspaces){if(!w||(!uuid(w.id)&&w.id!=="legacy")||seen.has(w.id)||typeof w.name!=="string")throw Error("Некорректный контракт");seen.add(w.id);check(w.data,DATA);for(const k of ["kambuz_items","kambuz_ops","kambuz_pending_ops","kambuz_inventories"])if(k in w.data&&!Array.isArray(JSON.parse(w.data[k])))throw Error("Повреждённые данные")}
 return b;
}
function plan(b,raw,api){
 validate(b,api.owner);const w=b.workspaces.find(w=>w.id===api.active.id);if(!w)throw Error("Переключись на контракт из резервной копии");
 const entries=[],skipped=[];
 const offer=(k,v,id)=>{if(typeof v!=="string")return;const key=id?api.scopeKey(k,id):k;if(raw.getItem(key)!==null){skipped.push(k);return}entries.push([key,v])};
 for(const k of GLOBAL.filter(k=>k!=="kambuz_user"))offer(k,b.globals[k]);
 for(const k of RECOVER){if(["kambuz_nav_favorites_v51","kambuz_work_v45","kambuz_stores_impa_links_v43","kambuz_assets_cache_v44","kambuz_loan_pending_v44"].includes(k)&&w.data[k]){try{const x=JSON.parse(w.data[k]);if(x.owner!==api.owner||x.contract!==w.id||(k==="kambuz_stores_impa_links_v43"&&!Array.isArray(x.links)))continue}catch{continue}}offer(k,w.data[k],w.id)}
 const ik=api.scopeKey("kambuz_inventories",w.id),ak=api.scopeKey("kambuz_active_inventory_id",w.id);
 if(w.data.kambuz_inventories&&raw.getItem(ik)===null&&raw.getItem(ak)===null){
  const inv=arr(w.data.kambuz_inventories),items=new Map(arr(raw.getItem(api.scopeKey("kambuz_items",w.id))).map(i=>[i.id,i]));
  const draft=inv.find(i=>i.id===w.data.kambuz_active_inventory_id&&["ready","in_progress"].includes(i.status));
  const ok=draft&&Array.isArray(draft.entries)&&draft.entries.every(e=>items.has(e.item_id)&&Number(items.get(e.item_id).qty)===Number(e.system_qty)&&(e.fact===null||Number.isFinite(Number(e.fact))&&Number(e.fact)>=0));
  const finished=inv.filter(i=>!["ready","in_progress"].includes(i.status));
  if(ok){entries.push([ik,JSON.stringify([...finished,draft])],[ak,draft.id])}
  else {if(finished.length)entries.push([ik,JSON.stringify(finished)]);if(draft)skipped.push("Черновик инвентаризации: остатки изменились")}
 }
 return {entries,skipped,workspace:w,queue:arr(w.data.kambuz_pending_ops)};
}
function restore(raw,entries){
 if(entries.some(([k])=>raw.getItem(k)!==null))throw Error("Данные изменились; повторно открой копию");
 const done=[];try{for(const [k,v] of entries){raw.setItem(k,v);done.push(k)}}catch(e){for(const k of done)raw.removeItem(k);throw e}return done.length;
}
function dashboard(items,ops,today,dateKey){
 const groups=["Продукты","Химия","Хозтовары","Посуда","Инвентарь","Прочее"].map(cat=>({cat,total:0,available:0,zero:0,low:0}));
 const byId=new Map(items.map(i=>[i.id,i]));const cost={food:0,stores:0,missing:0,unknown:0};
 for(const i of items){const g=groups.find(g=>g.cat===i.category)||groups[5],q=Number(i.qty||0),m=Number(i.min_qty||0);g.total++;if(q>0)g.available++;else g.zero++;if(q>0&&m>0&&q<=m)g.low++}
 for(const o of ops){if(!["consumption","writeoff"].includes(o.type)||dateKey(o.created_at)!==today)continue;const i=byId.get(o.item_id);if(!i){cost.unknown++;continue}if(o.cost_total_rub==null||o.cost_total_rub===""||!Number.isFinite(Number(o.cost_total_rub))){cost.missing++;continue}cost[i.category==="Продукты"?"food":"stores"]+=Number(o.cost_total_rub)}
 return {groups:groups.filter((g,i)=>i<5||g.total),cost};
}
if(typeof module!=="undefined"&&module.exports)module.exports={collect,validate,plan,restore,dashboard};
if(!root?.document)return;
const api=root.KAMBUZ_CONTRACTS,raw=root.localStorage,doc=root.document;
const download=(v,n)=>{const a=doc.createElement("a"),u=URL.createObjectURL(new Blob([JSON.stringify(v,null,2)],{type:"application/json"}));a.href=u;a.download=n;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000)};
function openBackup(){
 if(doc.getElementById("cs-backup"))return;
 const el=doc.createElement("div");el.id="cs-backup";el.className="modal-backdrop";el.style.zIndex="200010";
 el.innerHTML='<div class="modal wide" role="dialog" aria-modal="true"><div class="modal-head"><h3>Резервная копия</h3><button class="close" type="button" aria-label="Закрыть">✕</button></div><div class="modal-scroll"><p>Локальные данные всех доступных на устройстве контрактов. Без PIN и токенов. Это не полная копия сервера.</p><div id="cs-info"></div><button class="primary full" id="cs-save">Сохранить JSON в Файлы</button><hr><h3>Восстановление</h3><p>Войди в тот же аккаунт, открой нужный контракт и синхронизируй склад. Копия возвращает отсутствующие черновики и настройки; старые остатки и очередь автоматически не отправляются.</p><input id="cs-file" type="file" accept=".json,application/json"><div id="cs-review"></div></div></div>';
 doc.body.append(el);el.querySelector(".close").onclick=()=>el.remove();el.onclick=e=>{if(e.target===el)el.remove()};
 const info=el.querySelector("#cs-info"),review=el.querySelector("#cs-review");
 const msg=(where,s)=>{const p=doc.createElement("p");p.textContent=s;where.append(p)};
 const btn=(where,s,fn)=>{const b=doc.createElement("button");b.type="button";b.className="secondary full";b.textContent=s;b.onclick=fn;where.append(b)};
 const archive=api.storage.getItem("kambuz_recovery_archive_v514");if(archive)btn(info,"Скачать аварийный архив после восстановления",()=>{try{download(JSON.parse(archive),"crewstock-emergency-archive.json")}catch(e){msg(info,e.message)}});
 try{for(const w of collect(raw,api).workspaces)msg(info,w.name+": "+arr(w.data.kambuz_items).length+" карточек · "+arr(w.data.kambuz_ops).length+" операций · "+arr(w.data.kambuz_pending_ops).length+" в очереди"+(!w.data.kambuz_items?" · нет локального снимка":""))}catch(e){msg(info,e.message)}
 el.querySelector("#cs-save").onclick=()=>{try{const b=collect(raw,api);download(b,"crewstock-backup-"+b.created_at.replace(/[:.]/g,"-")+".json");msg(info,"Файл сформирован. Проверь сохранение вне приложения.")}catch(e){msg(info,e.message)}};
 el.querySelector("#cs-file").onchange=async e=>{review.replaceChildren();const f=e.target.files?.[0];if(!f)return;try{
  if(f.size>20*1024*1024)throw Error("Файл больше 20 МБ");
  const b=validate(JSON.parse(await f.text()),api.owner),p=plan(b,raw,api);
  msg(review,"Копия от "+new Date(b.created_at).toLocaleString("ru-RU")+" · "+p.workspace.name);
  msg(review,"Отсутствующих локальных записей для восстановления: "+p.entries.length+". Уже имеющиеся записи не заменяются.");
  if(p.skipped.length)msg(review,"Пропущено: "+p.skipped.join("; "));
  if(p.queue.length){msg(review,"В копии "+p.queue.length+" задач очереди. Не будут повторно отправлены автоматически.");const c=root.CREWSTOCK_RECOVERY_CORE;if(c){const local=arr(raw.getItem(api.scopeKey("kambuz_ops",p.workspace.id)));const compared=c.review(p.queue,local);btn(review,"Сравнить очередь с локальной историей",()=>download({contract_id:p.workspace.id,source:"Локальный журнал, не подтверждение сервера",review:compared},"crewstock-queue-comparison.json"))}btn(review,"Сохранить очередь для ручной сверки",()=>download({contract_id:p.workspace.id,created_at:b.created_at,queue:p.queue},"crewstock-pending-review.json"))}
  btn(review,"Снимок склада и операций для сверки",()=>download({contract_id:p.workspace.id,created_at:b.created_at,items:arr(p.workspace.data.kambuz_items),operations:arr(p.workspace.data.kambuz_ops)},"crewstock-recovery-snapshot.json"));
  if(p.entries.length)btn(review,"Восстановить отсутствующие записи",()=>{try{const fresh=plan(b,raw,api);if(root.confirm("Восстановить "+fresh.entries.length+" локальных записей? Сервер и существующие данные не изменятся.")){restore(raw,fresh.entries);root.location.reload()}}catch(err){msg(review,err.message)}});
 }catch(err){msg(review,err.message)}};
}
root.CREWSTOCK_41={openBackup,dashboard};
})(typeof window!=="undefined"?window:null);
