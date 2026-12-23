/* CrewStock 4.4: lot register, asset passports, faults and returnable stores. */
(function(root){
"use strict";
if(!root?.document)return;
const doc=root.document,api=root.KAMBUZ_CONTRACTS,core=root.CREWSTOCK_ASSETS_CORE,store=api.storage;
const CACHE="kambuz_assets_cache_v44",PENDING="kambuz_loan_pending_v44";
const tables={lots:"crewstock_lot_register",assets:"crewstock_assets",faults:"crewstock_asset_faults",loans:"crewstock_loan_events"};
const snapshot=()=>root.CREWSTOCK_STORES_APP.snapshot(),id=()=>root.crypto.randomUUID();
const name=i=>[i.brand,i.name].filter(Boolean).join(" ");
const fmt=n=>Number(n||0).toLocaleString("ru-RU",{maximumFractionDigits:3});
const node=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,fn,cls="secondary")=>{const b=node("button",text,cls);b.type="button";b.onclick=fn;return b};
const field=(label,control)=>{const n=node("label",null,"cs42-field");n.append(node("span",label),control);return n};
const input=(value,type="text",max)=>{const n=node("input");n.type=type;n.value=value??"";if(max)n.maxLength=max;return n};
const select=(options,value)=>{const n=node("select");for(const [v,t] of options){const o=node("option",t);o.value=v;n.append(o)}n.value=value??"";return n};
const card=()=>node("div",null,"cs42-card");
function modal(title){
 doc.getElementById("cs44-overlay")?.remove();
 const el=node("div",null,"cs42-overlay");el.id="cs44-overlay";el.style.zIndex="230000";
 const wrap=node("section",null,"cs42-wrap"),head=node("header",null,"cs42-head"),body=node("div"),status=node("p",null,"cs42-status");
 const close=button("×",()=>{if(!el.dataset.busy)el.remove()},"cs42-close");close.setAttribute("aria-label","Закрыть");
 head.append(node("h2",title),close);wrap.append(head,status,body);el.append(wrap);doc.body.append(el);
 return {el,body,close,info:(text,error=false)=>{status.textContent=text;status.classList.toggle("error",error)}};
}
function scoped(){return api.isContract&&!!api.owner}
function allowed(){if(!scoped())throw Error("Этот модуль доступен в новом контракте");if(api.active.status==="archived")throw Error("Контракт закрыт");if(!root.CREWSTOCK_OFFLINE.isOnline())throw Error("Для записи нужен интернет")}
function read(key){try{const x=JSON.parse(store.getItem(key)||"null");return x?.owner===api.owner&&x.contract===api.active.id?x:null}catch{return null}}
function write(key,x){store.setItem(key,JSON.stringify({...x,owner:api.owner,contract:api.active.id}))}
async function all(client,table,sort="id"){
 let rows=[];for(let offset=0;;offset+=500){const {data,error}=await client.from(table).select("*").eq("contract_id",api.active.id).order(sort,{ascending:true}).range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)return rows}
}
async function load(kind){
 if(!scoped())throw Error("Создай новый контракт. Старый склад не изменяется.");
 const cache=read(CACHE)||{};
 try{const c=await api.registryClient(),rows=await all(c,tables[kind],kind==="lots"?"item_id":"id");
 try{write(CACHE,{...read(CACHE),[kind]:rows,[kind+"At"]:new Date().toISOString()})}catch{}
 return {rows,online:true,source:"Облако"};
 }catch(e){if(!Array.isArray(cache[kind]))throw Error("Нет доступной копии. Открой раздел с интернетом: "+(e.message||"связь"));return {rows:cache[kind],online:false,source:"Кэш от "+new Date(cache[kind+"At"]).toLocaleString("ru-RU")}}
}
async function busy(ui,fn){if(ui.el.dataset.busy)return;ui.el.dataset.busy="1";ui.body.inert=true;try{await fn()}catch(e){ui.info(e.message||"Не удалось сохранить",true)}finally{ui.body.inert=false;delete ui.el.dataset.busy}}
function csv(rows,filename){
 const cell=v=>'"'+String(v??"").replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';
 const a=node("a"),u=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(r=>r.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));a.href=u;a.download=filename;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000);
}
function openLots(prefill=""){
 const ui=modal("Партии и сроки годности");ui.info("Загрузка…");
 (async()=>{try{
 const data=await load("lots");if(!ui.el.isConnected)return;
 const s=snapshot(),items=s.items.filter(i=>["Продукты","Химия"].includes(i.category)).sort((a,b)=>name(a).localeCompare(name(b),"ru"));
 const pick=select([["","Выбрать товар"],...items.map(i=>[i.id,name(i)+" · "+fmt(i.qty)+" "+i.unit])],prefill),form=card(),list=card(),threshold=select([["7","7 дней"],["14","14 дней"],["30","30 дней"],["90","90 дней"]],"14");
 let regs=data.rows;
 ui.body.append(node("p","Реестр фактически посчитанных партий. Приход, расход и корректировки не угадывают конкретную партию: после изменения склада нужна повторная сверка.","cs42-note"),field("Предупреждать заранее",threshold),list,field("Товар для сверки",pick),form);
 const status=(r,i)=>core.registerStatus(r,i,!data.online||s.pending>0);
 function warnings(){
  const today=core.day(new Date()),results=[];for(const r of regs){const i=items.find(i=>i.id===r.item_id);if(!i)continue;for(const l of r.lots||[]){const e=core.expiryStatus(l.expiry,today,Number(threshold.value));if(e.status!=="ok")results.push({r,i,l,e})}}
  return results.sort((a,b)=>(a.e.days??Infinity)-(b.e.days??Infinity));
 }
 const labels={expired:"Срок истёк",soon:"Срок приближается",unknown:"Дата не указана"};
 function draw(){const ws=warnings();list.replaceChildren(node("h3","Контроль сроков · "+ws.length));for(const {r,i,l,e} of ws){const stale=status(r,i)==="stale";list.append(button(name(i)+" · "+l.lot+" · "+fmt(l.qty)+" "+r.stock_unit+" · "+labels[e.status]+(l.expiry?" "+l.expiry:"")+(stale?" · требуется сверка":""),()=>{pick.value=i.id;edit()},"secondary full"))}
 const stale=regs.filter(r=>status(r,items.find(i=>i.id===r.item_id))==="stale").length;list.append(node("small","Реестров: "+regs.length+" · требуют сверки: "+stale+". "+data.source));if(!ws.length)list.append(node("small","Нет предупреждений по внесённым партиям. Это не означает, что весь склад проверен."));
 list.append(button("CSV: все партии",()=>csv([["Товар","Партия","Количество","Ед.","Годен до","Сверка","Проверено"],...regs.flatMap(r=>(r.lots||[]).map(l=>[items.find(i=>i.id===r.item_id)?.name||r.item_id,l.lot,l.qty,r.stock_unit,l.expiry||"",status(r,items.find(i=>i.id===r.item_id)),r.checked_at]))],"crewstock-lots.csv")));
 }
 function edit(){
  form.replaceChildren();const i=items.find(i=>i.id===pick.value);if(!i)return;
  const reg=regs.find(r=>r.item_id===i.id);let rows=(reg?.lots||[]).map(l=>({...l}));
  form.append(node("h3",name(i)),node("p","Остаток в приложении: "+fmt(i.qty)+" "+i.unit+" · "+(reg?(status(reg,i)==="stale"?"Требуется сверка":"Сверено "+new Date(reg.checked_at).toLocaleString("ru-RU")):"Партий нет")));
  const editors=node("div"),sum=node("p"),controls=node("div");form.append(editors,sum,controls);
  function tally(){try{const t=core.cleanLots(rows,i.qty);sum.textContent="Распределено по партиям: "+fmt(t.tracked)+" · без партии: "+fmt(t.unknown)+" "+i.unit}catch(e){sum.textContent=e.message}}
  function redraw(){editors.replaceChildren();rows.forEach((l,n)=>{const box=card(),lot=input(l.lot,"text",100),qty=input(l.qty),expiry=input(l.expiry,"date");qty.inputMode="decimal";lot.oninput=()=>{l.lot=lot.value;tally()};qty.oninput=()=>{l.qty=qty.value;tally()};expiry.onchange=()=>{l.expiry=expiry.value;tally()};box.append(field("Номер партии / маркировка",lot),field("Факт, "+i.unit,qty),field("Годен до (пусто, если неизвестно)",expiry),button("Убрать из реестра",()=>{rows.splice(n,1);redraw()}));editors.append(box)});tally()}
  controls.append(button("Добавить партию",()=>{if(rows.length>=100){ui.info("Максимум 100 партий",true);return}rows.push({lot:"",qty:"",expiry:""});redraw()}),button("Подтвердить сверку",()=>busy(ui,async()=>{
   allowed();if(!root.CREWSTOCK_42_CAN_POST?.())throw Error("Сначала синхронизируй склад");
   const t=core.cleanLots(rows,i.qty);if(!root.confirm("Сохранить реестр: "+fmt(t.tracked)+" "+i.unit+" распределено, "+fmt(t.unknown)+" без партии? Остаток не изменится."))return;
   const c=await api.registryClient(),{data:fresh,error:err}=await c.from("kambuz_contract_items").select("id,qty,unit,updated_at,category").eq("contract_id",api.active.id).eq("id",i.id).single();if(err)throw err;
   if(Number(fresh.qty)!==Number(i.qty)||fresh.unit!==i.unit||Date.parse(fresh.updated_at)!==Date.parse(i.updated_at))throw Error("Склад изменился. Обнови приложение, затем пересчитай партии.");
   const values={stock_unit:i.unit,stock_qty:fresh.qty,stock_updated_at:fresh.updated_at,lots:t.rows};
   const query=reg?c.from(tables.lots).update(values).eq("contract_id",api.active.id).eq("item_id",i.id):c.from(tables.lots).insert({...values,contract_id:api.active.id,item_id:i.id});
   const {data:saved,error}=await query.select("*").single();if(error)throw error;
   regs=[...regs.filter(r=>r.item_id!==i.id),saved];try{write(CACHE,{...read(CACHE),lots:regs,lotsAt:new Date().toISOString()})}catch{}
   ui.info("Реестр сохранён. Остатки не изменены.");draw();edit();
  }),"primary full"));
  redraw();
 }
 pick.onchange=edit;threshold.onchange=draw;draw();edit();ui.info(data.source+". Для записи нужен интернет.");
 }catch(e){ui.info(e.message,true)}})();
}
function openAssets(){
 const ui=modal("Оборудование и инвентарь");ui.info("Загрузка…");
 (async()=>{try{
 const [a,f]=await Promise.all([load("assets"),load("faults")]);if(!ui.el.isConnected)return;
 let assets=a.rows,faults=f.rows;const search=input(""),list=card(),form=card();search.placeholder="Название, модель, номер, помещение";
 ui.body.append(node("p","Паспорта отдельных единиц оборудования. Не создают и не списывают складские карточки.","cs42-note"),field("Поиск",search),list,form);
 function saveCache(){try{write(CACHE,{...read(CACHE),assets,faults,assetsAt:new Date().toISOString(),faultsAt:new Date().toISOString()})}catch{}}
 function draw(){
  const q=search.value.toLowerCase().trim(),xs=assets.filter(x=>[x.name,x.model,x.serial_no,x.location].join(" ").toLowerCase().includes(q));
  list.replaceChildren(node("h3","Паспорта · "+xs.length),button("Новый паспорт",()=>edit(null),"primary full"));
  for(const x of xs){const n=faults.filter(f=>f.asset_id===x.id&&f.status==="open").length;list.append(button(x.name+" · "+core.conditions[x.condition]+(x.location?" · "+x.location:"")+(n?" · открытых неисправностей: "+n:""),()=>edit(x),"secondary full"))}
  list.append(button("CSV: паспорта и состояние",()=>csv([["Название","Модель","Серийный номер","Помещение","Состояние","Примечания","Инструкция","Открытых неисправностей"],...xs.map(x=>[x.name,x.model,x.serial_no,x.location,core.conditions[x.condition],x.notes,x.manual_ref,faults.filter(f=>f.asset_id===x.id&&f.status==="open").length])],"crewstock-assets.csv")));
  list.append(button("CSV: журнал неисправностей",()=>csv([["Оборудование","Дата","Неисправность","Статус","Решение","Закрыта"],...faults.map(f=>[assets.find(a=>a.id===f.asset_id)?.name||f.asset_id,f.created_at,f.description,f.status==="open"?"Открыта":"Устранена",f.resolution,f.resolved_at])],"crewstock-faults.csv")));
 }
 function edit(x){
  form.replaceChildren(node("h3",x?"Паспорт: "+x.name:"Новый паспорт"));
  const fields={};for(const [k,l,max] of [["name","Название",200],["model","Модель",200],["serial_no","Серийный / инвентарный номер",200],["location","Помещение",200],["notes","Примечания",2000],["manual_ref","Ссылка / название инструкции",500]]){const n=input(x?.[k],"text",max);fields[k]=n;form.append(field(l,n))}
  const condition=select(Object.entries(core.conditions),x?.condition||"working");form.append(field("Состояние",condition));
  form.append(button("Сохранить паспорт",()=>busy(ui,async()=>{allowed();const v=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,n.value.trim()]));if(!v.name)throw Error("Укажи название");v.condition=condition.value;const c=await api.registryClient();const q=x?c.from(tables.assets).update(v).eq("contract_id",api.active.id).eq("id",x.id):c.from(tables.assets).insert({...v,contract_id:api.active.id});const {data,error}=await q.select("*").single();if(error)throw error;assets=[...assets.filter(a=>a.id!==data.id),data];saveCache();draw();edit(data);ui.info("Паспорт сохранён")}),"primary full"));
  if(!x)return;
  const history=card(),description=input("","text",2000);form.append(history);
  history.append(node("h3","Журнал неисправностей"),field("Новая неисправность",description),button("Зарегистрировать",()=>busy(ui,async()=>{allowed();if(!description.value.trim())throw Error("Опиши неисправность");const c=await api.registryClient();const {data,error}=await c.from(tables.faults).insert({contract_id:api.active.id,asset_id:x.id,description:description.value.trim()}).select("*").single();if(error)throw error;faults.push(data);saveCache();draw();edit(x);ui.info("Неисправность зарегистрирована. При необходимости измени состояние паспорта.")}),"primary full"));
  for(const f of faults.filter(f=>f.asset_id===x.id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))){const box=card();box.append(node("b",f.status==="open"?"Открыта":"Устранена"),node("p",f.description),node("small",new Date(f.created_at).toLocaleString("ru-RU")));if(f.status==="open"){const res=input("","text",2000);box.append(field("Как устранили",res),button("Закрыть неисправность",()=>busy(ui,async()=>{allowed();if(!res.value.trim())throw Error("Опиши результат ремонта");const c=await api.registryClient();const {data,error}=await c.from(tables.faults).update({status:"resolved",resolution:res.value.trim()}).eq("contract_id",api.active.id).eq("id",f.id).eq("status","open").select("*").single();if(error)throw error;faults=[...faults.filter(y=>y.id!==data.id),data];saveCache();draw();edit(x);ui.info("Неисправность закрыта")})))}else box.append(node("p",f.resolution),node("small","Закрыта: "+new Date(f.resolved_at).toLocaleString("ru-RU")));history.append(box)}
 }
 search.oninput=draw;draw();edit(null);ui.info(a.source+" · журнал: "+f.source+". Изменения онлайн.");
 }catch(e){ui.info(e.message,true)}})();
}
function openLoans(prefill=""){
 const ui=modal("Выдача и возврат белья");ui.info("Загрузка…");
 (async()=>{try{
 const data=await load("loans");if(!ui.el.isConnected)return;
 let events=data.rows;const items=snapshot().items.filter(i=>["Хозтовары","Инвентарь","Посуда"].includes(i.category)).sort((a,b)=>name(a).localeCompare(name(b),"ru"));
 const form=card(),list=card(),search=input(""),pendingBox=card();search.placeholder="Каюта или товар";
 ui.body.append(node("p","Временная выдача уменьшает свободный остаток; возврат увеличивает его. Это корректировки, не потребление. При инвентаризации считай только имущество на складе, не включай выданное в каюты. Окончательный расход оформляй отдельно. При возврате повреждённого имущества оно попадает обратно на склад: при необходимости оформи списание.","cs42-note"),pendingBox,form,field("Поиск выданного",search),list);
 const updateCache=()=>{try{write(CACHE,{...read(CACHE),loans:events,loansAt:new Date().toISOString()})}catch{}};
 function pending(){return read(PENDING)?.event||null}
 function same(a,b){return a.id===b.id&&a.contract_id===b.contract_id&&a.item_id===b.item_id&&a.kind===b.kind&&(a.parent_id||null)===(b.parent_id||null)&&Number(a.quantity)===Number(b.quantity)&&a.unit===b.unit&&a.destination===b.destination&&a.condition===b.condition&&a.note===b.note}
 async function send(ev){
  allowed();if(!root.CREWSTOCK_42_CAN_POST?.())throw Error("Сначала дождись завершения синхронизации и отправь старые операции.");
  if(!pending())write(PENDING,{event:ev});
  else if(!same(pending(),ev))throw Error("Сначала проверь предыдущую выдачу");
  const c=await api.registryClient();
  // Check a previously submitted event before attempting an insert again.
  const {data:known,error:checkError}=await c.from(tables.loans).select("*").eq("contract_id",api.active.id).eq("id",ev.id).maybeSingle();
  if(checkError)throw checkError;
  if(known&&!same(known,ev))throw Error("Конфликт идентификатора операции. Не отправляй её повторно.");
  const {data:saved,error}=known?{data:known,error:null}:await c.from(tables.loans).insert(ev).select("*").single();
  let confirmed=saved;
  if(error){
   const {data:existing,error:lookup}=await c.from(tables.loans).select("*").eq("contract_id",api.active.id).eq("id",ev.id).maybeSingle();
   if(!lookup&&existing&&same(existing,ev))confirmed=existing;
   else if(!lookup&&!existing&&["P0001","23514","23503","23505","42501","22P02","22003","23502"].includes(error.code)){store.removeItem(PENDING);drawPending();throw Error(error.message)}
   else {drawPending();throw Error("Подтверждение не получено. Повтори проверку той же операции; двойной выдачи не будет.")}
  }
  if(!confirmed||!same(confirmed,ev))throw Error("Сервер не подтвердил операцию");
  events=[...events.filter(e=>e.id!==confirmed.id),confirmed];updateCache();store.removeItem(PENDING);store.removeItem("kambuz_last_clean_sync");
  ui.body.replaceChildren(node("p",ev.kind==="issue"?"Временная выдача сохранена.":"Возврат сохранён.","cs42-card"),button("Обновить склад",()=>root.location.reload(),"primary full"));ui.close.onclick=()=>root.location.reload();ui.info("Остаток изменён на сервере. Обнови приложение перед новой операцией.");
 }
 function drawPending(){const ev=pending();pendingBox.replaceChildren();pendingBox.hidden=!ev;form.inert=!!ev;list.inert=!!ev;if(ev)pendingBox.append(node("b","Ожидает подтверждения"),node("p",ev.item_name+" · "+fmt(ev.quantity)+" "+ev.unit+" · "+ev.destination),button("Проверить / повторить",()=>busy(ui,async()=>{try{await send(ev)}finally{if(pending())drawPending()}}),"primary full"))}
 const pick=select([["","Выбрать товар"],...items.map(i=>[i.id,name(i)+" · свободно "+fmt(i.qty)+" "+i.unit])],prefill),qty=input(""),destination=input("","text",100),note=input("","text",500),cond=select(Object.entries(core.loanConditions),"good");qty.inputMode="decimal";
 form.append(node("h3","Временная выдача"),field("Товар",pick),field("Количество",qty),field("Каюта / помещение",destination),field("Состояние",cond),field("Комментарий",note));
 form.append(button("Выдать с возвратом",()=>busy(ui,async()=>{
  allowed();const i=items.find(i=>i.id===pick.value),n=core.number(qty.value),dest=destination.value.trim();
  if(!i||n>Number(i.qty)||!dest)throw Error("Проверь товар, свободный остаток и помещение");
  if(!root.confirm("Временно выдать "+fmt(n)+" "+i.unit+" · "+dest+"?"))return;
  try{await send({id:id(),contract_id:api.active.id,item_id:i.id,kind:"issue",parent_id:null,quantity:n,item_name:i.name,unit:i.unit,destination:dest,condition:cond.value,note:note.value.trim()})}finally{if(pending())drawPending()}
 }),"primary full"));
 function draw(){
  const q=search.value.toLowerCase().trim(),rows=core.loanBalances(events).filter(e=>[e.item_name,e.destination].join(" ").toLowerCase().includes(q));
  list.replaceChildren(node("h3","На руках · "+rows.filter(x=>x.outstanding>0).length+" выдач"));
  for(const e of rows.filter(x=>x.outstanding>0)){const box=card(),quantity=input(String(e.outstanding)),condition=select(Object.entries(core.loanConditions),"good"),comment=input("","text",500);quantity.inputMode="decimal";
   box.append(node("b",e.destination+" · "+e.item_name),node("p","Выдано "+fmt(e.quantity)+" · возвращено "+fmt(e.returned)+" · на руках "+fmt(e.outstanding)+" "+e.unit),node("small","Выдано "+new Date(e.created_at).toLocaleString("ru-RU")+" · "+core.loanConditions[e.condition]),field("Вернуть, "+e.unit,quantity),field("Состояние при возврате",condition),field("Комментарий",comment));
   box.append(button("Принять возврат",()=>busy(ui,async()=>{allowed();const n=core.number(quantity.value);if(n>e.outstanding)throw Error("Нельзя вернуть больше выданного");if(!root.confirm("Принять "+fmt(n)+" "+e.unit+" обратно на склад?"))return;try{await send({id:id(),contract_id:api.active.id,item_id:e.item_id,parent_id:e.id,kind:"return",quantity:n,item_name:e.item_name,unit:e.unit,destination:e.destination,condition:condition.value,note:comment.value.trim()})}finally{if(pending())drawPending()}}),"primary full"));list.append(box)
  }
  const done=rows.filter(e=>!e.outstanding);list.append(node("small","Полностью возвращённых выдач: "+done.length));list.append(button("CSV: история выдачи и возвратов",()=>csv([["Дата","Тип","Товар","Каюта","Кол-во","Ед.","Состояние","Комментарий","ID выдачи"],...events.map(e=>[e.created_at,e.kind==="issue"?"Выдано":"Возвращено",e.item_name,e.destination,e.quantity,e.unit,core.loanConditions[e.condition],e.note,e.parent_id||e.id])],"crewstock-loans.csv")));
 }
 search.oninput=draw;draw();drawPending();ui.info(data.source+". Изменения только онлайн; перед выдачей проверь свободный остаток.");
 }catch(e){ui.info(e.message,true)}})();
}
function homeSummary(items){
 if(!scoped())return "";
 const cache=read(CACHE),pending=read(PENDING)?.event;
 const messages=[];
 if(pending)messages.push("Есть выдача / возврат без подтверждения сервера");
 if(Array.isArray(cache?.lots)){
  const today=core.day(new Date());let alerts=0,stale=0;
  for(const r of cache.lots){const i=items.find(i=>i.id===r.item_id);if(core.registerStatus(r,i)==="stale")stale++;for(const l of r.lots||[]){const e=core.expiryStatus(l.expiry,today);if(e.status==="expired"||e.status==="soon")alerts++}}
  messages.push("Срок ≤ 14 дней / истёк: "+alerts+" · реестров требуют сверки: "+stale+" (по кэшу)");
 }
 if(Array.isArray(cache?.faults))messages.push("Открытые неисправности: "+cache.faults.filter(f=>f.status==="open").length+" (по кэшу)");
 if(Array.isArray(cache?.loans))messages.push("Выдач на руках: "+core.loanBalances(cache.loans).filter(x=>x.outstanding>0).length+" (по кэшу)");
 return messages.join(" · ");
}
root.CREWSTOCK_ASSETS={openLots,openAssets,openLoans,homeSummary};
})(typeof window!=="undefined"?window:null);