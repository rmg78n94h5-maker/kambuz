/* CrewStock reliability: preserve new tasks during asynchronous sync. */
(function(root){
"use strict";
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
function fingerprint(t){const {status,error,...data}=t;return JSON.stringify(stable(data))}
function updateTask(queue,task,action,message){
 const i=queue.findIndex(x=>x.id===task.id);
 if(i<0||fingerprint(queue[i])!==fingerprint(task))return {queue,matched:false};
 const next=queue.slice();
 if(action==="remove")next.splice(i,1);
 else next[i]={...next[i],status:action,error:message??null};
 return {queue:next,matched:true};
}
function overlayQueue(queue,cloudOps){const ids=new Set(cloudOps.map(o=>o.id));return queue.filter(t=>t.kind!=="operation"||!ids.has(t.id))}
const api={fingerprint,updateTask,overlayQueue};if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_RELIABILITY=api;
})(typeof window!=="undefined"?window:null);