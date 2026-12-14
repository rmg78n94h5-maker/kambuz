(() => {
  if(window.CREWSTOCK_RECOVERY?.blocked)return;
  'use strict';
  const ITEMS='kambuz_items', QUEUE='kambuz_pending_ops', MARK='kambuz_merge_tombstone_reload';
  const cfg=window.KAMBUZ_CONTRACTS.config||{};
  let client=null, running=false;
  function read(k,f=[]){try{return JSON.parse(window.KAMBUZ_CONTRACTS.storage.getItem(k)||'null')??f}catch{return f}}
  function write(k,v){window.KAMBUZ_CONTRACTS.storage.setItem(k,JSON.stringify(v))}
  async function loadSupabase(){return window.CREWSTOCK_OFFLINE.library()}
  async function clean(){
    if(running||document.visibilityState==="hidden"||!navigator.onLine||!cfg.SUPABASE_URL||!cfg.SUPABASE_ANON_KEY)return;running=true;
    try{
      const lib=await loadSupabase(); client=client||window.KAMBUZ_CONTRACTS.wrapClient(lib.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,window.CREWSTOCK_OFFLINE.options()));
      const {data:{session}}=await client.auth.getSession(); if(!session)return;
      const {data,error}=await client.from('item_merges').select('source_item_id'); if(error||!data?.length)return;
      const dead=new Set(data.map(x=>String(x.source_item_id)));
      const items=read(ITEMS,[]); const filtered=items.filter(x=>!dead.has(String(x.id)));
      const q=read(QUEUE,[]); const q2=q.filter(x=>!dead.has(String(x.item_id)) && !(x.kind==='item_upsert'&&dead.has(String(x.item?.id||x.item_id))));
      const changed=filtered.length!==items.length || q2.length!==q.length;
      if(q2.length!==q.length){console.warn("Есть неотправленные операции объединённых товаров; очередь сохранена");return}
      // Do not reload or overwrite the live stock in the middle of an edit.
      if(changed)console.warn("Объединённые карточки требуют сверки при следующей синхронизации");
    }catch(e){console.warn('merge tombstone cleanup',e)}finally{running=false}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(clean,700),{once:true});else setTimeout(clean,700);
  setInterval(clean,120000);
  window.addEventListener('online',clean);
})();