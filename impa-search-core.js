/* Indexed, offline catalogue search with bounded pages. */
(function(root){
"use strict";
function norm(value){
 return String(value??"").toLowerCase().replace(/ё/g,"е")
  .replace(/(\d)\s*[,]\s*(?=\d)/g,"$1.")
  .replace(/(\d)\s*[x×х]\s*(?=\d)/g,"$1x")
  .replace(/[^a-zа-я0-9.]+/gi," ").trim();
}
function create(items){
 const byCode=new Map(items.map(i=>[String(i.code),i])),cache=new WeakMap();
 function blob(i){if(!cache.has(i))cache.set(i,norm([i.code,i.name,i.ru,i.audit_display_ru,i.category,i.section,...(i.audit_params_525||[]),...(i.aliases||[])].join(" ")));return cache.get(i)}
 function search(query,category="Все",favorites=new Set()){
  const q=norm(query);
  if(q){if(/^\d{6}$/.test(q)&&byCode.has(q))return [byCode.get(q)];const words=q.split(/\s+/);return items.filter(i=>{const s=blob(i);return words.every(w=>s.includes(w))})}
  return items.filter(i=>category==="Все"||(category==="Избранное"?favorites.has(i.code):category==="Нужна сверка"?!!i.audit_order_review:category==="Без полного перевода"?i.audit_ru_kind!=="descriptive":i.category===category));
 }
 return {get:code=>byCode.get(String(code)),search};
}
function page(items,requested,size=80){
 const count=Math.max(1,Math.ceil(items.length/size)),index=Math.min(Math.max(0,Number.isInteger(requested)?requested:0),count-1),start=index*size;
 return {index,count,start,end:Math.min(start+size,items.length),items:items.slice(start,start+size)};
}
const api={norm,create,page};if(typeof module!=="undefined"&&module.exports)module.exports=api;if(root)root.CREWSTOCK_IMPA_SEARCH=api;
})(typeof window!=="undefined"?window:null);
