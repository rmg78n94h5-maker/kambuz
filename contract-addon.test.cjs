const assert=require("node:assert/strict");
const {makeWorkspace,makeDataClient,budgetSummary,contractReport}=require("./contract-addon.js");
const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
const owner="10000000-0000-0000-0000-000000000001",other="20000000-0000-0000-0000-000000000002",a="30000000-0000-0000-0000-000000000003",b="40000000-0000-0000-0000-000000000004";
const factory=()=>makeWorkspace(storage,{SUPABASE_URL:"cloud",SUPABASE_ANON_KEY:"key"});
storage.setItem("kambuz_items",'[{"id":"old","qty":32}]');storage.setItem("kambuz_ops",'[{"id":"old-op"}]');storage.setItem("kambuz_pending_ops",'[{"id":"unsent"}]');
assert.equal(factory().accountReady(owner),false);const old=factory();
old.cache([{id:a,name:"A"},{id:b,name:"B"}]);old.select(a);const next=factory();
assert.equal(next.active.id,a);assert.equal(next.config.SUPABASE_URL,"cloud");assert.equal(next.storage.getItem("kambuz_items"),null);assert.equal(next.storage.getItem("kambuz_pending_ops"),null);
next.storage.setItem("kambuz_ops",'[{"id":"A-op"}]');next.storage.setItem("kambuz_items",'[{"id":"A-item","qty":5}]');next.storage.setItem("kambuz_pending_ops",'[{"id":"A-unsent"}]');
assert.equal(JSON.parse(old.storage.getItem("kambuz_items"))[0].qty,32);assert.equal(JSON.parse(old.storage.getItem("kambuz_ops"))[0].id,"old-op");assert.equal(JSON.parse(old.storage.getItem("kambuz_pending_ops"))[0].id,"unsent");
next.select(b);assert.equal(factory().storage.getItem("kambuz_items"),null);assert.equal(factory().storage.getItem("kambuz_pending_ops"),null);
assert.throws(()=>next.select("unknown"));assert.equal(next.accountReady(other),false);assert.equal(factory().active.id,"legacy");assert.equal(factory().list().length,1);
const calls=[];const q={eq:(...args)=>{calls.push(["eq",...args]);return q}};
const mock={from:table=>{calls.push(["from",table]);return {select:(...args)=>{calls.push(["select",...args]);return q},insert:(...args)=>{calls.push(["insert",...args]);return q},upsert:(...args)=>{calls.push(["upsert",...args]);return q},update:(...args)=>{calls.push(["update",...args]);return q},delete:()=>q}},rpc:(...args)=>{calls.push(["rpc",...args]);return q}};
assert.equal(makeDataClient(mock,"legacy"),mock);const scoped=makeDataClient(mock,a);
scoped.from("items").select("*");assert.deepEqual(calls.slice(-3),[["from","kambuz_contract_items"],["select","*"],["eq","contract_id",a]]);
scoped.from("items").upsert({id:"i",qty:0},{onConflict:"id"});assert.deepEqual(calls.at(-1),["upsert",{id:"i",qty:0,contract_id:a},{onConflict:"id"}]);
scoped.rpc("kambuz_apply_operation",{p_item_id:"i"});assert.deepEqual(calls.at(-1),["rpc","kambuz_contract_apply_operation",{p_item_id:"i",p_contract_id:a}]);
assert.throws(()=>scoped.from("items").insert({id:"i",contract_id:b}));assert.throws(()=>scoped.rpc("kambuz_merge_items",{p_contract_id:b}));assert.throws(()=>scoped.from("crew_members"));
console.log("Contract storage and cloud routing tests passed");

const budget=budgetSummary({crew_count:20,daily_budget_rub:1000,start_date:"2027-01-05"},[{item_id:"r",type:"consumption",created_at:"2027-01-05T12:00:00",cost_total_rub:350},{item_id:"r",type:"consumption",created_at:"2027-01-06T12:00:00",cost_total_rub:null},{item_id:"h",type:"consumption",created_at:"2027-01-06T12:00:00",cost_total_rub:500}], [{id:"r",category:"Продукты"},{id:"h",category:"Химия"}],new Date("2027-01-06T12:00:00"));
assert.equal(budget.days,2);assert.equal(budget.limit,40000);assert.equal(budget.known,350);assert.equal(budget.unpriced,1);assert.equal(budget.remaining,39650);console.log("Budget test passed");

const report=contractReport({start_date:"2027-01-01"},[{id:"r",name:"Рис",category:"Продукты",unit:"кг",qty:4,min_qty:0},{id:"x",name:"Мыло",category:"Химия",unit:"шт.",qty:0}],[{item_id:"r",type:"consumption",unit:"кг",quantity:10,cost_total_rub:100,created_at:"2027-01-02T12:00:00"},{item_id:"r",type:"writeoff",unit:"кг",quantity:1,cost_total_rub:null,created_at:"2027-01-02T12:00:00"}],14,new Date("2027-01-11T12:00:00"));
assert.equal(report.days,10);assert.equal(report.forecast.length,1);assert.equal(report.forecast[0].need,10);assert.equal(report.foodCost,100);assert.equal(report.foodUnpriced,1);assert.equal(report.rows.find(x=>x.id==="r").written,1);
const arc=factory();arc.cache([{id:a,name:"Archived",status:"archived"}]);assert.throws(()=>arc.select(a));console.log("Report, forecast and archive routing tests passed");

const mixed=contractReport({start_date:"2027-01-01"},[{id:"r",name:"Rice",category:"Продукты",unit:"кг",qty:4,min_qty:0}],[{item_id:"r",type:"consumption",unit:"л",quantity:10,cost_total_rub:200,created_at:"2027-01-02T12:00:00"}],14,new Date("2027-01-11T12:00:00"));assert.equal(mixed.unitMismatch,1);assert.equal(mixed.foodCost,200);assert.equal(mixed.rows[0].used,0);assert.equal(mixed.forecast.length,0);
