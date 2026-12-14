/* CrewStock stores: explicit IMPA mapping and forecast. */
(function(root){
"use strict";
const CATS=["Химия","Хозтовары","Посуда","Инвентарь"],REASON="Выдача по каютам";
const fmtDay=d=>{const x=new Date(d);return Number.isFinite(x.getTime())?[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-"):""};
const num=v=>{if(v==null||String(v).trim()==="")return NaN;return Number(String(v).trim().replace(",","."))};
function eligible(i){return CATS.includes(i.category)}
function issueComment(place,note){const p=String(place||"").trim(),n=String(note||"").trim();if(!p||p.length>80||/[\r\n]/.test(p)||n.length>300)throw Error("Укажи каюту / помещение (до 80 символов) и короткий комментарий");return "Каюта / помещение: "+p+(n?"\n"+n:"")}
function prepareIssue(items,lines,place,note,uid,stamp,user){
 const comment=issueComment(place,note);if(!Array.isArray(lines)||!lines.length||lines.length>100)throw Error("Добавь 1–100 позиций");
 const seen=new Set(),ops=[];
 for(const line of lines){const i=items.find(i=>i.id===line.item_id),q=num(line.quantity);if(!i||!eligible(i)||seen.has(i.id)||!Number.isFinite(q)||q<=0||q>Number(i.qty)||!Number.isFinite(Number(i.qty)))throw Error("Проверь остаток, количество и повторы: "+(i?.name||"товар"));seen.add(i.id);
 ops.push({id:uid(),item_id:i.id,item_name:[i.brand,i.name].filter(Boolean).join(" "),type:"consumption",quantity:q,reason:REASON,comment,user_name:user,unit:i.unit,previous_qty:Number(i.qty),new_qty:Math.round((Number(i.qty)-q)*1e9)/1e9,target_qty:null,created_at:stamp,pending:true});
 }return ops;
}
function forecast(items,ops,contract,days,at=new Date()){
 days=Number(days);if(!Number.isInteger(days)||days<1||days>90)throw Error("Горизонт от 1 до 90 дней");
 const today=fmtDay(at),end=Date.parse(today),first=contract.start_date||ops.map(o=>fmtDay(o.created_at)).filter(Boolean).sort()[0]||today;
 const start=Math.max(Date.parse(first),end-30*86400000),sample=Math.max(0,Math.round((end-start)/86400000));
 const used=new Map(),bad=new Set(),byId=new Map(items.map(i=>[i.id,i]));
 for(const o of ops){const dt=Date.parse(fmtDay(o.created_at)),q=Number(o.quantity);if(o.type==="consumption"&&dt>=start&&dt<end&&Number.isFinite(q)&&q>0){if(byId.get(o.item_id)?.unit!==o.unit)bad.add(o.item_id);else used.set(o.item_id,(used.get(o.item_id)||0)+q)}}
 const rows=items.filter(eligible).map(i=>{const qty=Math.max(0,Number(i.qty)||0),min=Math.max(0,Number(i.min_qty)||0),rate=sample>=3&&!bad.has(i.id)&&["Химия","Хозтовары"].includes(i.category)?(used.get(i.id)||0)/sample:0;const raw=Math.max(0,Math.max(min,rate*days)-qty),need=/^(шт\.?|бут\.?|упак\.?|пачка|рулон|компл\.?|короб|мешок|канистра)$/i.test(i.unit)?Math.ceil(raw-1e-9):Math.max(0,Math.ceil(raw*1000-1e-9)/1000);return {item:i,qty,min,rate,need,cover:rate?qty/rate:null}});
 return {sample,days,unitMismatch:bad.size,rows:rows.filter(r=>r.need>0||r.rate>0).sort((a,b)=>b.need-a.need)};
}
function orderPlan(rows,links,catalog,draft){
 const grouped=new Map(),unlinked=[],existing=[],codes=new Set(draft.map(x=>String(x.code)));
 for(const r of rows.filter(r=>r.need>0)){
  const l=links.find(l=>l.item_id===r.item.id),c=l&&catalog.find(c=>String(c.code)===String(l.code)),factor=num(l?.stock_per_order);
  if(!l||!c||l.stock_unit!==r.item.unit||l.order_unit!==c.uom||!(factor>0&&factor<=1e6)){unlinked.push(r);continue}
  if(codes.has(String(c.code))){existing.push(r);continue}
  const quantity=Math.max(1,Math.ceil(r.need/factor-1e-9)),key=String(c.code);
  const old=grouped.get(key)||{...c,qty:0,comment:""};
  old.qty+=quantity;grouped.set(key,old);
 }
 return {add:[...grouped.values()],unlinked,existing};
}
function costGroups(items,ops,from,to){
 const byId=new Map(items.map(i=>[i.id,i])),groups=new Map([...CATS,"Неизвестно"].map(cat=>[cat,{cat,cost:0,missing:0,count:0}]));
 for(const o of ops){if(!["consumption","writeoff"].includes(o.type)||fmtDay(o.created_at)<from||fmtDay(o.created_at)>to)continue;const i=byId.get(o.item_id);if(i&&!eligible(i))continue;const g=groups.get(i?.category)||groups.get("Неизвестно");g.count++;if(o.cost_total_rub==null||o.cost_total_rub===""||!Number.isFinite(Number(o.cost_total_rub)))g.missing++;else g.cost+=Number(o.cost_total_rub)}
 return [...groups.values()];
}
const api={CATS,REASON,eligible,num,fmtDay,issueComment,prepareIssue,forecast,orderPlan,costGroups};
if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_STORES_CORE=api;
})(typeof window!=="undefined"?window:null);