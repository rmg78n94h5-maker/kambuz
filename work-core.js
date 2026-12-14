/* CrewStock 4.5: work logs and recurring schedules. */
(function(root){
"use strict";
const categories={daily:"Ежедневная уборка",general:"Генеральная уборка",sanitation:"Санитарная обработка",linen:"Смена белья",other:"Прочие задачи"};
const day=d=>{const x=new Date(d);return Number.isFinite(x.getTime())?[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-"):""};
const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||"")&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s&&s>="1900-01-01"&&s<="2200-01-01";
const addDays=(s,n)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10);
const clean=s=>String(s??"").trim();
const num=s=>{const x=clean(s).replace(",",".");return /^[+-]?\d+(?:\.\d+)?$/.test(x)?Number(x):NaN};
function validate(kind,p,date){
 if(!validDate(date))throw Error("Укажи корректную судовую дату");
 if(kind==="task"){const title=clean(p.title),place=clean(p.place),n=num(p.interval_days);if(!title||title.length>200||!place||place.length>120||!Object.hasOwn(categories,p.category)||!Number.isInteger(n)||n<1||n>365)throw Error("Укажи название, помещение, категорию и интервал от 1 до 365 дней");return {title,place,category:p.category,interval_days:n}}
 if(kind==="temperature"){const place=clean(p.place),value=num(p.value),min=num(p.min),max=num(p.max),action=clean(p.action),measured_time=clean(p.measured_time);if(!place||place.length>120||![value,min,max].every(x=>Number.isFinite(x)&&x>=-100&&x<=100)||min>max||action.length>2000||!/^([01]\d|2[0-3]):[0-5]\d$/.test(measured_time))throw Error("Проверь помещение, замер и пределы");if((value<min||value>max)&&!action)throw Error("При отклонении укажи принятое действие");return {place,value,min,max,action,measured_time}}
 const note=clean(p.note);if(!["done","retire","note"].includes(kind)||note.length>2000||kind!=="done"&&!note)throw Error("Укажи примечание / причину (до 2000 символов)");return {note};
}
function schedule(events,today){
 if(!validDate(today))throw Error("Неверная дата");
 const done=new Map(),retired=new Set();
 for(const e of events){if(e.kind==="done"&&e.work_date<=today){const a=done.get(e.task_id)||[];a.push(e);done.set(e.task_id,a)}if(e.kind==="retire"&&e.work_date<=today)retired.add(e.task_id)}
 return events.filter(e=>e.kind==="task"&&!retired.has(e.id)).map(e=>{
  const completions=(done.get(e.id)||[]).filter(d=>d.work_date>=e.work_date).sort((a,b)=>b.work_date.localeCompare(a.work_date));
  const last=completions[0]?.work_date||null,due=last?addDays(last,e.payload.interval_days):e.work_date;
  return {task:e,last,due,status:due<today?"overdue":due===today?"due":last===today?"done":"upcoming"};
 }).sort((a,b)=>a.due.localeCompare(b.due)||a.task.payload.title.localeCompare(b.task.payload.title));
}
function same(a,b){
 const stable=v=>JSON.stringify(Object.fromEntries(Object.keys(v||{}).sort().map(k=>[k,v[k]])));
 return a.id===b.id&&a.contract_id===b.contract_id&&a.kind===b.kind&&(a.task_id||null)===(b.task_id||null)&&a.work_date===b.work_date&&Date.parse(a.recorded_at)===Date.parse(b.recorded_at)&&stable(a.payload)===stable(b.payload);
}
function merge(remote,local,pending){
 const byId=new Map(remote.map(e=>[e.id,e])),keep=[],conflicts=[];
 for(const id of pending){const e=local.find(e=>e.id===id);if(!e){conflicts.push(id);keep.push(id);continue}
  const found=byId.get(id);if(found){if(!same(found,e)){conflicts.push(id);keep.push(id);byId.set(id,e)}}else{keep.push(id);byId.set(id,e)}}
 return {events:[...byId.values()].sort((a,b)=>String(a.recorded_at).localeCompare(String(b.recorded_at))||a.id.localeCompare(b.id)),pending:keep,conflicts};
}
function summary(events,today){const tasks=schedule(events,today);return {due:tasks.filter(t=>t.status==="due").length,overdue:tasks.filter(t=>t.status==="overdue").length,done:tasks.filter(t=>t.status==="done").length,deviations:events.filter(e=>e.kind==="temperature"&&e.work_date===today&&(e.payload.value<e.payload.min||e.payload.value>e.payload.max)).length}}
const api={categories,day,validDate,addDays,validate,schedule,same,merge,summary};
if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_WORK_CORE=api;
})(typeof window!=="undefined"?window:null);