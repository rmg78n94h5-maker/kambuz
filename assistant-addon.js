/* CrewStock Assistant 5.0: offline analytical commands. */
(function(root){
"use strict";
if(!root?.document)return;
const doc=root.document,api=root.KAMBUZ_CONTRACTS,core=root.CREWSTOCK_ASSISTANT_CORE,store=api.storage;
const node=(tag,t,cls)=>{const n=doc.createElement(tag);if(t!=null)n.textContent=t;if(cls)n.className=cls;return n};
const button=(t,fn,cls="secondary")=>{const b=node("button",t,cls);b.type="button";b.onclick=fn;return b};
const field=(l,c)=>{const n=node("label",null,"cs42-field");n.append(node("span",l),c);return n};
const select=(options,v)=>{const n=node("select");for(const [k,t] of options){const o=node("option",t);o.value=k;n.append(o)}n.value=v;return n};
const input=(v="",type="text")=>{const n=node("input");n.type=type;n.value=v;return n};
const card=()=>node("div",null,"cs42-card");
const {fmt,money}=core;
const name=i=>[i.brand,i.name].filter(Boolean).join(" ");
const snap=()=>root.CREWSTOCK_STORES_APP.snapshot();
const read=k=>{try{return JSON.parse(store.getItem(k)||"null")}catch{return null}};
const labels={stock:"Контроль остатков",forecast:"Прогноз обеспеченности",order:"Рекомендации к закупке",trend:"Изменение потребления",budget:"Расходы и бюджет",report:"Отчёт по расходу",attention:"Рабочие задачи и имущество",handover:"Передача дел"};
const examples=["Что заканчивается?","Хватит ли провизии на 14 дней?","Сформируй заявку на химию и расходники на 30 дней","Покажи перерасход продуктов","Бюджет провизии за месяц","Отчёт по расходу за 7 дней","Что нужно сделать?","Подготовь передачу дел сменщику"];
function download(text,file,type="text/plain;charset=utf-8"){const a=node("a"),u=URL.createObjectURL(new Blob([text],{type}));a.href=u;a.download=file;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000)}
function csv(rows,file){const c=v=>'"'+String(v??"").replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';download("\uFEFF"+rows.map(r=>r.map(c).join(";")).join("\r\n"),file,"text/csv;charset=utf-8")}
function open(){
 doc.getElementById("cs50-overlay")?.remove();
 const el=node("div",null,"cs42-overlay");el.id="cs50-overlay";el.style.zIndex="250000";
 const wrap=node("section",null,"cs42-wrap"),head=node("header",null,"cs42-head"),body=node("div"),status=node("p",null,"cs42-status"),result=card();
 const close=button("×",()=>el.remove(),"cs42-close");close.setAttribute("aria-label","Закрыть");head.append(node("h2","CrewStock Assistant"),close);wrap.append(head,status,body);el.append(wrap);doc.body.append(el);
 const say=(t,error=false)=>{status.textContent=t;status.classList.toggle("error",error)};
 const query=node("textarea"),days=input("30","number"),period=select([["month","Текущий месяц"],["today","Сегодня"],["yesterday","Вчера"],["days","Последние N дней"]],"month"),scope=select([["all","Все категории"],["stores","Хозяйственные"],...core.cats.map(c=>[c,c])],"all"),search=input();
 query.rows=3;query.maxLength=500;query.placeholder="Например: хватит ли провизии на 14 дней?";days.min="1";days.max="90";search.placeholder="Необязательно: название / бренд товара";
 const controls=card(),quick=card();controls.append(node("p","Офлайн-помощник с распознаванием типовых команд. Не ChatGPT и не облачный ИИ. Распознаёт тип запроса, категорию и период; конкретный товар выбирай через фильтр. Использует локальный склад и журнал; ничего не списывает, не меняет цены и не отправляет поставщику.","cs42-note"),field("Запрос",query),field("Категория по умолчанию",scope),field("Горизонт / число дней",days),field("Период отчёта по умолчанию",period),field("Фильтр товара",search));
 const run=button("Проанализировать",()=>calculate(),"primary full");controls.append(run);
 quick.append(node("h3","Быстрые команды"));for(const q of examples)quick.append(button(q,()=>{query.value=q;calculate()},"secondary full"));
 body.append(controls,quick,result);result.append(node("small","Задай вопрос или выбери команду."));
 function navigate(fn){el.remove();fn()}
 function reportText(title,meta,headers,rows){return [title,...meta,"",headers.join(" | "),...rows.map(r=>r.join(" | "))].join("\n")}
 function renderTable(title,meta,headers,rows,actions=[]){
  result.replaceChildren(node("h3",title));for(const m of meta)result.append(node("p",m,"cs42-note"));
  if(!rows.length)result.append(node("p","Нет подходящих записей в доступных данных."));
  const scroll=node("div");scroll.style.overflowX="auto";const table=node("table");table.style.cssText="width:100%;border-collapse:collapse;font-size:12px";
  const tr=node("tr");for(const h of headers){const th=node("th",h);th.style.cssText="padding:7px;border-bottom:1px solid #9aadb8;text-align:left";tr.append(th)}table.append(tr);
  for(const r of rows.slice(0,200)){const tr=node("tr");for(const v of r){const td=node("td",v??"");td.style.cssText="padding:7px;border-bottom:1px solid #dfe8ec";tr.append(td)}table.append(tr)}scroll.append(table);result.append(scroll);
  if(rows.length>200)result.append(node("small","Первые 200 строк; экспорт содержит все "+rows.length+"."));
  for(const a of actions)result.append(a);
  result.append(button("CSV / Excel",()=>csv([[title],...meta.map(m=>[m]),headers,...rows],"crewstock-assistant-"+core.day(new Date())+".csv"),"primary full"),button("TXT: сохранить ответ",()=>download(reportText(title,meta,headers,rows),"crewstock-assistant-"+core.day(new Date())+".txt")));
 }
 function calculate(){
  try{
   if(!api.owner)throw Error("Сначала войди в аккаунт CrewStock");
   const def=scope.value==="all"?core.cats:scope.value==="stores"?core.cats.slice(1):[scope.value],q=core.parse(query.value,{scope:def,days:Number(days.value),period:period.value});
   if(q.intent==="help"){result.replaceChildren(node("p",q.message));say("Запрос не выполнен");return}
   const s=snap(),filter=core.norm(search.value),a=core.analyze(s,api.active,q);
   if(filter&&["handover","attention"].includes(q.intent))throw Error("Фильтр товара неприменим к этой команде");
   if(filter&&["budget","report"].includes(q.intent))throw Error("Для финансового отчёта убери фильтр товара; суммы считаются по выбранным категориям.");
   const selected=a.rows.filter(r=>!filter||core.norm(name(r.item)).includes(filter));
   if(filter&&!selected.length)throw Error("Товар по фильтру не найден");
   const meta=["Контракт: "+api.active.name+" · расчёт "+a.today,"По локальным данным. Последняя полная синхронизация: "+(a.lastSync||"не подтверждена")+"; задач в очереди склада: "+a.pending,"Категории: "+q.scope.join(", ")+(filter?" · фильтр: "+search.value:"")];
   const header=labels[q.intent];
   say("Расчёт выполнен по доступным данным. Проверь актуальность остатков.");
   if(q.intent==="handover"){
    const txt=root.CREWSTOCK_WORK.buildHandover();const pre=node("pre",txt);pre.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;font:13px system-ui";result.replaceChildren(node("h3",header),pre,button("Скачать отчёт TXT",()=>download(txt,"crewstock-handover-"+a.today+".txt"),"primary full"),button("Открыть передачу дел",()=>navigate(()=>root.CREWSTOCK_WORK.openHandover())));return;
   }
   if(q.intent==="attention"){
    result.replaceChildren(node("h3",header),...meta.map(t=>node("p",t,"cs42-note")),node("p",root.CREWSTOCK_WORK.homeSummary()||"Рабочий журнал не загружен"),node("p",root.CREWSTOCK_ASSETS.homeSummary(s.items)||"Данные имущества не загружены"),button("Чек-лист",()=>navigate(()=>root.CREWSTOCK_WORK.openTasks())),button("Температуры",()=>navigate(()=>root.CREWSTOCK_WORK.openTemperature())),button("Сроки годности",()=>navigate(()=>root.CREWSTOCK_ASSETS.openLots())),button("Неисправности",()=>navigate(()=>root.CREWSTOCK_ASSETS.openAssets())));return;
   }
   if(q.intent==="stock"){
    const rows=selected.filter(r=>!q.lowOnly||r.qty<=r.min).sort((a,b)=>a.qty===0&&b.qty!==0?-1:b.qty===0&&a.qty!==0?1:a.item.name.localeCompare(b.item.name,"ru"));
    meta.push("На минимуме или ниже: "+selected.filter(r=>r.qty<=r.min).length+"; отсутствует: "+selected.filter(r=>r.qty===0).length+"; проверено карточек: "+selected.length+". Минимумы задаются вручную.");
    if(a.counts.invalid)meta.push("Карточек с некорректным остатком в выбранных категориях: "+a.counts.invalid);
    renderTable(header,meta,["Товар","Раздел","Остаток","Ед.","Минимум"],rows.map(r=>[name(r.item),r.item.category,fmt(r.qty),r.item.unit,fmt(r.min)]));return;
   }
   if(["forecast","order"].includes(q.intent)){
    const needed=selected.filter(r=>r.need>0).sort((a,b)=>(a.cover??Infinity)-(b.cover??Infinity)||a.item.name.localeCompare(b.item.name,"ru")),rows=q.intent==="order"?needed:selected.filter(r=>r.rate>0||r.need>0||r.rate===null).sort((a,b)=>(a.cover??Infinity)-(b.cover??Infinity));
    const known=needed.filter(r=>r.estimate!=null),unknown=needed.length-known.length;
    meta.push("Горизонт: "+q.days+" дн.; до 30 завершённых дней истории ("+a.sample+"). Расход без списаний; посуда и инвентарь — только минимум. Не учитываются будущие поставки и изменения экипажа.");
    meta.push(a.sample<3?"Менее 3 дней: только минимальные остатки.":"Нужное количество: максимум расхода на период и минимума минус остаток; несовместимые единицы исключены из прогноза.");
    meta.push("Позиций без измеримого среднесуточного расхода: "+selected.filter(r=>!(r.rate>0)).length+". Нулевой расход не подтверждает, что запас достаточен.");
    meta.push("Рекомендовано пополнить "+needed.length+" поз.; ориентир по текущим известным ценам: "+money(known.reduce((n,r)=>n+r.estimate,0))+"; без цены: "+unknown+". Это не предложение поставщика.");
    if(a.counts.invalid)meta.push("Исключено карточек с некорректным остатком: "+a.counts.invalid);
    const actions=[];
    if(needed.some(r=>r.item.category!=="Продукты")){
     const cached=read("kambuz_stores_impa_links_v43"),links=cached?.owner===api.owner&&cached.contract===api.active.id&&Array.isArray(cached.links)?cached.links:[];
     const catalog=root.KAMBUZ_IMPA_DATA?.items||[],draft=root.KAMBUZ_IMPA?.getDraft?.()||[];
     const plan=root.CREWSTOCK_STORES_CORE.orderPlan(needed.filter(r=>r.item.category!=="Продукты"),links,catalog,draft);
     meta.push("IMPA по локальным привязкам: "+plan.add.length+" новых кодов, "+plan.unlinked.length+" без действующей связи, "+plan.existing.length+" уже в черновике. Привязки могут быть устаревшими.");
     if(plan.add.length)actions.push(button("Предпросмотр черновика IMPA",()=>{
      const preview=card();preview.append(node("h3","К добавлению в IMPA"));for(const i of plan.add)preview.append(node("p",i.code+" · "+(i.ru||i.name)+" · "+fmt(i.qty)+" "+i.uom));
      preview.append(button("Добавить подтверждённые коды",()=>{try{if(!root.confirm("Добавить эти "+plan.add.length+" кодов в черновик? Это не отправка заказа. Проверь фасовку и актуальность расчёта."))return;const latest=snap();const fresh=core.analyze(latest,api.active,q);const verified=fresh.rows.filter(r=>r.need>0&&r.item.category!=="Продукты"&&(!filter||core.norm(name(r.item)).includes(filter)));const current=read("kambuz_stores_impa_links_v43");const freshLinks=current?.owner===api.owner&&current.contract===api.active.id&&Array.isArray(current.links)?current.links:[];const next=root.CREWSTOCK_STORES_CORE.orderPlan(verified,freshLinks,catalog,root.KAMBUZ_IMPA.getDraft());const fingerprint=p=>JSON.stringify(p.map(i=>[i.code,i.uom,i.qty]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));if(fingerprint(next.add)!==fingerprint(plan.add))throw Error("Расчёт изменился. Нажми «Проанализировать» заново.");const count=root.KAMBUZ_IMPA.appendSuggested(next.add);calculate();say("Добавлено "+count+" кодов в черновик IMPA.")}catch(e){say(e.message,true)}},"primary full"));result.append(preview)
     }));
     actions.push(button("Открыть черновик IMPA",()=>navigate(()=>root.KAMBUZ_IMPA.openDraft())));
    }
    renderTable(header,meta,["Товар","Ед.","Остаток","Расход/сутки","Дней хватит","Заказать","Оценка ₽"],rows.map(r=>[name(r.item),r.item.unit,fmt(r.qty),fmt(r.rate),fmt(r.cover),fmt(r.need),r.estimate==null?"—":fmt(r.estimate)]),actions);return;
   }
   if(q.intent==="trend"){
    meta.push("Сравнение двух последовательных завершённых 7-дневных периодов. Сигнал: рост не менее 50% либо появление расхода после нулевого периода. Это не доказательство перерасхода и не норма.");
    if(a.history<14)meta.push("Меньше 14 завершённых дней: недостаточно истории для сравнения.");
    const rows=selected.filter(r=>r.trend).sort((a,b)=>(b.prior7?b.last7/b.prior7:Infinity)-(a.prior7?a.last7/a.prior7:Infinity));
    renderTable(header,meta,["Товар","Ед.","Предыдущие 7 дн.","Последние 7 дн.","Изменение"],rows.map(r=>[name(r.item),r.item.unit,fmt(r.prior7),fmt(r.last7),r.prior7?fmt((r.last7/r.prior7-1)*100)+"%":"Новый расход"]));return;
   }
   if(a.from>a.to)meta.push("Выбранный период предшествует началу доступной истории.");
   meta.push("Период: "+a.from+" — "+a.to+". Известные расходы (потребление и списание): "+money(a.cost)+". Без цены: "+a.missing+"; без карточки: "+a.counts.unknown+"; несовместимых единиц: "+a.counts.unitMismatch+".");
   if(a.limit!=null)meta.push("Лимит провизии за период: "+money(a.limit)+"; остаток по известным ценам: "+money(a.limit-a.cost)+". Постоянная численность экипажа и суточный бюджет из карточки контракта.");
   else if(q.intent==="budget")meta.push("Лимит не рассчитан: выбери только провизию и задай численность / дневной бюджет в контракте. Для хозснабжения лимиты пока не настроены.");
   const rows=selected.filter(r=>r.used||r.written||r.cost||r.missing).sort((a,b)=>b.cost-a.cost);
   renderTable(header,meta,["Товар","Ед.","Расход","Списано","Известно ₽","Без цены"],rows.map(r=>[name(r.item),r.item.unit,fmt(r.used),fmt(r.written),fmt(r.cost),r.missing]));
  }catch(e){result.replaceChildren(node("p",e.message||"Не удалось выполнить запрос"));say("Расчёт не выполнен",true)}
 }
}
root.CREWSTOCK_ASSISTANT={open};
})(typeof window!=="undefined"?window:null);