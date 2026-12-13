/* Kambuz 3.0: isolated local contract workspaces, preview only. */
(function(root){
  "use strict";
  const LEGACY="legacy", INDEX="kambuz_contract_index_v1", ACTIVE="kambuz_contract_active_v1";
  const GLOBAL=new Set(["kambuz_user","kambuz_stock_filters","kambuz_stock_sort","kambuz_impa_favorites_v1"]);
  const FIELDS=["name","category","unit","brand","subcategory","volume","package_unit","barcode","report_group","report_density"];
  function makeWorkspace(raw, originalConfig, uuid, now){
    const read=(k,f)=>{try{return JSON.parse(raw.getItem(k)||"null")??f}catch{return f}};
    const legacy={id:LEGACY,name:"Предыдущий контракт",start:"",imo:"",crew:null,currency:"RUB",budget:null};
    const list=()=>[legacy,...read(INDEX,[]).filter(x=>x&&x.id&&x.id!==LEGACY)];
    const candidate=raw.getItem(ACTIVE)||LEGACY;
    const active=list().find(x=>x.id===candidate)||legacy;
    const scopeKey=(key,id=active.id)=>id===LEGACY||GLOBAL.has(key)||!String(key).startsWith("kambuz_")?key:"kambuz_contract_"+id+"__"+key;
    const storage={
      getItem:key=>raw.getItem(scopeKey(key)),
      setItem:(key,value)=>raw.setItem(scopeKey(key),value),
      removeItem:key=>raw.removeItem(scopeKey(key))
    };
    const config=active.id===LEGACY?originalConfig:{...originalConfig,SUPABASE_URL:"",SUPABASE_ANON_KEY:"",PROJECT_NAME:active.name+" · локальный тест"};
    function select(id){
      if(!list().some(x=>x.id===id))throw new Error("Контракт не найден");
      raw.setItem(ACTIVE,id);
    }
    function create(input){
      const name=String(input.name||"").trim(),imo=String(input.imo||"").trim(),start=String(input.start||"");
      const crew=Number(input.crew),budget=input.budget===""||input.budget==null?null:Number(input.budget);
      if(!name||name.length>100)throw new Error("Укажи название судна");
      if(imo&&!/^\d{7}$/.test(imo))throw new Error("IMO должен содержать 7 цифр");
      if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start)))throw new Error("Укажи дату начала");
      if(!Number.isInteger(crew)||crew<1||crew>1000)throw new Error("Укажи численность экипажа");
      if(budget!==null&&(!Number.isFinite(budget)||budget<0))throw new Error("Проверь бюджет");
      const id=uuid(), entry={id,name,imo,start,crew,currency:"RUB",budget,created_at:now()};
      const base=input.copy===false?[]:read(scopeKey("kambuz_items"),[]);
      const items=base.map(old=>({...Object.fromEntries(FIELDS.filter(k=>old[k]!=null).map(k=>[k,old[k]])),id:uuid(),qty:0,min_qty:0,updated_at:now()}));
      const initial={"kambuz_items":items,"kambuz_ops":[],"kambuz_pending_ops":[]};
      const written=[];
      try{
        for(const [k,v] of Object.entries(initial)){const key=scopeKey(k,id);raw.setItem(key,JSON.stringify(v));written.push(key)}
        raw.setItem(INDEX,JSON.stringify([...list().filter(x=>x.id!==LEGACY),entry]));
      }catch(e){for(const k of written)raw.removeItem(k);throw e}
      return {...entry,itemCount:items.length};
    }
    return {active,list,create,select,storage,config,scopeKey,isPreview:active.id!==LEGACY};
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={makeWorkspace};
  if(!root||!root.document||!root.localStorage)return;
  const api=makeWorkspace(root.localStorage,root.KAMBUZ_CONFIG||{},()=>root.crypto.randomUUID(),()=>new Date().toISOString());
  root.KAMBUZ_CONTRACTS=api;
  function show(){
    const doc=root.document;
    if(doc.getElementById("contract-manager"))return;
    const wrap=doc.createElement("div");wrap.id="contract-manager";wrap.className="modal-backdrop";
    wrap.innerHTML='<div class="modal" role="dialog" aria-modal="true" aria-labelledby="contract-title"><div class="modal-head"><h3 id="contract-title">Суда и контракты</h3><button class="close" type="button" aria-label="Закрыть">✕</button></div><div class="modal-scroll"><p>Тестовая версия: новый контракт хранится только на этом устройстве. Облачные данные старого контракта не изменяются.</p><div id="contract-list"></div><hr><h3>Новый контракт</h3><form id="contract-form" class="form"><div class="field"><label>Название судна</label><input name="name" maxlength="100" required></div><div class="field"><label>IMO (необязательно)</label><input name="imo" inputmode="numeric" pattern="[0-9]{7}"></div><div class="field"><label>Дата начала</label><input name="start" type="date" required></div><div class="field"><label>Экипаж, человек</label><input name="crew" type="number" min="1" max="1000" required></div><div class="field"><label>Суточный бюджет на человека, ₽ (необязательно)</label><input name="budget" type="number" min="0" step="0.01"></div><label class="check-row"><input type="checkbox" name="copy" checked>Перенести названия и единицы измерения товаров</label><p>Остатки, цены, операции и очереди синхронизации не переносятся.</p><p id="contract-error" role="alert"></p><button class="primary full" type="submit">Создать контракт</button></form></div></div>';
    doc.body.appendChild(wrap);
    const close=()=>wrap.remove();
    wrap.querySelector(".close").onclick=close;wrap.onclick=e=>{if(e.target===wrap)close()};
    const list=wrap.querySelector("#contract-list");
    for(const c of api.list()){
      const card=doc.createElement("button");card.type="button";card.className="secondary full";card.style.marginBottom="8px";
      card.textContent=c.name+(c.start?" · "+c.start:"")+(c.id===api.active.id?" · Текущий":"");
      card.disabled=c.id===api.active.id;
      card.onclick=()=>{if(root.confirm("Переключить контракт? Незавершённая корзина может быть потеряна.")){api.select(c.id);root.location.reload()}};
      list.appendChild(card);
    }
    const form=wrap.querySelector("form");form.elements.start.value=new Date().toISOString().slice(0,10);
    form.onsubmit=e=>{
      e.preventDefault();const f=new FormData(form);
      try{const c=api.create({name:f.get("name"),imo:f.get("imo"),start:f.get("start"),crew:f.get("crew"),budget:f.get("budget"),copy:f.has("copy")});api.select(c.id);root.location.reload()}
      catch(err){wrap.querySelector("#contract-error").textContent=err.message||"Не удалось создать контракт"}
    };
  }
  api.open=show;
  root.document.addEventListener("click",e=>{if(e.target.closest?.("[data-contract-manager]"))show()});
})(typeof window!=="undefined"?window:null);
