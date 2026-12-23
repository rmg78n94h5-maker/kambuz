/* CrewStock 4.5: offline shipboard work journal, schedules and handover. */
(function(root){
"use strict";
if(!root?.document)return;
const doc=root.document,api=root.KAMBUZ_CONTRACTS,store=api.storage,core=root.CREWSTOCK_WORK_CORE,KEY="kambuz_work_v45";
const table="crewstock_work_events",today=()=>core.day(new Date());
const node=(tag,t,cls)=>{const n=doc.createElement(tag);if(t!=null)n.textContent=t;if(cls)n.className=cls;return n};
const button=(t,fn,cls="secondary")=>{const b=node("button",t,cls);b.type="button";b.onclick=fn;return b};
const field=(l,c)=>{const n=node("label",null,"cs42-field");n.append(node("span",l),c);return n};
const input=(v="",type="text")=>{const n=node("input");n.type=type;n.value=v;return n};
const select=(options,v)=>{const n=node("select");for(const [k,t] of options){const o=node("option",t);o.value=k;n.append(o)}n.value=v;return n};
const card=()=>node("div",null,"cs42-card");
const fmt=n=>Number(n||0).toLocaleString("ru-RU",{maximumFractionDigits:3});
const arr=x=>Array.isArray(x)?x:[];
const fresh=()=>({owner:api.owner,contract:api.active.id,events:[],pending:[],errors:{},lastSync:null});
function read(){
 const raw=store.getItem(KEY);if(!raw)return fresh();
 const x=JSON.parse(raw);
 if(x.owner!==api.owner||x.contract!==api.active.id||!Array.isArray(x.events)||!Array.isArray(x.pending))throw Error("Локальный журнал другого аккаунта или повреждён. Сохрани резервную копию.");
 return {...x,errors:x.errors||{}};
}
function write(x){store.setItem(KEY,JSON.stringify(x))}
function access(){if(!api.owner)throw Error("Сначала войди в аккаунт");if(api.active.status==="archived")throw Error("Контракт закрыт")}
function signal(){try{root.CREWSTOCK_WORK_REFRESH?.()}catch{}}
function append(kind,p,date,taskId=null){
 access();if(kind!=="task"&&date>today())throw Error("Нельзя отметить событие будущей датой");const x=read(),payload=core.validate(kind,p,date);
 if(["done","retire"].includes(kind)){const task=x.events.find(e=>e.id===taskId&&e.kind==="task");if(!task||date<task.work_date)throw Error("Задача не найдена или неверная дата");if(x.events.some(e=>e.kind==="retire"&&e.task_id===taskId&&e.work_date<=date))throw Error("Задача отключена");if(kind==="done"&&x.events.some(e=>e.kind==="done"&&e.task_id===taskId&&e.work_date===date))throw Error("Задача уже отмечена за эту дату")}
 const e={id:root.crypto.randomUUID(),contract_id:api.active.id,kind,task_id:taskId,work_date:date,payload:{...payload,operator:String(store.getItem("kambuz_user")||"").slice(0,120)},recorded_at:new Date().toISOString()};
 x.events.push(e);if(api.isContract)x.pending.push(e.id);write(x);signal();void sync();return e;
}
let syncing=null;
async function fetchAll(c){
 const rows=[];for(let offset=0;;offset+=500){const {data,error}=await c.from(table).select("*").eq("contract_id",api.active.id).order("id").range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)return rows}
}
function sync(){
 if(syncing)return syncing;
 if(!api.owner||!api.isContract||!root.CREWSTOCK_OFFLINE.isOnline())return Promise.resolve(false);
 syncing=(async()=>{
  try{
   const c=await api.registryClient(),remote=await fetchAll(c);
   let x=read(),m=core.merge(remote,x.events,x.pending);
   x.events=m.events;x.pending=m.pending;for(const k of Object.keys(x.errors))if(!x.pending.includes(k))delete x.errors[k];for(const k of m.conflicts)x.errors[k]="Конфликт идентификатора";write(x);
   // New events may be added during network I/O; re-read before every write.
   const attempted=new Set(m.conflicts);
   for(;;){
    const eventId=read().pending.find(k=>!attempted.has(k));
    if(!eventId)break;
    attempted.add(eventId);
    const event=read().events.find(e=>e.id===eventId);if(!event)continue;
    const {data,error}=await c.from(table).insert(event).select("*").single();
    let confirmed=data;
    if(error){const {data:known,error:lookup}=await c.from(table).select("*").eq("contract_id",api.active.id).eq("id",eventId).maybeSingle();if(!lookup&&known&&core.same(known,event))confirmed=known;else{const y=read();y.errors[eventId]=error.message||"Нет подтверждения";write(y);continue}}
    if(!confirmed||!core.same(confirmed,event))continue;
    const y=read();y.events=y.events.map(e=>e.id===eventId?confirmed:e);y.pending=y.pending.filter(k=>k!==eventId);delete y.errors[eventId];write(y);
   }
   const final=read();final.lastSync=new Date().toISOString();delete final.syncError;write(final);signal();return !final.pending.length;
  }catch(e){try{const x=read();x.syncError=e.message||"Не удалось синхронизировать";write(x)}catch{}return false}
  finally{syncing=null;signal()}
 })();return syncing;
}
function status(){const x=read();return api.isContract?"В очереди: "+x.pending.length+" · последняя связь: "+(x.lastSync?new Date(x.lastSync).toLocaleString("ru-RU"):"ещё не подтверждена")+(x.syncError?" · "+x.syncError:"")+(Object.keys(x.errors).length?" · ошибок "+Object.keys(x.errors).length:""):"Старый контракт: журнал только на этом устройстве";}
function modal(title){
 doc.getElementById("cs45-overlay")?.remove();const el=node("div",null,"cs42-overlay");el.id="cs45-overlay";el.style.zIndex="240000";
 const wrap=node("section",null,"cs42-wrap"),head=node("header",null,"cs42-head"),body=node("div"),info=node("p",null,"cs42-status");head.append(node("h2",title),button("×",()=>el.remove(),"cs42-close"));wrap.append(head,info,body);el.append(wrap);doc.body.append(el);
 return {el,body,info:(t,err=false)=>{info.textContent=t;info.classList.toggle("error",err)}};
}
function guard(ui,fn){try{fn()}catch(e){ui.info(e.message,true)}}
function syncButton(ui,redraw){return button("Синхронизировать журнал",async()=>{ui.info("Синхронизация…");await sync();if(!ui.el.isConnected)return;guard(ui,()=>{redraw();ui.info(status())})})}
function download(text,filename,type="text/plain;charset=utf-8"){const a=node("a"),u=URL.createObjectURL(new Blob([text],{type}));a.href=u;a.download=filename;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000)}
function csv(rows,filename){const cell=v=>'"'+String(v??"").replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';download("\uFEFF"+rows.map(r=>r.map(cell).join(";")).join("\r\n"),filename,"text/csv;charset=utf-8")}
function openTasks(filter="all"){
 const ui=modal("Рабочий чек-лист"),date=input(today(),"date"),category=select([["all","Все задачи"],...Object.entries(core.categories)],filter),list=card(),form=card(),history=card();
 const title=input(),place=input(),type=select(Object.entries(core.categories),filter==="all"?"daily":filter),interval=input("1","number"),start=input(today(),"date");
 title.maxLength=200;place.maxLength=120;interval.min="1";interval.max="365";
 ui.body.append(node("p","Судовая дата берётся с устройства; при необходимости измени её. Просроченная задача остаётся в списке до фактического выполнения. Следующий срок отсчитывается от последнего выполнения.","cs42-note"),field("Судовая дата",date),field("Раздел",category),list,form,history);
 const labels={overdue:"Просрочено",due:"Сегодня",done:"Выполнено",upcoming:"Запланировано"};
 function draw(){
  const x=read(),all=core.schedule(x.events,date.value),rows=all.filter(t=>category.value==="all"||t.task.payload.category===category.value);list.replaceChildren(node("h3","Задачи · "+rows.length));
  for(const t of rows){const e=t.task,p=e.payload,box=card(),note=input();note.maxLength=2000;
   box.append(node("b",labels[t.status]+" · "+p.title),node("small",p.place+" · "+core.categories[p.category]+" · каждые "+p.interval_days+" дн."),node("p","Следующий срок: "+t.due+" · последний раз: "+(t.last||"не отмечено")),field("Комментарий к выполнению",note));
   const done=button("Выполнено "+date.value,()=>guard(ui,()=>{append("done",{note:note.value},date.value,e.id);draw();ui.info("Запись сохранена. "+status())}),"primary full");done.disabled=t.last===date.value||date.value<e.work_date||date.value>today();box.append(done);
   box.append(button("Отключить задачу",()=>guard(ui,()=>{const reason=root.prompt("Причина отключения (история останется):");if(reason==null)return;append("retire",{note:reason},date.value,e.id);draw()})));list.append(box)
  }
  if(!rows.length)list.append(node("small","Задачи не настроены. Добавь свои или выбери шаблон ниже."));
  for(const k of x.pending.filter(k=>x.errors[k]))list.append(node("p","Не отправлено: "+x.errors[k],"cs42-note"));
  history.replaceChildren(node("h3","Последние отметки"));const tasks=new Map(x.events.filter(e=>e.kind==="task").map(e=>[e.id,e]));
  for(const e of x.events.filter(e=>["done","retire"].includes(e.kind)&&(category.value==="all"||tasks.get(e.task_id)?.payload.category===category.value)).sort((a,b)=>b.work_date.localeCompare(a.work_date)||b.recorded_at.localeCompare(a.recorded_at)).slice(0,30)){const t=tasks.get(e.task_id);history.append(node("p",e.work_date+" · "+(t?.payload.title||"Задача")+" · "+(e.kind==="done"?"Выполнено":"Отключено")+(e.payload.note?" · "+e.payload.note:"")+(x.pending.includes(e.id)?" · офлайн":"")))}
  ui.info(status());
 }
 form.append(node("h3","Новая повторяющаяся задача"),field("Что сделать",title),field("Помещение / каюта",place),field("Тип",type),field("Интервал, дней",interval),field("Первый срок",start));
 const templates=[["Убрать кают-компанию","Кают-компания","daily",1],["Вымыть санузлы","Общие санузлы","daily",1],["Генеральная уборка камбуза","Камбуз","general",7],["Санитарная обработка поверхностей","Камбуз","sanitation",1],["Сменить постельное бельё","Каюта (укажи номер)","linen",7]];
 const template=select([["","Выбрать шаблон"],...templates.map((t,i)=>[String(i),t[0]])],"");template.onchange=()=>{if(template.value==="")return;const t=templates[Number(template.value)];title.value=t[0];place.value=t[1];type.value=t[2];interval.value=String(t[3])};form.append(field("Шаблоны (изменяй под судно)",template));
 form.append(button("Добавить задачу",()=>guard(ui,()=>{append("task",{title:title.value,place:place.value,category:type.value,interval_days:interval.value},start.value);title.value="";place.value="";draw()}),"primary full"));
 ui.body.append(syncButton(ui,draw),button("CSV: все отметки",()=>guard(ui,()=>{const x=read(),tasks=new Map(x.events.filter(e=>e.kind==="task").map(e=>[e.id,e]));csv([["Судовая дата","Задача","Помещение","Категория","Тип","Комментарий","Статус"],...x.events.filter(e=>["done","retire"].includes(e.kind)).map(e=>{const p=tasks.get(e.task_id)?.payload||{};return [e.work_date,p.title,p.place,core.categories[p.category],e.kind==="done"?"Выполнено":"Отключено",e.payload.note,x.pending.includes(e.id)?"Ожидает":"Сохранено"]})],"crewstock-work-log.csv")})));
 date.onchange=category.onchange=()=>guard(ui,draw);guard(ui,draw);sync().then(()=>{if(ui.el.isConnected)guard(ui,draw)});
}
function openTemperature(){
 const ui=modal("Журнал температур"),form=card(),list=card(),date=input(today(),"date"),measuredTime=input(new Date().toTimeString().slice(0,5),"time"),place=input(),value=input(),min=input(),max=input(),action=input(),from=input(today().slice(0,7)+"-01","date"),to=input(today(),"date"),search=input();
 place.placeholder="Холодильник №1 / морозильная камера";for(const n of [value,min,max])n.inputMode="decimal";action.maxLength=2000;
 form.append(node("p","Вводи реальные показания. Пределы задаются по судовым процедурам и требованиям к хранимой продукции. При отклонении укажи, что предпринято.","cs42-note"),field("Судовая дата",date),field("Время замера (судовое)",measuredTime),field("Камера / оборудование",place),field("Фактическая температура, °C",value),field("Нижний предел, °C",min),field("Верхний предел, °C",max),field("Действие / примечание",action));
 const rows=()=>read().events.filter(e=>e.kind==="temperature"&&e.work_date>=from.value&&e.work_date<=to.value&&e.payload.place.toLowerCase().includes(search.value.toLowerCase().trim())).sort((a,b)=>b.work_date.localeCompare(a.work_date)||b.recorded_at.localeCompare(a.recorded_at));
 function draw(){const x=read(),xs=rows();list.replaceChildren(node("h3","Замеры · "+xs.length));for(const e of xs.slice(0,200)){const p=e.payload,bad=p.value<p.min||p.value>p.max,box=card();box.append(node("b",p.place+" · "+p.value+" °C"),node("small",e.work_date+" "+(p.measured_time||"")+" · записано "+new Date(e.recorded_at).toLocaleString("ru-RU")),node("p",(bad?"ОТКЛОНЕНИЕ":"В заданных пределах")+" · "+p.min+"…"+p.max+" °C"),node("p",p.action||"Без примечания"),node("small",x.pending.includes(e.id)?"Ожидает отправки":"Сохранено"));list.append(box)}if(xs.length>200)list.append(node("small","Первые 200; в CSV все."));ui.info(status())}
 place.onchange=()=>guard(ui,()=>{const last=read().events.filter(e=>e.kind==="temperature"&&e.payload.place.toLowerCase()===place.value.trim().toLowerCase()).sort((a,b)=>b.recorded_at.localeCompare(a.recorded_at))[0];if(last){min.value=String(last.payload.min);max.value=String(last.payload.max)}});
 form.append(button("Сохранить замер",()=>guard(ui,()=>{if(date.value>today())throw Error("Нельзя записать будущий замер");append("temperature",{place:place.value,value:value.value,min:min.value,max:max.value,action:action.value,measured_time:measuredTime.value},date.value);value.value="";action.value="";draw();ui.info("Замер сохранён. "+status())}),"primary full"));
 ui.body.append(form,field("С даты",from),field("По дату",to),field("Поиск по камере",search),list,syncButton(ui,draw),button("CSV: температурный журнал",()=>guard(ui,()=>csv([["Судовая дата","Судовое время замера","Время записи (ISO)","Камера","Температура °C","Нижний предел","Верхний предел","Отклонение","Действие","Пользователь","Статус"],...rows().map(e=>{const p=e.payload;return [e.work_date,p.measured_time,e.recorded_at,p.place,p.value,p.min,p.max,p.value<p.min||p.value>p.max?"Да":"Нет",p.action,p.operator,read().pending.includes(e.id)?"Ожидает":"Сохранено"]})],"crewstock-temperature.csv")),"primary full"));
 from.onchange=to.onchange=search.oninput=()=>guard(ui,draw);guard(ui,draw);sync().then(()=>{if(ui.el.isConnected)guard(ui,draw)});
}
function handover(){
 const x=read(),s=root.CREWSTOCK_STORES_APP.snapshot(),c=api.active,ts=core.schedule(x.events,today()),lines=[];
 const add=(heading,rows)=>{lines.push("",heading,...(rows.length?rows.map(r=>"• "+r):["Нет записей в доступных данных"]))};
 lines.push("CREWSTOCK — ПЕРЕДАЧА ДЕЛ",c.name||"Контракт","Сформировано: "+new Date().toLocaleString("ru-RU"),"Судовая дата: "+today(),"Склад: локальная копия. Последняя полная синхронизация: "+(s.lastSync||"не подтверждена"),"Очередь склада: "+s.pending+"; "+status(),"Не является подтверждением фактической приёмки. Сверить с реальным складом и судовыми журналами.");
 add("Запасы на минимуме / отсутствуют",s.items.filter(i=>Number(i.qty)<=Number(i.min_qty||0)).map(i=>i.name+" · "+fmt(i.qty)+" "+i.unit+" (мин. "+fmt(i.min_qty)+")"));
 add("Задачи к выполнению / просроченные",ts.filter(t=>["due","overdue"].includes(t.status)).map(t=>t.task.payload.title+" · "+t.task.payload.place+" · срок "+t.due));
 add("Температурные отклонения за последние 7 судовых дней",x.events.filter(e=>e.kind==="temperature"&&e.work_date>=core.addDays(today(),-6)&&e.work_date<=today()&&(e.payload.value<e.payload.min||e.payload.value>e.payload.max)).map(e=>e.work_date+" · "+e.payload.place+" · "+e.payload.value+" °C · "+e.payload.action));
 const safe=k=>{try{return JSON.parse(store.getItem(k)||"null")}catch{return null}};
 const a=safe("kambuz_assets_cache_v44");
 if(!Array.isArray(a?.faults)||!Array.isArray(a?.loans)||!Array.isArray(a?.lots))lines.push("ВНИМАНИЕ: часть сведений о партиях, имуществе или неисправностях не загружена.");
 if(a?.owner===api.owner&&a.contract===c.id){
 add("Открытые неисправности (кэш от "+(a.faultsAt||"неизвестно")+")",arr(a.faults).filter(f=>f.status==="open").map(f=>(arr(a.assets).find(y=>y.id===f.asset_id)?.name||f.asset_id)+" · "+f.description));
 add("Имущество на руках (кэш от "+(a.loansAt||"неизвестно")+")",root.CREWSTOCK_ASSETS_CORE.loanBalances(arr(a.loans)).filter(e=>e.outstanding>0).map(e=>e.destination+" · "+e.item_name+" · "+fmt(e.outstanding)+" "+e.unit));
 add("Партии с истёкшим или близким сроком (кэш от "+(a.lotsAt||"неизвестно")+")",arr(a.lots).flatMap(r=>arr(r.lots).filter(l=>["expired","soon","unknown"].includes(root.CREWSTOCK_ASSETS_CORE.expiryStatus(l.expiry,today()).status)).map(l=>(s.items.find(i=>i.id===r.item_id)?.name||r.item_id)+" · "+l.lot+" · "+fmt(l.qty)+" "+r.stock_unit+" · "+(l.expiry||"дата неизвестна")+(root.CREWSTOCK_ASSETS_CORE.registerStatus(r,s.items.find(i=>i.id===r.item_id),s.pending>0)==="stale"?" · требуется сверка":""))));
 }else lines.push("Данные об оборудовании, партиях и возвратном имуществе не загружены.");
 const draft=safe("kambuz_supply_draft_v42");if(draft?.owner===api.owner&&draft.contract_id===c.id)lines.push("Есть локальный черновик накладной: "+(draft.number||"без номера")+(draft.frozen?" · ожидает подтверждения":""));
 const loan=safe("kambuz_loan_pending_v44");if(loan?.owner===api.owner&&loan.contract===c.id)lines.push("ВНИМАНИЕ: есть выдача / возврат без подтверждения.");
 add("Черновик IMPA (не отправленная заявка)",arr(root.KAMBUZ_IMPA?.getDraft?.()).map(i=>i.code+" · "+(i.ru||i.name)+" · "+i.qty+" "+i.uom));
 add("Заметки для сменщика (последние 30)",x.events.filter(e=>e.kind==="note").sort((a,b)=>b.work_date.localeCompare(a.work_date)||b.recorded_at.localeCompare(a.recorded_at)).slice(0,30).map(e=>e.work_date+" · "+e.payload.note));
 lines.push("","Передал: __________________","Принял: __________________","Дата: __________________");
 return lines.join("\n");
}
function openHandover(){
 const ui=modal("Передача дел"),note=node("textarea"),box=card(),pre=node("pre");note.maxLength=2000;note.rows=4;pre.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;font:13px system-ui;margin:0";
 const draw=()=>{pre.textContent=handover();ui.info(status())};box.append(pre);
 ui.body.append(field("Важная заметка для сменщика",note),button("Сохранить заметку",()=>guard(ui,()=>{append("note",{note:note.value},today());note.value="";draw()}),"primary full"),syncButton(ui,draw),box,button("Скачать отчёт TXT",()=>guard(ui,()=>download(handover(),"crewstock-handover-"+today()+".txt")),"primary full"),button("Печать / сохранить PDF",()=>guard(ui,()=>{const w=root.open("","_blank");if(!w)throw Error("Браузер заблокировал окно. Используй TXT.");w.document.title="CrewStock — передача дел";const p=w.document.createElement("pre");p.textContent=handover();p.style.cssText="white-space:pre-wrap;font:13px Arial;padding:16px";w.document.body.append(p);w.print()})));
 guard(ui,draw);sync().then(()=>{if(ui.el.isConnected)guard(ui,draw)});
}
function homeSummary(){try{if(!api.owner)return "";const x=read();if(!x.events.length)return "Настрой задачи и начни вести температурный журнал"+(api.isContract?"":" · локально");const s=core.summary(x.events,today());return "Сегодня: "+s.due+" · просрочено: "+s.overdue+" · выполнено: "+s.done+" · отклонений температуры: "+s.deviations+(api.isContract?" · в очереди "+x.pending.length:" · локальный журнал")}catch{return "Проверь локальный журнал"}}
root.CREWSTOCK_WORK={openTasks,openTemperature,openHandover,homeSummary,sync,record:append,buildHandover:handover};
root.addEventListener("online",()=>{void sync()});doc.addEventListener("visibilitychange",()=>{if(doc.visibilityState==="visible")void sync()});
})(typeof window!=="undefined"?window:null);