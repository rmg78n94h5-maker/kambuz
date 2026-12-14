/* CrewStock 4.4: date-only expiry, observed lots and outstanding loans. */
(function(root){
"use strict";
const conditions={working:"Исправно",worn:"Изношено",repair:"Требует ремонта",out_of_service:"Не эксплуатируется"};
const loanConditions={good:"Исправное / хорошее",worn:"Изношенное",damaged:"Повреждённое"};
const day=d=>{const x=new Date(d);return Number.isFinite(x.getTime())?[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-"):""};
function dateValid(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s&&s>="1900-01-01"&&s<="2200-01-01"}
function number(v){const s=String(v??"").trim().replace(",",".");if(!/^\d+(?:\.\d{1,3})?$/.test(s))throw Error("Количество: положительное число, до 3 знаков после запятой");const n=Number(s);if(!(n>0&&n<=1e8))throw Error("Количество должно быть больше нуля");return n}
function cleanLots(lots,stock){
 if(!Array.isArray(lots)||lots.length>100)throw Error("До 100 партий на карточку");
 const seen=new Set();let sum=0;
 const rows=lots.map(x=>{const lot=String(x.lot??"").trim(),qty=number(x.qty),expiry=String(x.expiry??"").trim();
 if(!lot||lot.length>100||seen.has(lot.toLowerCase()))throw Error("Укажи уникальный номер каждой партии");
 if(expiry&&!dateValid(expiry))throw Error("Проверь дату годности партии "+lot);
 seen.add(lot.toLowerCase());sum+=Math.round(qty*1000);return {lot,qty,expiry:expiry||null}});
 if(!Number.isFinite(Number(stock))||sum>Math.round(Number(stock)*1000))throw Error("Количество партий превышает остаток склада");
 return {rows,tracked:sum/1000,unknown:Math.max(0,Number(stock)-sum/1000)};
}
function expiryStatus(expiry,today,threshold=14){
 if(!expiry||!dateValid(expiry)||!dateValid(today))return {status:"unknown",days:null};
 const days=Math.round((Date.parse(expiry)-Date.parse(today))/86400000);
 return {status:days<0?"expired":days<=threshold?"soon":"ok",days};
}
function registerStatus(reg,item,pending=false){
 if(!item||!reg||pending||item.unit!==reg.stock_unit||Number(item.qty)!==Number(reg.stock_qty)||Date.parse(item.updated_at)!==Date.parse(reg.stock_updated_at)||!Number.isFinite(Date.parse(item.updated_at)))return "stale";
 return "current";
}
function loanBalances(events){
 const returns=new Map();
 for(const e of events)if(e.kind==="return"&&e.parent_id&&Number(e.quantity)>0)returns.set(e.parent_id,(returns.get(e.parent_id)||0)+Math.round(Number(e.quantity)*1000));
 return events.filter(e=>e.kind==="issue").map(e=>({...e,returned:(returns.get(e.id)||0)/1000,outstanding:Math.max(0,(Math.round(Number(e.quantity)*1000)-(returns.get(e.id)||0))/1000)}));
}
const api={conditions,loanConditions,day,dateValid,number,cleanLots,expiryStatus,registerStatus,loanBalances};
if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_ASSETS_CORE=api;
})(typeof window!=="undefined"?window:null);