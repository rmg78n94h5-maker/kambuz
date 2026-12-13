/* Kambuz 3.0: account-bound, isolated contract workspaces. */
(function(root){
  "use strict";
  const LEGACY="legacy",OWNER="kambuz_contract_owner_v2";
  const GLOBAL=new Set(["kambuz_user","kambuz_stock_filters","kambuz_stock_sort","kambuz_impa_favorites_v1"]);
  const TABLES={items:"kambuz_contract_items",operations:"kambuz_contract_operations",item_prices:"kambuz_contract_item_prices",item_merges:"kambuz_contract_item_merges",operation_deletions:"kambuz_contract_operation_deletions"};
  const RPCS={kambuz_apply_operation:"kambuz_contract_apply_operation",kambuz_delete_consumption_operation:"kambuz_contract_delete_operation",kambuz_merge_items:"kambuz_contract_merge_items"};
  const uuidOk=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id||""));
  function makeDataClient(client,id){
    if(id===LEGACY)return client;
    if(!uuidOk(id))throw Error("Некорректный контракт");
    function scopedRow(row){
      if(!row||typeof row!=="object")throw Error("Некорректные данные");
      if(row.contract_id!=null&&row.contract_id!==id)throw Error("Чужой контракт");
      return {...row,contract_id:id};
    }
    const scopedRows=rows=>Array.isArray(rows)?rows.map(scopedRow):scopedRow(rows);
    return {
      auth:client.auth,
      from(table){
        if(!Object.hasOwn(TABLES,table))throw Error("Неизвестная таблица контракта");
        const t=client.from(TABLES[table]);
        return {
          select:(...args)=>t.select(...args).eq("contract_id",id),
          insert:(rows,opts)=>t.insert(scopedRows(rows),opts),
          upsert:(rows,opts)=>t.upsert(scopedRows(rows),opts),
          update:(row,opts)=>{if(row?.contract_id!=null&&row.contract_id!==id)throw Error("Чужой контракт");return t.update(row,opts).eq("contract_id",id)},
          delete:opts=>t.delete(opts).eq("contract_id",id)
        };
      },
      rpc(name,args={}){
        if(!Object.hasOwn(RPCS,name))throw Error("Неизвестная операция контракта");
        if(args.p_contract_id!=null&&args.p_contract_id!==id)throw Error("Чужой контракт");
        return client.rpc(RPCS[name],{...args,p_contract_id:id});
      }
    };
  }
  function budgetSummary(contract,ops,items,day=new Date()){
    const n=Number(contract.crew_count),daily=contract.daily_budget_rub==null?null:Number(contract.daily_budget_rub);
    const dateKey=d=>{const x=new Date(d);return Number.isFinite(x.getTime())?[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-"):""};
    const today=dateKey(day),start=[today.slice(0,7)+"-01",contract.start_date||""].sort().at(-1);
    const days=start<=today?Math.round((Date.parse(today)-Date.parse(start))/86400000)+1:0;
    const byId=new Map(items.map(i=>[i.id,i]));
    const relevant=ops.filter(o=>["consumption","writeoff"].includes(o.type)&&dateKey(o.created_at)>=start&&dateKey(o.created_at)<=today);
    let known=0,unpriced=0,unknown=0;
    for(const o of relevant){
      const item=byId.get(o.item_id);
      if(!item){unknown++;continue}
      if(item.category!=="Продукты")continue;
      if(o.cost_total_rub==null||o.cost_total_rub===""||!Number.isFinite(Number(o.cost_total_rub))){unpriced++;continue}
      known+=Number(o.cost_total_rub);
    }
    const limit=Number.isFinite(n)&&n>0&&daily!=null&&Number.isFinite(daily)&&daily>=0?Math.round(n*daily*days*100)/100:null;
    return {start,today,days,known:Math.round(known*100)/100,unpriced,unknown,limit,remaining:limit==null?null:Math.round((limit-known)*100)/100};
  }
  function makeWorkspace(raw,originalConfig){
    const read=(k,f)=>{try{return JSON.parse(raw.getItem(k)||"null")??f}catch{return f}};
    const owner=raw.getItem(OWNER)||"";
    const indexKey="kambuz_contract_index_v2:"+owner,activeKey="kambuz_contract_active_v2:"+owner;
    const legacy={id:LEGACY,name:"Предыдущий контракт",start_date:"",imo:"",crew_count:null,currency:"RUB",daily_budget_rub:null,status:"legacy"};
    const cleanRows=rows=>Array.isArray(rows)?rows.filter(x=>x&&uuidOk(x.id)&&typeof x.name==="string"): [];
    const list=()=>[legacy,...cleanRows(read(indexKey,[]))];
    const candidate=owner?raw.getItem(activeKey)||LEGACY:LEGACY;
    const active=list().find(x=>x.id===candidate)||legacy;
    const scopeKey=(key,id=active.id)=>id===LEGACY||GLOBAL.has(key)||!String(key).startsWith("kambuz_")?key:"kambuz_contract_"+owner+"_"+id+"__"+key;
    const storage={getItem:key=>raw.getItem(scopeKey(key)),setItem:(key,value)=>raw.setItem(scopeKey(key),value),removeItem:key=>raw.removeItem(scopeKey(key))};
    const config=active.id===LEGACY?originalConfig:{...originalConfig,PROJECT_NAME:active.name};
    function select(id){
      if(!list().some(x=>x.id===id))throw Error("Контракт не найден");
      if(id!==LEGACY&&!owner)throw Error("Сначала войди в аккаунт");
      raw.setItem(activeKey,id);
    }
    function cache(rows){if(!owner)throw Error("Сначала войди в аккаунт");raw.setItem(indexKey,JSON.stringify(cleanRows(rows)))}
    function add(row){cache([...list().filter(x=>x.id!==LEGACY&&x.id!==row.id),row])}
    function accountReady(id){
      if(!uuidOk(id))throw Error("Некорректный аккаунт");
      if(owner===id)return true;
      raw.setItem(OWNER,id);return false;
    }
    return {owner,active,list,select,cache,add,accountReady,storage,config,scopeKey,isContract:active.id!==LEGACY,wrapClient:c=>makeDataClient(c,active.id)};
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={makeWorkspace,makeDataClient,budgetSummary};
  if(!root||!root.document||!root.localStorage)return;
  const raw=root.localStorage,originalConfig=root.KAMBUZ_CONFIG||{};
  const api=makeWorkspace(raw,originalConfig);
  root.KAMBUZ_CONTRACTS=api;
  let registry=null;
  async function registryClient(){
    if(!root.navigator.onLine||!root.supabase)throw Error("Для создания нового контракта нужен интернет и вход в аккаунт");
    registry=registry||root.supabase.createClient(originalConfig.SUPABASE_URL,originalConfig.SUPABASE_ANON_KEY);
    const {data,error}=await registry.auth.getSession();
    if(error||!data?.session?.user||data.session.user.id!==api.owner)throw Error("Войди в свой аккаунт");
    return registry;
  }
  async function refresh(){
    const c=await registryClient();
    const {data,error}=await c.from("kambuz_contracts").select("id,name,imo,start_date,crew_count,currency,daily_budget_rub,status,created_at").order("created_at",{ascending:false});
    if(error)throw error;
    api.cache(data||[]);
    return api.list();
  }
  async function create(input){
    const name=String(input.name||"").trim(),imo=String(input.imo||"").trim(),start=String(input.start||"");
    const crew=Number(input.crew),budget=input.budget===""||input.budget==null?null:Number(input.budget);
    if(!name||name.length>100)throw Error("Укажи название судна");
    if(imo&&!/^\d{7}$/.test(imo))throw Error("IMO должен содержать 7 цифр");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start)))throw Error("Укажи дату начала");
    if(!Number.isInteger(crew)||crew<1||crew>1000)throw Error("Укажи численность экипажа");
    if(budget!==null&&(!Number.isFinite(budget)||budget<0))throw Error("Проверь бюджет");
    const queue=JSON.parse(api.storage.getItem("kambuz_pending_ops")||"[]");
    if(input.copy&&queue.length)throw Error("Сначала синхронизируй очередь текущего контракта");
    const c=await registryClient();
    const {data,error}=await c.rpc("kambuz_create_contract",{p_name:name,p_imo:imo||null,p_start_date:start,p_crew_count:crew,p_daily_budget_rub:budget,p_copy:input.copy,p_source_contract_id:api.isContract?api.active.id:null});
    if(error)throw error;
    if(!uuidOk(data?.id))throw Error("Сервер не вернул новый контракт");
    api.add(data);return data;
  }
  function show(){
    const doc=root.document;
    if(doc.getElementById("contract-manager"))return;
    const wrap=doc.createElement("div");wrap.id="contract-manager";wrap.className="modal-backdrop";
    wrap.innerHTML='<div class="modal" role="dialog" aria-modal="true" aria-labelledby="contract-title"><div class="modal-head"><h3 id="contract-title">Суда и контракты</h3><button class="close" type="button" aria-label="Закрыть">✕</button></div><div class="modal-scroll"><p>У каждого контракта свои остатки, операции, цены и заявки. Предыдущий склад сохранён.</p><div id="contract-list"></div><p id="contract-status" role="status"></p><div id="contract-budget"></div><hr><h3>Новый контракт</h3><form id="contract-form" class="form"><div class="field"><label>Название судна</label><input name="name" maxlength="100" required></div><div class="field"><label>IMO (необязательно)</label><input name="imo" inputmode="numeric" pattern="[0-9]{7}"></div><div class="field"><label>Дата начала</label><input name="start" type="date" required></div><div class="field"><label>Экипаж, человек</label><input name="crew" type="number" min="1" max="1000" required></div><div class="field"><label>Суточный бюджет на человека, ₽ (необязательно)</label><input name="budget" type="number" min="0" step="0.01"></div><label class="check-row"><input type="checkbox" name="copy" checked>Перенести справочник товаров из текущего контракта</label><p>Остатки, цены, операции и очереди не переносятся. Расход на питание рассчитывается по учтённым операциям.</p><p id="contract-error" role="alert"></p><button class="primary full" type="submit">Создать контракт</button></form></div></div>';
    doc.body.appendChild(wrap);
    const close=()=>wrap.remove();
    wrap.querySelector(".close").onclick=close;wrap.onclick=e=>{if(e.target===wrap)close()};
    const list=wrap.querySelector("#contract-list"),status=wrap.querySelector("#contract-status"),form=wrap.querySelector("form"),button=form.querySelector('button[type="submit"]');
    function draw(){
      list.replaceChildren();
      for(const c of api.list()){
        const card=doc.createElement("button");card.type="button";card.className="secondary full";card.style.marginBottom="8px";
        card.textContent=c.name+(c.start_date?" · "+c.start_date:"")+(c.id===api.active.id?" · Текущий":"");
        card.disabled=c.id===api.active.id||c.status==="archived";
        card.onclick=()=>{
          if(!root.navigator.onLine&&c.id!==LEGACY&&!raw.getItem(api.scopeKey("kambuz_items",c.id))){status.textContent="Первое открытие этого контракта требует интернета.";return}
          if(root.confirm("Переключить контракт? Незавершённая корзина может быть потеряна.")){api.select(c.id);root.location.reload()}
        };
        list.appendChild(card);
      }
    }
    function drawBudget(){
      const el=wrap.querySelector("#contract-budget");
      if(!api.isContract||api.active.daily_budget_rub==null)return;
      const parse=k=>{try{return JSON.parse(api.storage.getItem(k)||"[]")}catch{return []}};
      const b=budgetSummary(api.active,parse("kambuz_ops"),parse("kambuz_items"));
      const fmt=n=>Number(n).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})+" ₽";
      const head=doc.createElement("h3");head.textContent="Бюджет питания · текущий месяц";el.appendChild(head);
      const lines=[b.start+" — "+b.today,"Лимит за "+b.days+" дн.: "+fmt(b.limit||0),"Расход с известной ценой: "+fmt(b.known),(b.remaining>=0?"Остаток по учтённым ценам: ":"Превышение по учтённым ценам: ")+fmt(Math.abs(b.remaining||0))];
      if(b.unpriced||b.unknown)lines.push("Внимание: "+b.unpriced+" операций без цены, "+b.unknown+" без найденной карточки; расход может быть выше.");
      lines.push("По сохранённым на устройстве данным. Синхронизируй склад для обновления. Сегодня считается полным днём; численность постоянная.");
      for(const line of lines){const p=doc.createElement("p");p.textContent=line;el.appendChild(p)}
    }
    draw();drawBudget();status.textContent="Проверяю список контрактов…";
    refresh().then(()=>{draw();status.textContent="Список обновлён"}).catch(()=>{status.textContent="Показаны сохранённые на устройстве контракты."});
    form.elements.start.value=new Date().toISOString().slice(0,10);
    button.disabled=!root.navigator.onLine||!api.owner;
    form.onsubmit=async e=>{
      e.preventDefault();button.disabled=true;const f=new FormData(form);
      try{const c=await create({name:f.get("name"),imo:f.get("imo"),start:f.get("start"),crew:f.get("crew"),budget:f.get("budget"),copy:f.has("copy")});api.select(c.id);root.location.reload()}
      catch(err){wrap.querySelector("#contract-error").textContent=err.message||"Не удалось создать контракт";button.disabled=false}
    };
  }
  api.open=show;api.refresh=refresh;
  root.document.addEventListener("click",e=>{if(e.target.closest?.("[data-contract-manager]"))show()});
})(typeof window!=="undefined"?window:null);
