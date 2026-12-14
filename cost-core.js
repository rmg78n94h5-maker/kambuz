(function costCore(root){
"use strict";
const num=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0;
const date=v=>v==null?NaN:Date.parse(v);
function decimal(v){const m=String(v).match(/^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);if(!m)throw Error("Invalid decimal");const f=m[2]||"",s=f.length-Number(m[3]||0);if(Math.abs(s)>100)throw Error("Invalid scale");let n=BigInt(m[1]+f);return s<0?{n:n*10n**BigInt(-s),s:0}:{n,s};}
function total(q,p){const a=decimal(q),b=decimal(p),s=a.s+b.s,n=a.n*b.n;if(s<=2)return Number(n*10n**BigInt(2-s))/100;const d=10n**BigInt(s-2);return Number((n+d/2n)/d)/100;}
function history(rows){const map=new Map();for(const r of rows){if(!r.item_id||!Number.isFinite(date(r.effective_at)))continue;const a=map.get(r.item_id)||[];a.push({p:r.accounting_unit_price_rub,t:r.effective_at,l:r.source_line,s:r.source_ref});map.set(r.item_id,a)}for(const a of map.values())a.sort((x,y)=>date(y.t)-date(x.t)||(y.l==null?Infinity:Number(y.l))-(x.l==null?Infinity:Number(x.l)));return map}
function quote(item,q,stamp){const empty={unit_price_rub:null,cost_total_rub:null,price_source:null,cost_provisional:true};if(!item||!num(q)||!Number.isFinite(date(stamp)))return empty;
const t=date(stamp),h=Array.isArray(item._cost_history)&&item._cost_unit===item.unit?item._cost_history.find(x=>date(x.t)<=t):null;
let p=h?.p,s=h?.s;if(!num(p)&&num(item.price_rub)&&date(item.price_updated_at)<=t){p=item.price_rub;s="item_price"}
if(!num(p))return empty;
try{const amount=total(q,p);return Number.isFinite(amount)?{unit_price_rub:Number(p),cost_total_rub:amount,price_source:s??null,cost_provisional:true}:empty}catch{return empty}
}
function attach(op,item){return ["consumption","writeoff"].includes(op.type)?{...op,...quote(item,op.quantity,op.created_at)}:op}
function label(q){return q.cost_total_rub==null?"Цена неизвестна · сумма не включена":Number(q.cost_total_rub).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})+" ₽ · по локальной цене"}
root.CREWSTOCK_COST={history,quote,attach,label,total};
})(typeof window!=="undefined"?window:globalThis);
