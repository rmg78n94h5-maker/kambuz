const assert=require("node:assert/strict"),c=require("./recovery-core.js");
const [I,O,Q]=c.KEYS;
const item={id:"a",qty:3},op={id:"b",item_id:"a",type:"consumption",quantity:1,unit:"кг",pending:true};
const map=new Map([[I,JSON.stringify([item])],[O,JSON.stringify([op])],[Q,JSON.stringify([op])]]);
let fail=null;const s={getItem:k=>map.get(k)??null,setItem(k,v){if(k===fail){fail=null;throw Error("quota")}map.set(k,String(v))},removeItem:k=>map.delete(k)};
assert.equal(c.inspect(s).blocked,false);
map.set(Q,"{truncated");const bad=c.inspect(s);assert.equal(bad.blocked,true);assert.equal(s.getItem(Q),"{truncated");
fail=O;assert.throws(()=>c.replaceSnapshot(s,bad.raw,[{id:"a",qty:7}],[]));assert.equal(s.getItem(I),bad.raw[I]);assert.equal(s.getItem(Q),bad.raw[Q]);
assert.equal(c.replaceSnapshot(s,bad.raw,[{id:"a",qty:7}],[]),true);assert.equal(c.inspect(s).blocked,false);assert.equal(s.getItem(Q),"[]");
map.set(O,JSON.stringify([op]));map.delete(Q);assert.equal(c.inspect(s).blocked,true);
map.set(Q,"[]");map.set(I,'{"id":"a"}');assert.equal(c.inspect(s).blocked,true);
// Historical signed balances must remain readable so the user can reconcile them.
assert.equal(c.parse(I,'[{"id":"a","qty":-1}]')[0].qty,-1);assert.throws(()=>c.parse(I,'[{"id":"a","qty":"invalid"}]'));assert.throws(()=>c.parse(Q,'[{"id":"b","quantity":1}]'));
const b={format:"crewstock-local-backup",owner:"test",workspaces:[{id:"a"}]};const signed={...b,checksum:c.checksum(b)};assert.equal(c.checksum(signed),signed.checksum);assert.notEqual(c.checksum({...signed,owner:"other"}),signed.checksum);
assert.equal(c.review([op],[op])[0].status,"ID и основные поля совпадают");assert.equal(c.review([op],[{...op,quantity:2}])[0].status,"Конфликт данных по ID");assert.equal(c.review([op],[],[{operation_id:"b"}])[0].status,"Операция ранее удалена");assert.equal(c.review([op],[])[0].status,"Нет в доступном журнале");
const large=Array.from({length:30000},(_,i)=>({...op,id:String(i)}));assert.equal(c.review(large.slice(0,3000),large).length,3000);
console.log("Recovery: corruption, missing queue, quota rollback, checksum, reconciliation and 30k records passed");
