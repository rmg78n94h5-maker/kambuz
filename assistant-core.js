/* CrewStock Assistant: deterministic local analytics, not a language model. */
(function(root){
"use strict";
const cats=["Продукты","Химия","Хозтовары","Посуда","Инвентарь"];
const norm=s=>String(s??"").toLowerCase().replace(/ё/g,"е").trim();
const day=d=>{const x=new Date(d);return Number.isFinite(x.getTime())?[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-"):""};
const dateAdd=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const fmt=n=>n==null?"—":Number(n).toLocaleString("ru-RU",{maximumFractionDigits:3});
const finite=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v));
const money=v=>Number(v).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";
const round=(n,u)=>/^(шт\.?|бут\.?|упак\.?|пачка|рулон|компл\.?|короб|мешок|канистра)$/i.test(u||"")?Math.max(0,Math.ceil(n-1e-9)):Math.max(0,Math.ceil(n*1000-1e-9)/1000);
function parse(q,defaults={}){
 const s=norm(q);if(!s||s.length>500)throw Error("Введи запрос до 500 символов");
 const intents=[];
 if(/сменщик|передач[аиу] дел/.test(s))intents.push("handover");
 else{
 if(/перерасход|аномал|сравни.*расход|расход.*вырос|расход.*увелич/.test(s))intents.push("trend");
 else if(/бюджет|стоимост|расход[ыа]? в рубл|сколько потрат|затрат|финанс/.test(s))intents.push("budget");
 if(/заказ|заявк|закуп|снабжени[ея]|пополн/.test(s))intents.push("order");
 else if(/хватит|прогноз|на сколько дней|запас на/.test(s))intents.push("forecast");
 if(/остатк|заканчива|дефицит|не хватает|минимум|наличи/.test(s)&&!intents.includes("order")&&!intents.includes("forecast"))intents.push("stock");
 if(/отчет|сводк|расход|списан/.test(s)&&!intents.length)intents.push("report");
 if(/уборк|задач|температур|неисправност|срок.*годност|что.*сделать/.test(s)&&!intents.length)intents.push("attention");
 }
 if(intents.length!==1)return {intent:"help",message:intents.length?"В запросе несколько задач. Выбери одну из быстрых команд.":"Не распознал запрос. Используй быстрые команды или одну из указанных формулировок."};
 const scope=[];if(/провизи|продукт|питан|ед[ыу]|продовольств/.test(s))scope.push("Продукты");if(/хими|моющ/.test(s))scope.push("Химия");if(/расходник|хозтовар/.test(s))scope.push("Хозтовары");if(/посуд/.test(s))scope.push("Посуда");if(/инвентар|бель[ея]/.test(s))scope.push("Инвентарь");if(/хозснабж|хоз(?:яйственн\w* )?снабжен|хозяйственн/.test(s))scope.push(...cats.slice(1));
 const selected=scope.length?[...new Set(scope)]:defaults.scope||cats;
 const matches=[...s.matchAll(/(\d+)\s*(дней|дн\.?|дня|день|недел[ьиь]?)/g)];
 if(matches.length>1)throw Error("Укажи один период");
 let days=matches.length?Number(matches[0][1])*(matches[0][2].startsWith("недел")?7:1):(/на месяц/.test(s)?30:/на неделю/.test(s)?7:Number(defaults.days||30));
 if(!Number.isInteger(days)||days<1||days>90)throw Error("Период: от 1 до 90 дней");
 let period=/сегодня/.test(s)?"today":/вчера/.test(s)?"yesterday":matches.length?"days":/за месяц|этот месяц|текущ.*месяц/.test(s)?"month":defaults.period||"month";
 // Explicit unsupported temporal references must not silently change the time range.
 if(/до следующ|до порта|следующ.*порт|до конца рейса|к [0-9]|с [0-9]|прошл.*месяц|прошл.*недел|за весь контракт/.test(s))throw Error("Укажи число дней или выбери период в настройках. Дата порта / рейса автоматически неизвестна.");
 return {intent:intents[0],scope:selected,days,period,lowOnly:/заканчива|дефицит|не хватает|минимум/.test(s)};
}
function analyze(snapshot,contract,request,at=new Date()){
 const today=day(at),{scope,days,intent}=request,items=snapshot.items.filter(i=>scope.includes(i.category)),byId=new Map(items.map(i=>[i.id,i]));
 const allOps=snapshot.ops||[],itemIds=new Set(snapshot.items.map(i=>i.id)),earliest=allOps.map(o=>day(o.created_at)).filter(Boolean).sort()[0];
 const start=contract.start_date||earliest||today,history=Math.max(0,Math.round((Date.parse(today)-Date.parse(start))/86400000)),sample=Math.min(30,history);
 const recentFrom=dateAdd(today,-sample),from=request.period==="today"?today:request.period==="yesterday"?dateAdd(today,-1):request.period==="days"?dateAdd(today,1-days):today.slice(0,7)+"-01",to=request.period==="yesterday"?dateAdd(today,-1):today;
 const rangeStart=from<start?start:from,rows=[],counts={unknown:0,unitMismatch:0,invalid:0};
 const groups=new Map(items.map(i=>[i.id,{item:i,recent:0,last7:0,prior7:0,used:0,written:0,cost:0,missing:0,bad:0}]));
 for(const o of allOps){
  if(!["consumption","writeoff"].includes(o.type))continue;const dt=day(o.created_at);if(!dt||dt<start||dt>today)continue;
  const g=groups.get(o.item_id);if(!g){if(!itemIds.has(o.item_id)&&dt>=rangeStart&&dt<=to)counts.unknown++;continue}
  const quantity=Number(o.quantity),same=o.unit===g.item.unit&&finite(o.quantity)&&quantity>=0;
  if(dt>=rangeStart&&dt<=to){if(same)g[o.type==="consumption"?"used":"written"]+=quantity;else counts.unitMismatch++;
   if(finite(o.cost_total_rub)&&Number(o.cost_total_rub)>=0)g.cost+=Number(o.cost_total_rub);else g.missing++;
  }
  if(o.type!=="consumption"||dt>=today)continue;
  if(dt>=recentFrom&&!same){g.bad++;continue}
  if(!same)continue;
  if(dt>=recentFrom)g.recent+=quantity;
  if(dt>=dateAdd(today,-7))g.last7+=quantity;else if(dt>=dateAdd(today,-14))g.prior7+=quantity;
 }
 for(const g of groups.values()){
  const i=g.item;if(!finite(i.qty)||Number(i.qty)<0){counts.invalid++;if(!["report","budget"].includes(intent))continue}
  const qty=finite(i.qty)&&Number(i.qty)>=0?Number(i.qty):0,min=finite(i.min_qty)?Math.max(0,Number(i.min_qty)):0;
  const durable=["Посуда","Инвентарь"].includes(i.category),rate=sample>=3&&!durable&&!g.bad?g.recent/sample:null;
  const need=round(Math.max(0,Math.max(min,(rate||0)*days)-qty),i.unit);
  const trend=history>=14&&!g.bad&&!durable&&g.last7>0&&(g.prior7===0||g.last7>=g.prior7*1.5);
  rows.push({...g,qty,min,rate,need,cover:rate>0?qty/rate:null,trend,estimate:finite(i.price_rub)&&Number(i.price_rub)>=0?need*Number(i.price_rub):null});
 }
 const cost=[...groups.values()].reduce((s,g)=>s+g.cost,0),missing=[...groups.values()].reduce((s,g)=>s+g.missing,0);
 const crew=Number(contract.crew_count),daily=contract.daily_budget_rub,elapsed=rangeStart<=to?Math.round((Date.parse(to)-Date.parse(rangeStart))/86400000)+1:0;
 const limit=scope.length===1&&scope[0]==="Продукты"&&crew>0&&finite(daily)&&Number(daily)>=0?crew*Number(daily)*elapsed:null;
 const result={intent,scope,days,today,from:rangeStart,to,sample,history,rows,counts,cost,missing,limit,pending:snapshot.pending||0,lastSync:snapshot.lastSync||null};
 return result;
}
const api={cats,norm,day,fmt,money,parse,analyze};
if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_ASSISTANT_CORE=api;
})(typeof window!=="undefined"?window:null);