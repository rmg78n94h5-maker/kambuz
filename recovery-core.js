/* CrewStock recovery: fail closed on damaged local stock data. */
(function(root){
"use strict";
const KEYS=["kambuz_items","kambuz_ops","kambuz_pending_ops"];
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const number=x=>(typeof x==="number"||typeof x==="string"&&x.trim()!=="")&&Number.isFinite(Number(x));
function parse(key,raw){
 if(raw===null)return null;
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.some(x=>!object(x)||typeof x.id!=="string"||!x.id))throw Error("Некорректный список");
 if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error("Повтор ID");
 if(key===KEYS[0]&&rows.some(x=>!number(x.qty)||Number(x.qty)<0))throw Error("Некорректный остаток");
 if(key===KEYS[2]&&rows.some(x=>!["operation","item_upsert","operation_delete"].includes(x.kind||"operation")||!x.item_id&&x.kind!=="operation_delete"||((x.kind||"operation")==="operation"&&(!number(x.quantity)||Number(x.quantity)<0||!["receipt","consumption","writeoff","adjustment"].includes(x.type)))||(x.kind==="item_upsert"&&!object(x.item))||(x.kind==="operation_delete"&&!x.operation_id)))throw Error("Некорректная задача");
 return rows;
}
function inspect(store){
 const raw={},data={},issues=[];
 for(const k of KEYS){raw[k]=store.getItem(k);try{data[k]=parse(k,raw[k])}catch(e){issues.push({key:k,message:e.message});data[k]=null}}
 if(raw[KEYS[0]]===null&&(data[KEYS[1]]?.length||data[KEYS[2]]?.length))issues.push({key:KEYS[0],message:"Нет снимка склада"});
 if(data[KEYS[1]]?.some(o=>o.pending)&&!data[KEYS[2]]?.length)issues.push({key:KEYS[2],message:"Очередь пуста или отсутствует, но есть неподтверждённые операции"});
 return {raw,data,issues,blocked:issues.length>0};
}
function checksum(b){const {checksum,...body}=b;const s=JSON.stringify(body);let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return "fnv1a32:"+ (h>>>0).toString(16).padStart(8,"0")}
function review(queue,ops,deleted=[]){
 const byId=new Map(ops.map(o=>[o.id,o])),tomb=new Set(deleted.map(o=>o.operation_id||o.id));
 return queue.map(q=>{const kind=q.kind||"operation",known=byId.get(q.id);let status="Требуется ручная сверка";if(kind==="operation"&&known){status=known.item_id===q.item_id&&known.type===q.type&&known.unit===q.unit&&Number(known.quantity)===Number(q.quantity)?"ID и основные поля совпадают":"Конфликт данных по ID"}else if(kind==="operation"&&tomb.has(q.id))status="Операция ранее удалена";else if(kind==="operation")status="Нет в доступном журнале";else if(kind==="operation_delete"&&tomb.has(q.operation_id))status="Удаление учтено";return {task:q,status}});
}
function writeBatch(store,values,before=Object.fromEntries(Object.keys(values).map(k=>[k,store.getItem(k)]))){
 for(const k of Object.keys(values)){if(KEYS.includes(k))parse(k,values[k]);if(store.getItem(k)!==before[k])throw Error("Хранилище изменилось. Повтори проверку.")}
 const done=[];
 try{for(const k of Object.keys(values)){store.setItem(k,values[k]);done.push(k)}}catch(e){
  let rollback=true;for(const k of done.reverse())try{if(before[k]===null)store.removeItem(k);else store.setItem(k,before[k])}catch{rollback=false}
  throw Error(rollback?"Восстановление не выполнено: исходные данные сохранены.":"Ошибка хранилища и отката. Используй аварийный файл, не продолжай работу.");
 }
 return true;
}
function replaceSnapshot(store,before,items,ops){return writeBatch(store,{[KEYS[0]]:JSON.stringify(items),[KEYS[1]]:JSON.stringify(ops),[KEYS[2]]:"[]"},before)}
const api={KEYS,parse,inspect,checksum,review,replaceSnapshot,writeBatch};
if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_RECOVERY_CORE=api;
})(typeof window!=="undefined"?window:null);