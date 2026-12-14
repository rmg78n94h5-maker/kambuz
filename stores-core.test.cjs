const assert=require("node:assert/strict");
const c=require("./stores-core.js");
const items=[{id:"s",name:"Soap",category:"Химия",unit:"л",qty:4,min_qty:3},{id:"b",name:"Paper",category:"Хозтовары",unit:"рулон",qty:1,min_qty:10},{id:"t",name:"Towel",category:"Инвентарь",unit:"шт.",qty:0,min_qty:2},{id:"f",name:"Rice",category:"Продукты",unit:"кг",qty:30,min_qty:50}];
const ops=[{item_id:"s",unit:"л",type:"consumption",quantity:10,created_at:"2027-01-02T12:00:00",cost_total_rub:100},{item_id:"s",unit:"л",type:"writeoff",quantity:90,created_at:"2027-01-04T12:00:00",cost_total_rub:null},{item_id:"s",unit:"л",type:"consumption",quantity:100,created_at:"2027-01-11T12:00:00"},{item_id:"t",unit:"шт.",type:"consumption",quantity:100,created_at:"2027-01-03T12:00:00"},{item_id:"f",unit:"кг",type:"consumption",quantity:30,created_at:"2027-01-04T12:00:00",cost_total_rub:500}];
const f=c.forecast(items,ops,{start_date:"2027-01-01"},14,new Date("2027-01-11T12:00:00"));
assert.equal(f.sample,10);assert.equal(f.rows.find(x=>x.item.id==="s").rate,1);assert.equal(f.rows.find(x=>x.item.id==="s").need,10);assert.equal(f.rows.find(x=>x.item.id==="t").need,2);assert.equal(f.rows.some(x=>x.item.id==="f"),false);
const cat=[{code:"550291",uom:"BTL",name:"Soap"},{code:"174231",uom:"PACK",name:"Paper"}],links=[{item_id:"s",code:"550291",stock_unit:"л",order_unit:"BTL",stock_per_order:5},{item_id:"b",code:"174231",stock_unit:"рулон",order_unit:"PACK",stock_per_order:12}];
const p=c.orderPlan(f.rows,links,cat,[]);assert.equal(p.add.find(x=>x.code==="550291").qty,2);assert.equal(p.add.find(x=>x.code==="174231").qty,1);assert.equal(p.unlinked.length,1);
const dup=c.orderPlan(f.rows,links,cat,p.add);assert.equal(dup.add.length,0);assert.equal(dup.existing.length,2);
assert.equal(c.orderPlan(f.rows,[{...links[0],stock_unit:"кг"}],cat,[]).add.length,0);
const short=c.forecast(items,ops,{start_date:"2027-01-10"},30,new Date("2027-01-11T12:00:00"));assert.equal(short.sample,1);assert.equal(short.rows.some(x=>x.item.id==="s"),false);
let n=0;const issue=c.prepareIssue(items,[{item_id:"s",quantity:"2,5"},{item_id:"b",quantity:1}],"101","Уборка",()=>String(++n),"2027-01-11T12:00:00","Test");
assert.equal(issue[0].new_qty,1.5);assert.equal(issue[1].new_qty,0);assert.equal(issue[0].type,"consumption");assert.equal(issue[0].reason,c.REASON);assert.equal(items[0].qty,4);
assert.throws(()=>c.prepareIssue(items,[{item_id:"s",quantity:5}],"101","",()=>"id","now","Test"));assert.throws(()=>c.prepareIssue(items,[{item_id:"f",quantity:1}],"101","",()=>"id","now","Test"));assert.throws(()=>c.prepareIssue(items,[{item_id:"s",quantity:1},{item_id:"s",quantity:1}],"101","",()=>"id","now","Test"));
const g=c.costGroups(items,ops,"2027-01-01","2027-01-10");assert.equal(g.find(x=>x.cat==="Химия").cost,100);assert.equal(g.find(x=>x.cat==="Химия").missing,1);
console.log("Stores forecasting, packaging, no duplicate drafts, issue and expense tests passed");

const mismatch=c.forecast(items,[...ops,{item_id:"s",unit:"кг",type:"consumption",quantity:20,created_at:"2027-01-03T12:00:00"}],{start_date:"2027-01-01"},14,new Date("2027-01-11T12:00:00"));assert.equal(mismatch.unitMismatch,1);assert.equal(mismatch.rows.some(x=>x.item.id==="s"),false);
