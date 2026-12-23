(() => {
  if(window.CREWSTOCK_RECOVERY?.blocked){window.CREWSTOCK_RECOVERY.open();return}
  const APP_VERSION = "5.2.6-beta.1";
  const CATEGORIES = ["Химия","Хозтовары","Посуда","Инвентарь","Продукты"];
  const UNITS = ["шт.","бут.","упак.","рулон","пачка","кг","г","л","мл","компл."];
  const WRITE_OFF_REASONS = ["Брак","Повреждение","Протечка","Разбилось","Просрочено","Потеряно","Выброшено","Ошибка поставки","Другое"];
  const cfg = window.KAMBUZ_CONTRACTS.config || {};
  const hasCloudConfig = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  let cloudEnabled = false;
  let sb = null;
  let cloudInitPromise = null;
  const state = {
    tab:"home", items:[], ops:[], query:"", category:"Все",
    stockFilters:loadStockFilters(), stockSort:window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_stock_sort")||"name-asc",
    user:window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_user") || "Никита",
    sync:hasCloudConfig?(window.CREWSTOCK_OFFLINE.isOnline()?"🟡 Подключение…":"🟠 Офлайн") : "Локальный режим",
    basket:{type:"consumption",lines:[]}, syncing:false, subscribed:false, syncError:null, lastSync:window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_last_sync")||null
  };
  const STORAGE = {items:"kambuz_items",ops:"kambuz_ops",queue:"kambuz_pending_ops"};
  const ITEM_FIELDS = ["id","name","brand","barcode","category","subcategory","volume","package_unit","unit","qty","min_qty","location","notes","updated_at"];
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>'"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
  const uid = () => crypto.randomUUID?.() || String(Date.now()+Math.random());
  const now = () => new Date().toISOString();
  const localDateKey = value => { const d=value?new Date(value):new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const fmt = n => Number(n||0).toLocaleString("ru-RU",{maximumFractionDigits:3});
  const normalizeBarcode = v => String(v||"").replace(/\D/g,"");
  const seed = [];

  function defaultStockFilters(){return {groups:[],subgroups:[],stockMode:"all",qtyFrom:"",qtyTo:""}}
  function loadStockFilters(){try{return {...defaultStockFilters(),...JSON.parse(window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_stock_filters")||"{}")}}catch{return defaultStockFilters()}}
  function saveStockFilters(){window.KAMBUZ_CONTRACTS.storage.setItem("kambuz_stock_filters",JSON.stringify(state.stockFilters));window.KAMBUZ_CONTRACTS.storage.setItem("kambuz_stock_sort",state.stockSort)}
  const STOCK_GROUPS = [
    {id:"meat",label:"Мясо и мясной гастроном",subs:["Птица","Свинина","Говядина","Субпродукты","Колбасы и мясная гастрономия","Мясные полуфабрикаты","Замороженные полуфабрикаты"]},
    {id:"dairy",label:"Молочный гастроном",subs:["Молоко","Молочная продукция","Сыры","Яйца"]},
    {id:"fish",label:"Рыбный гастроном",subs:["Рыба","Рыбные консервы","Морепродукты"]},
    {id:"grocery",label:"Бакалея",subs:["Крупы","Рис","Мука","Сахар","Бобовые и крупы","Макаронные изделия","Сухие завтраки","Сухофрукты","Масла","Соль и специи","Кондитерские изделия","Чай","Кофе"]},
    {id:"produce",label:"Овощи и фрукты",subs:["Овощи","Овощи и зелень","Фрукты","Яблоки","Цитрусовые","Тропические фрукты","Корнеплоды","Капуста","Томаты","Перец сладкий","Салаты","Свежая зелень","Лук"]},
    {id:"bread",label:"Хлеб и хлебобулочные изделия",subs:["Хлеб","Хлебобулочные изделия"]},
    {id:"canned",label:"Консервация",subs:["Овощные консервы","Фруктовые консервы","Рыбные консервы","Мясные консервы","Молочные консервы","Бобовые консервы","Джемы и варенье"]},
    {id:"drinks",label:"Напитки",subs:["Напитки"]},
    {id:"chem",label:"Химия",categories:["Химия"]},
    {id:"household",label:"Хозтовары",categories:["Хозтовары","Посуда","Инвентарь"]}
  ];
  function groupForItem(item){
    const sub=String(item.subcategory||"").toLowerCase(),cat=String(item.category||"").toLowerCase(),name=String(item.name||"").toLowerCase();
    return STOCK_GROUPS.filter(g=>{
      if((g.categories||[]).some(x=>cat===x.toLowerCase()))return true;
      if((g.subs||[]).some(x=>sub.includes(x.toLowerCase())))return true;
      if(g.id==="fish"&&/(рыб|лосос|семг|сельд|скумбр|минтай|треск)/.test(name))return true;
      return false;
    }).map(g=>g.id);
  }
  function activeFilterCount(){const f=state.stockFilters;return f.groups.length+f.subgroups.length+(f.stockMode!=="all"?1:0)+(f.qtyFrom!==""?1:0)+(f.qtyTo!==""?1:0)}
  function sortLabel(){return ({"name-asc":"А → Я","name-desc":"Я → А","qty-asc":"Остаток ↑","qty-desc":"Остаток ↓","zero-first":"Сначала нулевые","low-first":"Ниже минимума"})[state.stockSort]||"А → Я"}

  async function load(){
    // Сначала всегда рисуем последнюю локальную копию. Интернет для запуска не нужен.
    loadLocal();
    render();
    if(!hasCloudConfig){updateSyncLabel();return}
    if(!window.CREWSTOCK_OFFLINE.isOnline()){updateSyncLabel();return}
    scheduleSync();
  }
  function loadSupabaseLibrary(){return window.CREWSTOCK_OFFLINE.library()}
  async function ensureCloud(){
    if(!hasCloudConfig||!window.CREWSTOCK_OFFLINE.isOnline())return false;
    if(!sb){
      const lib=await loadSupabaseLibrary();
      sb=window.KAMBUZ_CONTRACTS.wrapClient(lib.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,window.CREWSTOCK_OFFLINE.options()));
    }
    if(window.KAMBUZ_CONTRACTS.isContract){
      const {data,error}=await sb.auth.getSession();
      if(error||data?.session?.user?.id!==window.KAMBUZ_CONTRACTS.owner){
        cloudEnabled=false;throw new Error("Для синхронизации войди в аккаунт контракта");
      }
      const entries=await window.KAMBUZ_CONTRACTS.refresh();
      if(!entries.some(c=>c.id===window.KAMBUZ_CONTRACTS.active.id&&c.status==="active")){cloudEnabled=false;throw new Error("Контракт закрыт или недоступен. Очередь сохранена на устройстве; открой отчёт в разделе контрактов.");}
    }
    cloudEnabled=true;
    return true;
  }
  const autoSync=window.CREWSTOCK_OFFLINE.scheduler(async()=>{if(state.connecting||state.syncing||state.issuing)return false;await connectCloudAndSync();return !state.syncError&&!getQueue().length},()=>hasCloudConfig&&window.CREWSTOCK_OFFLINE.isOnline()&&document.visibilityState!=="hidden");
  function scheduleSync(){if(hasCloudConfig&&window.CREWSTOCK_OFFLINE.isOnline())autoSync.schedule()}
  async function connectCloudAndSync(){
    if(state.connecting||state.syncing||state.issuing)return;
    state.connecting=true;
    try{
      state.sync="🟡 Подключение…";state.syncError=null;render();
      if(!await ensureCloud()){updateSyncLabel();return}
      await syncPending(false);
      if(!await loadCloudSilent()){updateSyncLabel();return}
      state.lastSync=now(); window.KAMBUZ_CONTRACTS.storage.setItem("kambuz_last_sync",state.lastSync);
      const remaining=getQueue();
      if(remaining.some(x=>x.status==="error")){state.sync="🔴 Ошибка синхронизации";state.syncError=remaining.filter(x=>x.status==="error").map(x=>x.error).filter(Boolean).join("; ")}
      else if(remaining.length)state.sync=`🟡 Ожидает (${remaining.length})`;
      else state.sync="🟢 Синхронизировано";
      subscribe();
    }catch(e){console.error(e);state.syncError=e?.message||"Не удалось связаться с облаком";state.sync="🔴 Ошибка синхронизации"}finally{state.connecting=false;render()}
  }
  function safeParse(key,fallback){const raw=window.KAMBUZ_CONTRACTS.storage.getItem(key);if(window.CREWSTOCK_RECOVERY_CORE?.KEYS.includes(key))return window.CREWSTOCK_RECOVERY_CORE.parse(key,raw)??fallback;try{return JSON.parse(raw||"null")??fallback}catch{return fallback}}
  function loadLocal(){
    state.items=safeParse(STORAGE.items,seed);
    state.ops=safeParse(STORAGE.ops,[]);
    repairKnownUnits();
  }
  function saveLocal(){
    window.CREWSTOCK_RECOVERY_CORE.writeBatch(window.KAMBUZ_CONTRACTS.storage,{[STORAGE.items]:JSON.stringify(state.items),[STORAGE.ops]:JSON.stringify(state.ops)});
  }
  let queueRaw,queueCached=[];
  function getQueue(){
    const raw=window.KAMBUZ_CONTRACTS.storage.getItem(STORAGE.queue);
    if(raw!==queueRaw){queueCached=(window.CREWSTOCK_RECOVERY_CORE.parse(STORAGE.queue,raw)||[]).map(x=>x.kind?x:{...x,kind:"operation",status:x.status||"pending"});queueRaw=raw}
    return queueCached.map(x=>({...x,...(x.item?{item:{...x.item}}:{})}));
  }
  function setQueue(q){window.KAMBUZ_CONTRACTS.storage.setItem(STORAGE.queue,JSON.stringify(q));updateSyncLabel()}
  function pendingForItem(itemId){return getQueue().filter(x=>x.item_id===itemId&&x.status!=="done").length}
  function queueItemIn(q,item){
    if(!hasCloudConfig)return;
    const payload=Object.fromEntries(ITEM_FIELDS.filter(k=>item[k]!==undefined).map(k=>[k,item[k]]));
    const existing=q.find(x=>x.kind==="item_upsert"&&x.item_id===item.id);
    if(existing){existing.item=payload;existing.status="pending";existing.error=null}
    else q.unshift({id:"item:"+item.id,kind:"item_upsert",item_id:item.id,item_name:itemLabel(item),item:payload,status:"pending",created_at:now()});
  }
  function queueItemUpsert(item){const q=getQueue();queueItemIn(q,item);setQueue(q)}
  function commitCatalogue(items,changed){
    const queue=getQueue();for(const item of changed)queueItemIn(queue,item);
    window.CREWSTOCK_RECOVERY_CORE.writeBatch(window.KAMBUZ_CONTRACTS.storage,{[STORAGE.queue]:JSON.stringify(queue),[STORAGE.items]:JSON.stringify(items)});
    state.items=items;updateSyncLabel();scheduleSync();
  }
  function applyPendingOverlay(cloudItems,queue=getQueue()){
    const localMap=new Map((state.items||[]).map(i=>[i.id,{...i}]));
    const map=new Map((cloudItems||[]).map(i=>[i.id,{...i}]));
    const cloudIds=new Set(map.keys());
    for(const [id,item] of localMap){if(!map.has(id))map.set(id,{...item})}
    for(const task of queue){
      if(task.kind==="item_upsert"){const existing=map.get(task.item_id);if(existing)map.set(task.item_id,{...existing,...task.item,qty:existing.qty});continue}
      if(task.kind!=="operation")continue;
      const item=map.get(task.item_id);if(!item)continue;
      if(cloudIds.has(task.item_id)){
        const current=Number(item.qty||0);
        if(task.type==="receipt")item.qty=current+Number(task.quantity||0);
        else if(task.type==="adjustment")item.qty=Number(task.target_qty??task.new_qty??current);
        else item.qty=current-Number(task.quantity||0);
      }
      item._pending=true;item._pending_count=(item._pending_count||0)+1;
    }
    return [...map.values()];
  }
  function updateSyncLabel(){
    const n=getQueue().length;
    if(window.CREWSTOCK_OFFLINE.voyageEnabled())state.sync="⚓ В рейсе"+(n?` · в очереди ${n}`:"");
    else if(!hasCloudConfig)state.sync="Локальный режим";
    else if(state.syncError&&window.CREWSTOCK_OFFLINE.isOnline())state.sync="🔴 Ошибка синхронизации";
    else if(!window.CREWSTOCK_OFFLINE.isOnline())state.sync=n?`🟡 Ожидает (${n})`:"🟠 Офлайн";
    else if(state.syncing||state.connecting)state.sync=n?`🟡 Ожидает (${n})`:"🟡 Синхронизация…";
    else if(n)state.sync=`🟡 Ожидает (${n})`;
    else if(cloudEnabled)state.sync="🟢 Синхронизировано";
    else state.sync="🟡 Подключение…";
    render();
  }
  function subscribe(){
    if(!window.CREWSTOCK_OFFLINE.isOnline())return;
    if(window.KAMBUZ_CONTRACTS.isContract)return; // scoped refresh instead of legacy realtime
    if(state.subscribed)return;state.subscribed=true;
    sb.channel("kambuz-live-v060")
      .on("postgres_changes",{event:"*",schema:"public",table:"items"},()=>scheduleSync())
      .on("postgres_changes",{event:"*",schema:"public",table:"operations"},()=>scheduleSync())
      .subscribe();
  }
  async function fetchAll(table,sort,ascending){
    const rows=[];
    for(let offset=0;;offset+=500){
      if(!window.CREWSTOCK_OFFLINE.isOnline()||document.visibilityState==="hidden")throw Error("Синхронизация приостановлена");
      const {data,error}=await sb.from(table).select("*").order(sort,{ascending}).order("id",{ascending:true}).range(offset,offset+499);
      if(error)throw error;
      if(!Array.isArray(data))throw Error("Нет полного ответа сервера");
      rows.push(...data);
      if(data.length<500)return rows;
    }
  }
  async function loadCloudSilent(){
    if(!cloudEnabled||!window.CREWSTOCK_OFFLINE.isOnline())return;
    const [items,ops,merges,prices]=await Promise.all([fetchAll("items","name",true),fetchAll("operations","created_at",false),fetchAll("item_merges","id",true),fetchAll("item_prices","effective_at",false).catch(e=>{console.warn("Price cache refresh failed",e);return null})]);
    const oldPrices=new Map(state.items.map(i=>[i.id,i]));
    const priceHistory=prices===null?null:window.CREWSTOCK_COST.history(prices);
    const queue=getQueue(),overlay=window.CREWSTOCK_RELIABILITY.overlayQueue(queue,ops||[]);
    const dead=new Set(merges.map(m=>String(m.source_item_id))),needed=new Set(queue.map(t=>String(t.item_id)));
    state.items=state.items.filter(i=>!dead.has(String(i.id))||needed.has(String(i.id)));
    if(items) state.items=applyPendingOverlay(items,overlay).map(i=>{
      const old=oldPrices.get(i.id);
      if(priceHistory!==null)return {...i,_cost_unit:i.unit,_cost_history:priceHistory.get(i.id)||[]};
      if(old?._cost_unit===i.unit&&Array.isArray(old._cost_history))return {...i,_cost_unit:i.unit,_cost_history:old._cost_history};
      return i;
    });
    repairKnownUnits();
    if(ops){
      const pendingOps=overlay.filter(o=>o.kind==="operation").map(o=>({...o,pending:true}));
      const pendingIds=new Set(pendingOps.map(o=>o.id));
      state.ops=[...pendingOps,...ops.filter(o=>!pendingIds.has(o.id))];
    }
    saveLocal();
    if(!queue.length){state.lastSync=now();window.KAMBUZ_CONTRACTS.storage.setItem("kambuz_last_clean_sync",state.lastSync)}
    render();return true;
  }
  async function syncPending(refresh=true){
    if(!cloudEnabled||!window.CREWSTOCK_OFFLINE.isOnline()||state.syncing)return;
    const initial=getQueue();
    if(!initial.length){state.syncError=null;return}
    state.syncing=true;state.syncError=null;updateSyncLabel();
    const errors=[],blocked=new Set(),core=window.CREWSTOCK_RELIABILITY;
    const change=(task,action,msg,result)=>{
      const r=core.updateTask(getQueue(),task,action,msg);if(!r.matched)return false;
      const store=window.KAMBUZ_CONTRACTS.storage;
      if(action==="remove"&&task.kind==="operation"){
        // Persist acknowledgement and queue removal together. A failed subsequent
        // download must not leave a confirmed operation marked pending on disk.
        const nextOps=state.ops.map(o=>o.id===task.id?{...o,pending:false,...(result&&Object.hasOwn(result,"cost_total_rub")?{unit_price_rub:result.unit_price_rub,cost_total_rub:result.cost_total_rub,cost_provisional:false,price_source:o.unit_price_rub===result.unit_price_rub?o.price_source:null}:{})}:o);
        window.CREWSTOCK_RECOVERY_CORE.writeBatch(store,{[STORAGE.ops]:JSON.stringify(nextOps),[STORAGE.queue]:JSON.stringify(r.queue)});
        state.ops=nextOps;
      }else store.setItem(STORAGE.queue,JSON.stringify(r.queue));
      return true;
    };
    try{
      // Read the current queue before AND after each awaited network call.
      // Do not overwrite tasks added or edited while a request is in flight.
      for(const task of initial){
        if(!window.CREWSTOCK_OFFLINE.isOnline()||document.visibilityState==="hidden")break;
        if(blocked.has(task.item_id))continue;
        if(!change(task,"sending",null))continue;
        try{
          if(task.kind==="item_upsert"){
            const payload={...task.item};delete payload.qty;
            const {error}=await sb.from("items").upsert(payload,{onConflict:"id"});
            if(error)throw error;
          }else if(task.kind==="operation_delete"){
            const {error}=await sb.rpc("kambuz_delete_consumption_operation",{p_operation_id:task.operation_id,p_deleted_by:task.deleted_by||state.user});
            if(error)throw error;
          }else if(task.kind==="operation"){
            const {data,error}=await sb.rpc("kambuz_apply_operation",{
              p_operation_id:task.id,p_item_id:task.item_id,p_type:task.type,
              p_quantity:Number(task.quantity||0),p_target_qty:task.type==="adjustment"?Number(task.target_qty):null,
              p_item_name:task.item_name,p_reason:task.reason,p_comment:task.comment,
              p_user_name:task.user_name,p_unit:task.unit,p_created_at:task.created_at
            });
            if(error)throw error;
            // Persist authoritative cost with acknowledgement, before cloud refresh.
            change(task,"remove",null,data);continue;
          }else throw Error("Неизвестный тип задачи; запись сохранена");
          change(task,"remove");
        }catch(e){
          change(task,"error",e?.message||"Ошибка синхронизации");
          if(task.item_id)blocked.add(task.item_id);
          errors.push((task.item_name||"Товар")+": "+(e?.message||"ошибка"));
          if(/abort|timeout|load failed|failed to fetch|network|fetch failed/i.test(e?.message||""))break;
        }
      }
      if(refresh&&window.CREWSTOCK_OFFLINE.isOnline())await loadCloudSilent();
      state.syncError=errors.length?errors.join("; "):null;
      if(refresh&&!getQueue().length&&!state.syncError&&window.CREWSTOCK_OFFLINE.isOnline()){state.lastSync=now();window.KAMBUZ_CONTRACTS.storage.setItem("kambuz_last_sync",state.lastSync)}
    }finally{state.syncing=false;updateSyncLabel()}
  }
  function toast(msg){const t=$("#toast");if(!t)return;t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
  function syncClass(){return state.sync.includes("Синхронизировано")?"ok":state.sync.includes("Ошибка")?"bad":state.sync.includes("Ожидает")?"wait":"offline"}
  function syncIcon(){const c=syncClass();return c==="ok"?"✓":c==="wait"?"◷":c==="bad"?"!":"↯"}
  function syncShort(){if(window.CREWSTOCK_OFFLINE.voyageEnabled())return "В рейсе";const c=syncClass(),n=getQueue().length;return c!=="bad"&&(state.sync.includes("Подключение")||state.sync.includes("Синхронизация"))?"Связь…":c==="ok"?"Онлайн":c==="wait"?`Ожидает${n?` (${n})`:""}`:c==="bad"?"Ошибка":"Офлайн"}
  function itemLabel(i){return [i.brand,i.name].filter(Boolean).join(" ").replace(/\s+/g," ").trim()||"Без названия"}
  function packLabel(i){const v=i.volume??i.weight;return v?`${fmt(v)} ${esc(i.package_unit||"")}`:""}
  function normalizedUnit(v){return String(v||"").toLowerCase().trim().replace(/\.$/,"")}
  function normalizedPackage(i){
    const v=Number(i.volume??i.weight??0),u=normalizedUnit(i.package_unit);
    if(!v||v<=0)return null;
    if(["кг","kg"].includes(u))return {kg:v};
    if(["г","гр","g"].includes(u))return {kg:v/1000};
    if(["л","l"].includes(u))return {l:v};
    if(["мл","ml"].includes(u))return {l:v/1000};
    return null;
  }
  function isLooseWeightItem(i){
    const t=`${i.category||""} ${i.subcategory||""} ${i.name||""}`.toLowerCase().replace(/ё/g,"е");
    // Консервы и другие товары с указанной фасовкой считаются поштучно.
    // Важно: слово «грибы» содержит сочетание «рыб», поэтому не используем
    // расплывчатый поиск по подстроке «рыб».
    if(/консерв|маринован|солен|баноч|жестян|стеклянн.*банк/.test(t))return false;
    return /(овощ|фрукт|зелень|яблок|цитрус|банан|груш|ананас|манго|киви|картоф|лук|капуст|томат|огур|перец|баклаж|кабач|броккол|гриб свеж|шампиньон свеж|мяс|птиц|курин|индей|свин|говяж|теля|баранин|рыба|рыбн|лосос|семг|сельд|скумбр|минтай|треск|колбас|ветчин|сало|грудинк|сосиск|сардельк|шпикач|купат|сыр(?! hochland)|творог|масло сливоч)/.test(t);
  }
  const KNOWN_UNIT_REPAIRS = {
    "6bb3bfb8-b7a6-4633-b970-4c2e036fea71":"шт.",
    "644feb04-4299-4a14-9f1b-c2378147a1e4":"л",
    "cdca2174-3c87-4cce-97e7-0d2f2c7b059d":"л",
    "ca4a6161-7b9d-4a8a-98bd-2ac2bd3b17b8":"шт.",
    "367ebd29-254d-4028-b3f9-e8df1d460d63":"шт.",
    "024ba627-a310-4523-9582-24927f8bdb97":"л",
    "73a75281-49c6-473e-893b-14c1d6f67702":"шт.",
    "8d3fc5b8-11e0-458b-a0d7-0ae17e3b3286":"шт.",
    "855537cc-779d-4c14-8ad2-fa3aca8a5d93":"шт.",
    "6fae9995-d806-4c41-bd73-da33eece057a":"шт.",
    "7fc2189c-06ff-42a6-81f0-236555980927":"шт.",
    "c56d5c12-3ebd-4ba0-a5fc-1e982b5a2899":"шт.",
    "f82b7fae-ccfc-4eaf-bdf0-b5f3fdc4defe":"шт."
  };
  function repairKnownUnits(){
    let changed=false;
    for(const i of state.items){
      const wanted=KNOWN_UNIT_REPAIRS[i.id];
      if(!wanted)continue;
      if(normalizedUnit(i.unit)!==normalizedUnit(wanted)){
        i.unit=wanted;i.updated_at=now();changed=true;queueItemUpsert(i);
      }
    }
    if(changed)saveLocal();
    return changed;
  }
  function reportAmountFromStock(i){
    const qty=Number(i.qty||0),u=normalizedUnit(i.unit),pack=normalizedPackage(i);
    if(["кг","kg"].includes(u))return {kg:qty};
    if(["г","гр","g"].includes(u))return {kg:qty/1000};
    if(["л","l"].includes(u))return {l:qty};
    if(["мл","ml"].includes(u))return {l:qty/1000};
    if(pack?.kg)return {kg:qty*pack.kg};
    if(pack?.l)return {l:qty*pack.l};
    return null;
  }

  const navTree=window.CREWSTOCK_NAV,navKey="kambuz_nav_favorites_v51";
  function favorites(){
    try{const x=JSON.parse(window.KAMBUZ_CONTRACTS.storage.getItem(navKey)||"null"),api=window.KAMBUZ_CONTRACTS;return navTree.favoriteList(x?.owner===api.owner&&x?.contract===api.active.id?x.actions:null)}catch{return navTree.defaults.slice()}
  }
  function toggleFavorite(id){
    if(!navTree.favorites.includes(id))return;
    const api=window.KAMBUZ_CONTRACTS,old=favorites();
    if(!old.includes(id)&&old.length>=4){toast("До четырёх быстрых действий");return}
    try{api.storage.setItem(navKey,JSON.stringify({owner:api.owner,contract:api.active.id,actions:old.includes(id)?old.filter(x=>x!==id):[...old,id]}));render()}catch(e){toast("Не удалось сохранить настройки")}
  }
  const navTrail=[];
  function route(tab,top=false){
    if(!["home","stock","history","more","favorites",...Object.keys(navTree.sections)].includes(tab))return;
    if(top)navTrail.length=0;
    else if(state.tab!==tab){navTrail.push(state.tab);if(navTrail.length>20)navTrail.shift()}
    state.tab=tab;render();window.scrollTo?.(0,0);
  }
  function navBack(fallback){
    const target=navTrail.pop()||fallback||"home";
    state.tab=target;render();window.scrollTo?.(0,0);
  }
  function csIcon(kind){
    const paths={
      stock:'<path d="m3 7 9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10"/>',
      truck:'<path d="M3 5h12v12H3zM15 9h4l3 4v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
      check:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 13l3 3 5-6"/>',
      money:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>',
      wrench:'<path d="M21 5a6 6 0 0 1-8 8L6 20l-3-3 7-7a6 6 0 0 1 8-8l-4 4 4 4z"/>',
      spark:'<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
      clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
      file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/>',
      history:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M8 11h8M8 15h5"/>',
      plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
      link:'<path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M13 18a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1" transform="translate(0 1) scale(.92)"/>',
      chart:'<path d="M4 3v17h17M8 15l5-6 4 3 4-7"/>',
      thermo:'<path d="M10 14V5a2 2 0 0 1 4 0v9a5 5 0 1 1-4 0zM12 9v8"/>',
      ship:'<path d="M5 12V6h14v6M9 6V3h6v3M2 14l10-4 10 4-4 6H6z"/>',
      user:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
      sync:'<path d="M20 8a8 8 0 0 0-14-2L3 9m0-5v5h5M4 16a8 8 0 0 0 14 2l3-3m0 5v-5h-5"/>',
      star:'<path d="m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>'
    };
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[kind]||paths.file)+'</svg>';
  }
  function navAttr(id){return id.startsWith("tab:")?'data-tab="'+esc(id.slice(4))+'"':'data-action="'+esc(id)+'"'}
  function csRow(row){const [id,title,sub,icon]=row;return '<button type="button" class="cs51-row" '+navAttr(id)+'><span class="cs51-icon">'+csIcon(icon)+'</span><span class="cs51-row-copy"><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></span><i aria-hidden="true">›</i></button>'}
  function csTile(row){const [id,title,sub,icon]=row;return '<button type="button" class="cs51-tile" '+navAttr(id.startsWith("action:")?id.slice(7):"tab:"+id)+'><span class="cs51-icon">'+csIcon(icon)+'</span><b>'+esc(title)+'</b><small>'+esc(sub)+'</small><i aria-hidden="true">›</i></button>'}
  function csHeading(title,desc,back){return '<div class="cs51-heading">'+(back?'<button type="button" class="cs51-back" data-action="cs51-back-'+esc(back)+'" aria-label="Назад">‹ Назад</button>':'')+'<h2>'+esc(title)+'</h2><p>'+esc(desc)+'</p></div>'}
  function branchView(tab){
    const b=navTree.sections[tab];
    return csHeading(b.title,b.desc,b.parent)+b.groups.map(([title,rows])=>'<section class="cs51-branch"><h3>'+esc(title)+'</h3><div class="cs51-list">'+rows.map(csRow).join("")+'</div></section>').join("");
  }
  function favoriteView(){
    const selected=favorites();
    return csHeading("Быстрые действия","Выбери до четырёх функций для главной · "+selected.length+"/4","manage")+'<div class="cs51-list">'+navTree.favorites.map(id=>{const r=navTree.getRow(id),on=selected.includes(id);return '<button type="button" class="cs51-row" data-action="cs51-fav-'+esc(id)+'" aria-pressed="'+on+'"><span class="cs51-icon">'+csIcon(r[3])+'</span><span class="cs51-row-copy"><b>'+esc(r[1])+'</b><small>'+esc(r[2])+'</small></span><span class="cs51-fav-check">'+(on?"✓":"＋")+'</span></button>'}).join("")+'</div><button class="secondary full" data-tab="home">Готово</button>';
  }
  function shell(content){
    return `<div class="app-shell">
      <header class="topbar"><div class="brand"><div class="logo" style="padding:0;overflow:hidden;background:transparent"><img src="icons/crewstock-192.png" alt="" width="44" height="44" style="width:100%;height:100%;object-fit:contain;display:block;border-radius:inherit" /></div><div><div class="brand-title-row"><h1>CrewStock</h1><span class="app-version">v${APP_VERSION}</span></div><button type="button" class="subtitle" data-contract-manager style="border:0;background:transparent;color:inherit;padding:0;text-align:left">${esc(window.KAMBUZ_CONTRACTS.active.id==="legacy"?"Суда и контракты":cfg.PROJECT_NAME)} ▾</button></div></div><div class="top-actions"><button class="sync-indicator ${syncClass()}" data-action="sync-panel" aria-label="${esc(state.sync)}" title="${esc(state.sync)}"><span class="sync-glyph">${syncIcon()}</span><span class="sync-mini-label">${esc(syncShort())}</span></button><button class="icon-btn" data-action="profile">👤</button></div></header>
      <button class="sync ${syncClass()}" data-action="sync-panel">${esc(state.sync)} · ${esc(state.user)}</button>
      ${content}
      ${state.tab==="stock"?'<button class="fab" data-action="add-item">＋</button>':''}
    </div>
    <nav class="bottom-nav" data-cs51-nav>${navBtn("home","Главная")}${navBtn("stock","Склад")}${navBtn("supply","Снабжение")}${navBtn("work","Работа")}${navBtn("more","Ещё")}</nav>`;
  }
  function navIcon(tab){
    const icons={
      home:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 10.5 12 3.5l8.5 7v9a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z"/></svg>',
      stock:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 7 8-4 8 4-8 4z"/><path d="m4 7v10l8 4 8-4V7"/><path d="M12 11v10"/></svg>',
      history:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v16H4z"/><path d="M8 3v4M16 3v4M8 11h8M8 15h5"/></svg>',
      more:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>'
    };
    return icons[tab]||(tab==="supply"?csIcon("truck"):tab==="work"?csIcon("check"):icons.more);
  }
  function navBtn(tab,label){return `<button class="nav-btn ${navTree.activeTab(state.tab)===tab?"active":""}" data-tab="${tab}"><span class="nav-icon">${navIcon(tab)}</span><em>${label}</em></button>`}
  function render(){
    const root=$("#app");
    const views={home,stock,history,more,favorites:favoriteView,...Object.fromEntries(Object.keys(navTree.sections).map(t=>[t,()=>branchView(t)]))};
    root.innerHTML=shell((views[state.tab]||home)()); bind();
  }

  function negativeStockNotice(){const rows=state.items.filter(i=>Number(i.qty)<0);if(!rows.length)return "";return `<div class="error-box" role="status"><b>Расхождение остатков: ${rows.length} поз.</b><div>Данные сохранены без изменений. Проверь фактический остаток; остальные товары доступны.</div>${rows.slice(0,5).map(i=>`<div>${esc(itemLabel(i))}: ${fmt(i.qty)} ${esc(i.unit)}</div>`).join("")}${rows.length>5?`<div>И ещё ${rows.length-5} поз.</div>`:""}<button type="button" class="secondary compact" data-action="cs51-low">Открыть остатки</button></div>`}
  function home(){
    const q=getQueue(),deleted=new Set(q.filter(o=>o.kind==="operation_delete").map(o=>o.operation_id)),today=localDateKey();
    const d=window.CREWSTOCK_41.dashboard(state.items,state.ops.filter(o=>!deleted.has(o.id)),today,localDateKey);
    const low=state.items.filter(i=>Number(i.qty)<=Number(i.min_qty||0)).length;
    const zero=state.items.filter(i=>Number(i.qty)<=0).length;
    const money=n=>Number(n).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})+" ₽";
    const work=window.CREWSTOCK_WORK?.homeSummary()||"Рабочие задачи и журналы",assets=window.CREWSTOCK_ASSETS?.homeSummary(state.items)||"Оборудование, партии и возвраты";
    const f=favorites(),clean=window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_last_clean_sync");
    return csHeading("Обзор","Текущий контракт · "+today,"")+
      negativeStockNotice()+
      '<div class="home-search"><span>⌕</span><input id="home-search" placeholder="Найти товар" autocomplete="off"></div>'+
      '<div class="cs51-overview"><button type="button" data-tab="stock"><small>Позиций на складе</small><strong>'+state.items.length+'</strong></button><button type="button" data-action="cs51-low"><small>На минимуме / ниже</small><strong>'+low+'</strong><span>Нет в наличии: '+zero+'</span></button><button type="button" data-tab="finance"><small>Провизия · сегодня</small><strong>'+esc(money(d.cost.food))+'</strong></button><button type="button" data-tab="finance"><small>Хозснабжение · сегодня</small><strong>'+esc(money(d.cost.stores))+'</strong></button></div>'+
      (d.cost.missing||d.cost.unknown?'<p class="cs51-muted">По известным ценам · без цены: '+d.cost.missing+' · без карточки: '+d.cost.unknown+'</p>':'')+
      '<div class="cs51-section-head"><h3>Разделы</h3></div><div class="cs51-grid">'+navTree.tiles.map(csTile).join("")+'</div>'+
      '<div class="cs51-section-head"><h3>Быстрые действия</h3><button type="button" class="cs51-link" data-tab="favorites">Настроить</button></div>'+
      (f.length?'<div class="cs51-quick">'+f.map(id=>{const r=navTree.getRow(id);return '<button type="button" data-action="'+esc(id)+'"><span class="cs51-icon">'+csIcon(r[3])+'</span><b>'+esc(r[1])+'</b></button>'}).join("")+'</div>':'<p class="cs51-muted">Нет выбранных действий.</p>')+
      '<div class="cs51-section-head"><h3>Требует внимания</h3></div><div class="cs51-list">'+csRow(["cs51-low","Остатки",low+" поз. на минимуме или ниже","stock"])+csRow(["tab:work","Рабочий день",work,"check"])+csRow(["tab:assets","Партии и имущество",assets,"wrench"])+csRow(["sync-panel","Синхронизация",q.length?"Неотправленных задач склада: "+q.length:clean?"Последняя полная: "+new Date(clean).toLocaleString("ru-RU"):"Полная синхронизация не подтверждена","sync"])+'</div>';
  }
  function mainAction(action,icon,title,sub,cls){return `<button class="main-action ${cls}" data-action="${action}"><span>${icon}</span><div><b>${title}</b><small>${sub}</small></div><i>›</i></button>`}
  function stat(v,l){return `<div class="card stat"><strong>${esc(v)}</strong><span>${esc(l)}</span></div>`}
  function quick(icon,title,sub,action,cls){return `<button class="action ${cls}" data-action="${action}"><span class="action-icon">${icon}</span><b>${title}</b><small>${sub}</small></button>`}

  function filteredStockItems(){
    const q=state.query.trim().toLowerCase(),f=state.stockFilters;
    let items=state.items.filter(i=>{
      if(state.category!=="Все"&&i.category!==state.category)return false;
      if(!`${itemLabel(i)} ${i.subcategory||""} ${i.notes||""}`.toLowerCase().includes(q))return false;
      const groups=groupForItem(i);
      if(f.groups.length&&!f.groups.some(g=>groups.includes(g)))return false;
      if(f.subgroups.length&&!f.subgroups.some(s=>String(i.subcategory||"").toLowerCase()===s.toLowerCase()))return false;
      const qty=Number(i.qty||0),min=Number(i.min_qty||0);
      if(f.stockMode==="zero"&&qty!==0)return false;
      if(f.stockMode==="available"&&qty<=0)return false;
      if(f.stockMode==="low"&&!(qty<=min))return false;
      if(f.stockMode==="above-min"&&!(qty>min))return false;
      if(f.qtyFrom!==""&&qty<Number(f.qtyFrom))return false;
      if(f.qtyTo!==""&&qty>Number(f.qtyTo))return false;
      return true;
    });
    const cmpName=(a,b)=>itemLabel(a).localeCompare(itemLabel(b),"ru");
    if(state.stockSort==="name-desc")items.sort((a,b)=>cmpName(b,a));
    else if(state.stockSort==="qty-asc")items.sort((a,b)=>Number(a.qty)-Number(b.qty)||cmpName(a,b));
    else if(state.stockSort==="qty-desc")items.sort((a,b)=>Number(b.qty)-Number(a.qty)||cmpName(a,b));
    else if(state.stockSort==="zero-first")items.sort((a,b)=>(Number(a.qty)!==0)-(Number(b.qty)!==0)||cmpName(a,b));
    else if(state.stockSort==="low-first")items.sort((a,b)=>((Number(a.qty)>Number(a.min_qty||0))-(Number(b.qty)>Number(b.min_qty||0)))||cmpName(a,b));
    else items.sort(cmpName);
    return items;
  }
  function stockListHtml(){
    const filtered=filteredStockItems();
    return filtered.map(itemRow).join("")||'<div class="empty">Ничего не найдено</div>';
  }
  function bindStockItems(scope=document){
    scope.querySelectorAll("[data-item]").forEach(b=>b.onclick=()=>openItem(b.dataset.item));
  }
  function stock(){
    const filtered=filteredStockItems();
    const low=state.items.filter(i=>Number(i.qty)<=Number(i.min_qty||0)).length;
    return `<div class="page-head maritime-page-head"><div><div class="eyebrow">Каталог</div><h2>Склад</h2><p>${state.items.length} позиций · ${low} требуют внимания</p></div><button class="secondary compact maritime-add" data-action="add-item"><span>＋</span>Товар</button></div>
      <div class="cs51-stock-links"><button class="secondary compact" data-tab="stocktools">Действия склада ›</button><button class="secondary compact" data-tab="history">История ›</button></div>
      ${negativeStockNotice()}
       <div class="stock-search-card">
        <div class="search"><div class="search-input-wrap"><span class="stock-search-icon">⌕</span><input id="search" placeholder="Название товара" value="${esc(state.query)}" autocomplete="off"><button type="button" id="search-clear" class="search-clear" aria-label="Очистить поиск" ${state.query?"":"hidden"}>×</button></div></div>
        <div class="stock-toolbar"><button class="secondary compact ${activeFilterCount()?"active-filter":""}" data-action="stock-filter"><span>☷</span>Фильтр${activeFilterCount()?` · ${activeFilterCount()}`:""}</button><button class="secondary compact" data-action="stock-sort"><span>↕</span>${sortLabel()}</button></div>
        ${activeFilterCount()?`<div class="active-filter-bar"><span>Фильтры включены · найдено ${filtered.length}</span><button data-action="stock-filter-reset">Сбросить</button></div>`:""}
        <div class="chips">${["Все",...CATEGORIES].map(cat=>`<button class="chip ${state.category===cat?"active":""}" data-category="${cat}">${cat}</button>`).join("")}</div>
      </div>
      <div class="stock-list-head"><span>Найдено</span><b>${filtered.length}</b></div>
      <div id="stock-list" class="card list-card maritime-stock-list">${stockListHtml()}</div>`;
  }
  function itemRow(i){
    const low=Number(i.qty)<=Number(i.min_qty||0);
    const empty=Number(i.qty)<=0;
    const pending=pendingForItem(i.id);
    const qtyText=`${fmt(i.qty)} ${esc(i.unit)}`;
    const status=Number(i.qty)<0?"Расхождение":pending?"Ожидает":empty?"Нет":low?"Мало":"В наличии";
    const statusClass=pending?"pending":empty?"out":low?"low":"ok";
    return `<button class="item maritime-item" data-item="${i.id}">
      <div class="item-avatar">${esc((i.brand||i.name||"?").slice(0,1).toUpperCase())}</div>
      <div class="item-main">
        <div class="item-title">${esc(itemLabel(i))}</div>
        <div class="item-meta">${esc(i.subcategory||i.category)}${packLabel(i)?` · ${packLabel(i)}`:""}</div>
        <span class="stock-status ${statusClass}">${status}</span>
      </div>
      <div class="qty-wrap">
        <div class="qty ${pending?"pending-qty":low?"low":""}">${qtyText}${pending?'<span class="pending-clock" aria-label="Ожидает синхронизации">◷</span>':""}</div>
        <div class="item-meta ${pending?"pending-text":""}">${pending?`ожидает · ${pending}`:`мин. ${fmt(i.min_qty||0)}`}</div>
      </div>
      <i class="item-chevron">›</i>
    </button>`;
  }

  function history(){
    const today=localDateKey();
    const todayCount=state.ops.filter(o=>localDateKey(o.created_at)===today).length;
    const pendingCount=state.ops.filter(o=>o.pending).length;
    const rows=state.ops.map(o=>{
      const i=state.items.find(x=>x.id===o.item_id);
      const canDelete=o.type==="consumption"||o.type==="writeoff";
      return `<div class="history-entry maritime-history ${o.pending?"history-pending":""}">
        <div class="history-icon b-${o.type}">${sign(o.type)}</div>
        <div class="history-body">
          <div class="history-title-row"><b>${esc(i?itemLabel(i):(o.item_name||"Товар"))}</b><strong>${sign(o.type)}${fmt(o.quantity)} ${esc(o.unit||i?.unit||"")}</strong></div>
          <div class="history-meta-row"><span class="badge b-${o.type}">${labelType(o.type)}</span>${o.pending?'<span class="pending-pill">◷ Ожидает</span>':""}<small>${new Date(o.created_at).toLocaleString("ru-RU")} · ${esc(o.user_name||"Пользователь")}${o.reason?` · ${esc(o.reason)}`:""}${o.comment?` · ${esc(o.comment)}`:""}</small></div>
        </div>
        ${canDelete?`<button class="history-delete" type="button" data-op-delete="${o.id}">Удалить</button>`:""}
      </div>`;
    }).join("");
    return `<button class="cs51-back" data-action="cs51-back-stocktools">‹ Склад</button><div class="page-head maritime-page-head"><div><div class="eyebrow">Журнал</div><h2>История операций</h2><p>Сегодня ${todayCount} · в очереди ${pendingCount}</p></div></div>
      <div class="history-summary">
        <div><small>Всего операций</small><b>${state.ops.length}</b></div>
        <div><small>Сегодня</small><b>${todayCount}</b></div>
        <div><small>Ожидает</small><b>${pendingCount}</b></div>
      </div>
      <div class="card maritime-history-list">${rows||'<div class="empty">Операций пока нет</div>'}</div>`;
  }

  function more(){
    return csHeading("Ещё","Дополнительные разделы","home")+'<div class="cs51-list">'+[["tab:assets","Имущество","Оборудование, неисправности и бельё","wrench"],["tab:finance","Финансы","Бюджет, расходы и отчёты","money"],["tab:manage","Управление","Контракты, передача дел и данные","ship"],["cs50-assistant","CrewStock Assistant","Анализ, прогнозы и заявки","spark"],["tab:stocktools","Действия склада","Приход, расход и инвентаризация","stock"]].map(csRow).join("")+'</div>';
  }

  function bind(){
    document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>route(b.dataset.tab,!!b.closest?.(".bottom-nav")));
    document.querySelectorAll("[data-action]").forEach(b=>b.onclick=()=>handle(b.dataset.action));
    document.querySelectorAll("[data-op-delete]").forEach(b=>b.onclick=e=>{e.stopPropagation();deleteOperation(b.dataset.opDelete)});
    document.querySelectorAll("[data-category]").forEach(b=>b.onclick=()=>{state.category=b.dataset.category;render()});
    bindStockItems(document);
    const s=$("#search");if(s)s.oninput=e=>{
      state.query=e.target.value;
      const clear=$("#search-clear");if(clear)clear.hidden=!state.query;
      const list=$("#stock-list");
      if(list){
        list.innerHTML=stockListHtml();
        bindStockItems(list);
      }
    };
    const clear=$("#search-clear");if(clear)clear.onclick=()=>{state.query="";s.value="";clear.hidden=true;const list=$("#stock-list");if(list){list.innerHTML=stockListHtml();bindStockItems(list)}s.focus()};
    const hs=$("#home-search");if(hs){const go=()=>{const q=hs.value.trim();if(!q)return;state.query=q;state.category="Все";state.stockFilters=defaultStockFilters();saveStockFilters();route("stock")};hs.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();go()}}}
  }
  function handle(a){
    if(a.startsWith("cs51-back-"))navBack(a.slice("cs51-back-".length));
    else if(a.startsWith("cs51-fav-"))toggleFavorite(a.slice("cs51-fav-".length));
    else if(a==="cs51-low"){state.category="Все";state.query="";state.stockFilters={...defaultStockFilters(),stockMode:"low"};saveStockFilters();route("stock")}
    else if(a==="food-cost"){if(window.KAMBUZ_FOOD_COST?.open)window.KAMBUZ_FOOD_COST.open();else toast("Модуль загружается")}
    else if(a==="contracts")window.KAMBUZ_CONTRACTS.open?.();
    else if(a==="impa-draft")window.KAMBUZ_IMPA?.openDraft();
    else if(a==="receipt-json")window.KAMBUZ_RECEIPT_IMPORT?.chooseReceiptFile();
    else if(a==="bulk-writeoff")window.KAMBUZ_BULK_WRITEOFF?.open();
    else if(a==="classify")window.KAMBUZ_CLASSIFIER?.open();
    else if(a==="duplicates")window.KAMBUZ_DUPLICATES?.open(true);
    else if(a.startsWith("cs41-category-")){
      const idx=Number(a.slice("cs41-category-".length));
      state.category=["Продукты","Химия","Хозтовары","Посуда","Инвентарь"][idx]||"Все";
      state.query="";state.stockFilters=defaultStockFilters();saveStockFilters();state.tab="stock";render();
    }
    else if(a==="cs50-assistant")window.CREWSTOCK_ASSISTANT?.open();
    else if(a==="cs45-tasks")window.CREWSTOCK_WORK?.openTasks();
    else if(a==="cs45-sanitation")window.CREWSTOCK_WORK?.openTasks("sanitation");
    else if(a==="cs45-linen")window.CREWSTOCK_WORK?.openTasks("linen");
    else if(a==="cs45-temperature")window.CREWSTOCK_WORK?.openTemperature();
    else if(a==="cs45-handover")window.CREWSTOCK_WORK?.openHandover();
    else if(a==="cs44-lots")window.CREWSTOCK_ASSETS?.openLots();
    else if(a==="cs44-assets")window.CREWSTOCK_ASSETS?.openAssets();
    else if(a==="cs44-loans")window.CREWSTOCK_ASSETS?.openLoans();
    else if(a==="cs43-issue")window.CREWSTOCK_STORES?.openIssue();
    else if(a==="cs43-journal")window.CREWSTOCK_STORES?.openIssueHistory();
    else if(a==="cs43-links")window.CREWSTOCK_STORES?.openLink();
    else if(a==="cs43-forecast")window.CREWSTOCK_STORES?.openForecast();
    else if(a==="cs43-costs")window.CREWSTOCK_STORES?.openCosts();
    else if(a==="cs42-invoice")window.CREWSTOCK_SUPPLY?.openImport();
    else if(a==="cs42-suppliers")window.CREWSTOCK_SUPPLY?.openSuppliers();
    else if(a==="cs42-history")window.CREWSTOCK_SUPPLY?.openHistory();
    else if(a==="cs52-offline")window.CREWSTOCK_OFFLINE.openPreparation();
    else if(a==="cs41-backup")window.CREWSTOCK_41.openBackup();
    else if(a==="cs41-intake"){if(window.KAMBUZ_INVENTORY?.openIntake)window.KAMBUZ_INVENTORY.openIntake();else toast("Модуль приёмки загружается")}
    else if(a==="add-item") itemForm();
    else if(a==="profile") profile();
    else if(a==="inventory") inventory();
    else if(a==="export") exportModal();
    else if(a==="stock"){state.tab="stock";render()}
    else if(a==="consumption"||a==="receipt") openBasket(a);
    else if(a==="import-json") importJson();
    else if(a==="analytics") analytics();
    else if(a==="summary-report") summaryReport();
    else if(a==="period-reports") periodReports();
    else if(a==="impa-catalog"){if(window.KAMBUZ_IMPA?.open)window.KAMBUZ_IMPA.open();else toast("Каталог IMPA ещё загружается")}
    else if(a==="force-update") forceUpdateApp();
    else if(a==="stock-filter") stockFilterModal();
    else if(a==="stock-sort") stockSortModal();
    else if(a==="stock-filter-reset"){state.stockFilters=defaultStockFilters();saveStockFilters();render()}
    else if(a==="sync-panel") syncPanel();
  }

  function operationRestoreDelta(o){
    const prev=Number(o?.previous_qty),next=Number(o?.new_qty);
    if(Number.isFinite(prev)&&Number.isFinite(next)&&prev!==next)return Math.abs(next-prev);
    const q=Number(o?.quantity||0);
    return Number.isFinite(q)&&q>0?q:0;
  }

  function deleteOperation(operationId){
    const o=state.ops.find(x=>x.id===operationId);
    if(!o){toast("Операция уже удалена");return}
    if(!["consumption","writeoff"].includes(o.type)){toast("Удалять можно только расход или списание");return}
    const item=state.items.find(x=>x.id===o.item_id);
    if(!item){toast("Карточка товара не найдена");return}
    const delta=operationRestoreDelta(o);
    if(!(delta>0)){toast("Не удалось определить количество для возврата");return}
    const unit=item.unit||o.unit||"";
    const el=modal(o.type==="writeoff"?"Удалить списание?":"Удалить расход?",`
      <div class="delete-op-note">
        <b>${esc(itemLabel(item))}</b>
        <p>Операция <strong>−${fmt(o.quantity)} ${esc(o.unit||unit)}</strong> будет удалена.</p>
        <p>На остаток вернётся <strong>+${fmt(delta)} ${esc(unit)}</strong>. Стоимость этой позиции также исчезнет из расчёта питания.</p>
      </div>
      <div class="modal-actions">
        <button class="secondary" id="delete-op-cancel">Отмена</button>
        <button class="danger" id="delete-op-confirm">Удалить и вернуть на остаток</button>
      </div>
    `,true);
    el.querySelector("#delete-op-cancel").onclick=()=>el.remove();
    el.querySelector("#delete-op-confirm").onclick=async()=>{
      const btn=el.querySelector("#delete-op-confirm");btn.disabled=true;
      try{
        let queue=getQueue();
        queue=queue.filter(t=>!(t.kind==="operation"&&t.id===o.id)&&!(t.kind==="operation_delete"&&t.operation_id===o.id));
        queue.unshift({
          id:`delete:${o.id}`,kind:"operation_delete",operation_id:o.id,
          item_id:o.item_id,item_name:itemLabel(item),quantity:delta,unit,
          deleted_by:state.user,status:"pending",created_at:now()
        });
        item.qty=Number(item.qty||0)+delta;
        item.updated_at=now();
        state.ops=state.ops.filter(x=>x.id!==o.id);
        saveLocal();
        setQueue(queue);
        el.remove();
        render();
        document.dispatchEvent(new CustomEvent("kambuz-operation-deleted",{detail:{operationId:o.id,itemId:o.item_id}}));
        toast(window.CREWSTOCK_OFFLINE.isOnline()?`Удалено · возвращено ${fmt(delta)} ${unit}`:`Удалено офлайн · возвращено ${fmt(delta)} ${unit}`);
        scheduleSync();
      }catch(err){
        console.error(err);btn.disabled=false;toast("Не удалось удалить операцию");
      }
    };
  }

  async function forceUpdateApp(){
    if(!window.CREWSTOCK_OFFLINE.isOnline()){toast("Для обновления нужен интернет");return}
    toast("Загружаю новую версию…");
    try{
      if(!("serviceWorker" in navigator)){location.reload();return}
      const reg=await navigator.serviceWorker.getRegistration("./");
      if(reg){
        await reg.update();
        const candidate=reg.waiting||reg.installing;
        if(candidate&&candidate.state!=="installed"&&candidate.state!=="activated"){
          await new Promise(resolve=>{
            const done=()=>{if(["installed","activated","redundant"].includes(candidate.state))resolve()};
            candidate.addEventListener("statechange",done);
            setTimeout(resolve,45000);
          });
        }
        if(candidate?.state==="installing"){toast("Обновление ещё загружается. Старые данные сохранены.");return}
        if(candidate?.state==="redundant"){toast("Новая сборка не загрузилась полностью. Старая сохранена.");return}
        const waiting=reg.waiting||(candidate?.state==="installed"?candidate:null);
        if(waiting){
          const changed=new Promise(resolve=>{
            navigator.serviceWorker.addEventListener("controllerchange",resolve,{once:true});
            setTimeout(resolve,4000);
          });
          waiting.postMessage({type:"SKIP_WAITING"});
          await changed;
        }
      }
      location.reload();
    }catch(e){
      console.error(e);
      toast("Не удалось обновить — попробуй ещё раз при устойчивой связи");
    }
  }

  function stockFilterModal(){
    const f=state.stockFilters;
    const groups=STOCK_GROUPS.map(g=>`<div class="stock-filter-group"><label class="check-row"><input type="checkbox" data-filter-group="${g.id}" ${f.groups.includes(g.id)?"checked":""}><b>${esc(g.label)}</b></label><button type="button" class="sub-toggle" data-sub-toggle="${g.id}">Подгруппы ▾</button><div class="subgroup-list" data-sub-list="${g.id}" hidden>${(g.subs||[]).map(s=>`<label class="check-row small"><input type="checkbox" data-filter-sub="${esc(s)}" ${f.subgroups.includes(s)?"checked":""}>${esc(s)}</label>`).join("")||'<small>Для этой группы подгрупп нет</small>'}</div></div>`).join("");
    const el=modal("Фильтр склада",`<div class="filter-section"><h3>Группы товаров</h3><p class="filter-help">Можно выбрать несколько групп и отдельных подгрупп.</p><div class="stock-filter-groups">${groups}</div></div><div class="filter-section"><h3>Остаток</h3><div class="stock-modes">${[["all","Все"],["zero","Только нулевые"],["available","Есть в наличии"],["low","Ниже минимума"],["above-min","Выше минимума"]].map(([v,l])=>`<label class="radio-chip"><input type="radio" name="stockMode" value="${v}" ${f.stockMode===v?"checked":""}><span>${l}</span></label>`).join("")}</div><div class="row"><div class="field"><label>Количество от</label><input id="qty-from" inputmode="decimal" value="${esc(f.qtyFrom)}" placeholder="0"></div><div class="field"><label>Количество до</label><input id="qty-to" inputmode="decimal" value="${esc(f.qtyTo)}" placeholder="Без ограничения"></div></div></div><div class="modal-actions"><button class="secondary" id="filter-clear">Сбросить</button><button class="primary" id="filter-apply">Показать товары</button></div>`,true);
    el.querySelectorAll("[data-sub-toggle]").forEach(b=>b.onclick=()=>{const box=el.querySelector(`[data-sub-list="${b.dataset.subToggle}"]`);box.hidden=!box.hidden;b.textContent=box.hidden?"Подгруппы ▾":"Подгруппы ▴"});
    el.querySelector("#filter-clear").onclick=()=>{state.stockFilters=defaultStockFilters();saveStockFilters();el.remove();render()};
    el.querySelector("#filter-apply").onclick=()=>{
      state.stockFilters={groups:[...el.querySelectorAll("[data-filter-group]:checked")].map(x=>x.dataset.filterGroup),subgroups:[...el.querySelectorAll("[data-filter-sub]:checked")].map(x=>x.dataset.filterSub),stockMode:el.querySelector('input[name="stockMode"]:checked')?.value||"all",qtyFrom:el.querySelector("#qty-from").value.trim().replace(",","."),qtyTo:el.querySelector("#qty-to").value.trim().replace(",",".")};
      saveStockFilters();el.remove();render();
    };
  }
  function stockSortModal(){
    const options=[["name-asc","По алфавиту: А → Я"],["name-desc","По алфавиту: Я → А"],["qty-asc","По количеству: меньше → больше"],["qty-desc","По количеству: больше → меньше"],["zero-first","Сначала нулевые"],["low-first","Сначала ниже минимума"]];
    const el=modal("Сортировка",`<div class="sort-options">${options.map(([v,l])=>`<button class="sort-option ${state.stockSort===v?"selected":""}" data-sort-value="${v}"><span>${l}</span><b>${state.stockSort===v?"✓":""}</b></button>`).join("")}</div>`);
    el.querySelectorAll("[data-sort-value]").forEach(b=>b.onclick=()=>{state.stockSort=b.dataset.sortValue;saveStockFilters();el.remove();render()});
  }

  function syncPanel(){
    const queue=getQueue();
    const clean=window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_last_clean_sync");const last=clean?new Date(clean).toLocaleString("ru-RU"):"не подтверждена в версии 4.1";
    const rows=queue.map(o=>{const isItem=o.kind==="item_upsert",isDelete=o.kind==="operation_delete";const bad=o.status==="error";const descr=isItem?"Создание/обновление товара":isDelete?`Удаление расхода · возврат ${fmt(o.quantity)} ${esc(o.unit||"")}`:`${esc(labelType(o.type))} · ${fmt(o.quantity)} ${esc(o.unit||"")}`;return `<div class="sync-queue-row ${bad?"queue-error":""}"><div><b>${esc(o.item_name||"Товар")}</b><small>${descr}${bad?` · ${esc(o.error||"Ошибка")}`:""}</small></div><span>${bad?"!":"◷"}</span></div>`}).join("");
    const el=modal("Синхронизация",`<div class="sync-panel-state ${syncClass()}"><b>${esc(state.sync)}</b><small>${state.syncError?esc(state.syncError):`Последняя полная синхронизация: ${esc(last)}`}</small></div><div class="compact-title"><b>В очереди: ${queue.length}</b></div><div class="sync-queue">${rows||'<div class="empty small">Очередь пуста</div>'}</div><button class="secondary full" id="voyage-settings">Режим «В рейсе» / подготовка к офлайн</button><button class="primary full" id="sync-now" ${!window.CREWSTOCK_OFFLINE.isOnline()?'disabled':''}>Синхронизировать сейчас</button>`);
    el.querySelector("#voyage-settings").onclick=()=>{el.remove();window.CREWSTOCK_OFFLINE.openPreparation()};
    el.querySelector("#sync-now").onclick=async()=>{if(state.connecting||state.syncing){toast("Синхронизация уже выполняется");return}autoSync.cancel();const b=el.querySelector("#sync-now");b.disabled=true;try{await connectCloudAndSync();el.remove();toast(state.syncError?"Данные сохранены локально. Проверь связь.":getQueue().length?"Есть неотправленные задачи — проверь очередь":"Синхронизация завершена")}finally{b.disabled=false}};
  }

  function modal(title,body,wide=false){
    const el=document.createElement("div");
    el.className="modal-backdrop";
    el.innerHTML=`<div class="modal ${wide?"wide":""}" role="dialog" aria-modal="true"><div class="modal-head"><h3>${esc(title)}</h3><button class="close" type="button" aria-label="Закрыть">✕</button></div><div class="modal-scroll">${body}</div></div>`;
    document.body.appendChild(el);
    const close=()=>el.remove();
    el.querySelector(".close").onclick=close;
    el.onclick=e=>{if(e.target===el)close()};
    return el;
  }

  function itemForm(item){
    const isEdit=Boolean(item?.id);
    const el=modal(isEdit?"Изменить товар":"Новый товар",`<form class="form" id="item-form">
      <div class="field"><label>Название</label><input name="name" required value="${esc(item?.name||"")}"></div>
      <div class="field"><label>Бренд</label><input name="brand" value="${esc(item?.brand||"")}"></div>
      <div class="row"><div class="field"><label>Категория</label><select name="category">${CATEGORIES.map(c=>`<option ${item?.category===c?"selected":""}>${c}</option>`).join("")}</select></div><div class="field"><label>Подкатегория</label><input name="subcategory" value="${esc(item?.subcategory||"")}"></div></div>
      <div class="row"><div class="field"><label>Фасовка</label><input name="volume" type="number" step="0.001" value="${esc(item?.volume??item?.weight??"")}"></div><div class="field"><label>Ед. фасовки</label><input name="package_unit" placeholder="мл, г, шт." value="${esc(item?.package_unit||"")}"></div></div>
      <div class="row"><div class="field"><label>Учитывать в</label><select name="unit">${UNITS.map(u=>`<option ${item?.unit===u?"selected":""}>${u}</option>`).join("")}</select></div><div class="field"><label>Минимум</label><input name="min_qty" type="number" step="0.001" value="${esc(item?.min_qty??0)}"></div></div>
      <div class="field"><label>Место хранения</label><input name="location" value="${esc(item?.location||"Основной склад")}"></div>
      <div class="field"><label>Примечание</label><textarea name="notes">${esc(item?.notes||"")}</textarea></div>
      <button class="primary" type="submit">Сохранить</button>
    </form>`);
    el.querySelector("form").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const payload={name:f.name.trim(),brand:f.brand.trim()||null,barcode:item?.barcode||null,category:f.category,subcategory:f.subcategory.trim()||null,volume:f.volume?Number(f.volume):null,package_unit:f.package_unit.trim()||null,unit:f.unit,min_qty:Number(f.min_qty||0),location:f.location.trim()||"Основной склад",notes:f.notes.trim()||null,updated_at:now()};
      try{
        const current=isEdit?state.items.find(x=>x.id===item.id):null;
        if(isEdit&&!current)throw Error("Карточка больше не существует");
        const saved={...(current||{id:uid(),qty:0}),...payload};
        commitCatalogue(isEdit?state.items.map(x=>x.id===saved.id?saved:x):[...state.items,saved],[saved]);el.remove();toast("Товар сохранён на устройстве");
      }catch(err){console.error(err);toast("Не удалось сохранить товар")}
    };
  }

  function openItem(id){
    const i=state.items.find(x=>x.id===id);if(!i)return;
    const itemOps=state.ops.filter(o=>o.item_id===i.id).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
    const today=localDateKey();
    const usedToday=itemOps.filter(o=>o.type==="consumption"&&localDateKey(o.created_at)===today).reduce((sum,o)=>sum+Number(o.quantity||0),0);
    const lastReceipt=itemOps.find(o=>o.type==="receipt"),lastUse=itemOps.find(o=>o.type==="consumption");
    const history=itemOps.slice(0,8).map(o=>`<div class="mini-history"><span><b>${labelType(o.type)}</b><small>${new Date(o.created_at).toLocaleString("ru-RU")} · ${esc(o.user_name||"Пользователь")}</small></span><strong>${sign(o.type)}${fmt(o.quantity)} ${esc(o.unit||i.unit)}</strong></div>`).join("")||'<div class="empty small">По товару ещё нет операций</div>';
    const pending=pendingForItem(i.id),rv=reportAmountFromStock(i);
    const low=Number(i.qty)<=Number(i.min_qty||0);
    const stockLabel=Number(i.qty)<0?"Расхождение остатка":Number(i.qty)===0?"Нет в наличии":low?"Низкий остаток":"В наличии";
    const stockClass=Number(i.qty)<=0?"out":low?"low":"ok";
    const reportHint=rv?`<div class="product-report-chip">IMO / сводка · <b>${fmt(rv.kg??rv.l)} ${rv.kg!=null?"кг":"л"}</b></div>`:"";
    const el=modal(itemLabel(i),`<div class="detail-card product-detail-card">
      <div class="product-card-top">
        <div class="product-avatar">${esc((i.brand||i.name||"?").slice(0,1).toUpperCase())}</div>
        <div class="product-card-title"><span>${esc(i.category||"Товар")}${i.subcategory?` · ${esc(i.subcategory)}`:""}</span><b>${esc(itemLabel(i))}</b></div>
        <span class="product-stock-pill ${stockClass}">${stockLabel}</span>
      </div>
      <div class="product-balance">
        <small>Текущий остаток</small>
        <div class="big-qty ${pending?"pending-qty":""}">${fmt(i.qty)} <span>${esc(i.unit)}</span>${pending?'<span class="pending-clock big">◷</span>':""}</div>
        <div class="product-balance-meta"><span>Минимум: <b>${fmt(i.min_qty||0)} ${esc(i.unit)}</b></span><span>${esc(i.location||"Основной склад")}</span></div>
      </div>
      ${Number(i.qty)<0?'<div class="error-box">Исторический отрицательный остаток. Проверь фактическое количество через «Остаток». Новый расход недоступен до исправления.</div>':""}
       ${reportHint}
      ${pending?'<div class="detail-pending">◷ Изменение сохранено на телефоне и ожидает синхронизации</div>':""}
      <div class="detail-grid product-detail-grid">
        <div><small>Расход сегодня</small><b>${fmt(usedToday)} ${esc(i.unit)}</b></div>
        <div><small>Фасовка</small><b>${packLabel(i)||"—"}</b></div>
        <div><small>Последний расход</small><b>${lastUse?new Date(lastUse.created_at).toLocaleDateString("ru-RU"):"—"}</b></div>
        <div><small>Последнее поступление</small><b>${lastReceipt?new Date(lastReceipt.created_at).toLocaleDateString("ru-RU"):"—"}</b></div>
      </div>
    </div>
    <div class="detail-actions product-actions">
      <button class="consumption" data-op="consumption"><span>−</span>Расход</button>
      <button class="receipt" data-op="receipt"><span>＋</span>Приход</button>
      <button class="writeoff" data-op="writeoff"><span>×</span>Списание</button>
      <button class="secondary" data-op="adjustment"><span>≡</span>Остаток</button>
    </div>
    ${["Химия","Хозтовары","Посуда","Инвентарь"].includes(i.category)?'<div class="cs41-buttons"><button class="secondary compact" data-cs43-link>Привязать IMPA</button><button class="secondary compact" data-cs43-issue>Выдать в каюту</button></div>':""}
    ${["Продукты","Химия"].includes(i.category)?'<button class="secondary full" data-cs44-lots>Партии и сроки годности</button>':""}
    ${["Хозтовары","Посуда","Инвентарь"].includes(i.category)?'<button class="secondary full" data-cs44-loans>Временная выдача / возврат</button>':""}
    <h3>Последние операции</h3><div>${history}</div>
    <button class="secondary full product-edit-button" data-edit-item>Изменить товар</button>`);
    el.querySelectorAll("[data-op]").forEach(b=>b.onclick=()=>singleOperation(i,b.dataset.op));
    el.querySelector("[data-edit-item]").onclick=()=>{el.remove();itemForm(i)};
    const link=el.querySelector("[data-cs43-link]"),issue=el.querySelector("[data-cs43-issue]");
    if(link)link.onclick=()=>{el.remove();window.CREWSTOCK_STORES.openLink(i.id)};
    if(issue)issue.onclick=()=>{el.remove();window.CREWSTOCK_STORES.openIssue(i.id)};
    const lot=el.querySelector("[data-cs44-lots]"),loan=el.querySelector("[data-cs44-loans]");
    if(lot)lot.onclick=()=>{el.remove();window.CREWSTOCK_ASSETS.openLots(i.id)};
    if(loan)loan.onclick=()=>{el.remove();window.CREWSTOCK_ASSETS.openLoans(i.id)};
  }

  function openBasket(type){
    state.basket={type,lines:[]};
    const title=type==="consumption"?"Быстрый расход":"Массовое поступление";
    const el=modal(title,`<div class="basket-tools"><div class="search basket-search"><input id="basket-search" placeholder="Название товара"></div><div id="basket-results" class="search-results"></div></div><div id="basket-lines"></div><div class="basket-footer"><div><small>Позиций</small><b id="basket-count">0</b><small id="basket-cost"></small></div><button class="primary" id="basket-save" disabled>${type==="consumption"?"Списать всё":"Принять всё"}</button></div>`,true);
    const input=el.querySelector("#basket-search"),results=el.querySelector("#basket-results");
    const drawResults=()=>{const q=input.value.trim().toLowerCase();if(!q){results.innerHTML="";return}const list=state.items.filter(i=>itemLabel(i).toLowerCase().includes(q)).slice(0,8);results.innerHTML=list.map(i=>`<button data-add="${i.id}"><span>${esc(itemLabel(i))}</span><b>${fmt(i.qty)} ${esc(i.unit)}</b></button>`).join("")||'<div class="empty small">Не найдено</div>';results.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{addBasketLine(b.dataset.add);input.value="";results.innerHTML="";drawBasket(el)})};
    input.oninput=drawResults;
    el.querySelector("#basket-save").onclick=()=>commitBasket(el);
    setTimeout(()=>input.focus(),100);
  }
  function addBasketLine(id){const found=state.basket.lines.find(x=>x.item_id===id);if(found)found.quantity+=1;else state.basket.lines.push({item_id:id,quantity:1})}
  function drawBasket(el){
    const box=el.querySelector("#basket-lines");box.innerHTML=state.basket.lines.length?`<div class="basket-list">${state.basket.lines.map((l,n)=>{const i=state.items.find(x=>x.id===l.item_id);return `<div class="basket-line"><div><b>${esc(itemLabel(i))}</b><small>Остаток: ${fmt(i.qty)} ${esc(i.unit)}</small></div><div class="stepper"><button data-minus="${n}">−</button><input data-qty="${n}" type="number" min="0.001" step="0.001" value="${l.quantity}"><button data-plus="${n}">＋</button></div><button class="remove" data-remove="${n}">✕</button></div>`}).join("")}</div>`:'<div class="empty">Добавь товары через поиск</div>';
    box.querySelectorAll("[data-minus]").forEach(b=>b.onclick=()=>{const l=state.basket.lines[+b.dataset.minus];l.quantity=Math.max(.001,Number(l.quantity)-1);drawBasket(el)});
    box.querySelectorAll("[data-plus]").forEach(b=>b.onclick=()=>{state.basket.lines[+b.dataset.plus].quantity=Number(state.basket.lines[+b.dataset.plus].quantity)+1;drawBasket(el)});
    box.querySelectorAll("[data-qty]").forEach(inp=>inp.onchange=()=>{state.basket.lines[+inp.dataset.qty].quantity=Math.max(.001,Number(inp.value)||1);drawBasket(el)});
    box.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{state.basket.lines.splice(+b.dataset.remove,1);drawBasket(el)});
    if(state.basket.type==="consumption"){const quotes=state.basket.lines.map(l=>window.CREWSTOCK_COST.quote(state.items.find(i=>i.id===l.item_id),l.quantity,now()));const known=quotes.filter(q=>q.cost_total_rub!=null);el.querySelector("#basket-cost").textContent=!quotes.length?"":!known.length?"Нет цены":(known.reduce((s,q)=>s+Math.round(q.cost_total_rub*100),0)/100).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})+" ₽"+(known.length<quotes.length?" + ?":"")+" · локально"}
    el.querySelector("#basket-count").textContent=state.basket.lines.length;el.querySelector("#basket-save").disabled=!state.basket.lines.length;
  }
  async function commitBasket(el){
    const type=state.basket.type;const lines=state.basket.lines;
    for(const line of lines){const i=state.items.find(x=>x.id===line.item_id);if(type==="consumption"&&Number(line.quantity)>Number(i.qty)){toast(`Недостаточно: ${itemLabel(i)}`);return}}
    try{for(const line of lines){const i=state.items.find(x=>x.id===line.item_id);const prev=Number(i.qty),delta=Number(line.quantity),next=type==="receipt"?prev+delta:prev-delta;await persistOperation(i,type,delta,prev,next)}el.remove();await reload();toast(type==="receipt"?"Поступление сохранено":"Расход сохранён")}catch(err){console.error(err);toast("Не удалось сохранить операцию")}
  }

  function singleOperation(i,type){
    const isAdjustment=type==="adjustment";
    const one=reportAmountFromStock({...i,qty:1});
    const hint=packLabel(i)?`<div class="conversion-preview active">Складской учёт: ${esc(i.unit)} · фасовка: ${packLabel(i)}${one?` · 1 ${esc(i.unit)} = ${fmt(one.kg??one.l)} ${one.kg!=null?"кг":"л"} в отчёте`:""}</div>`:"";
    const el=modal(isAdjustment?"Исправить остаток":labelType(type),`<form class="form"><div class="field"><label>Товар</label><input disabled value="${esc(itemLabel(i))}"></div><div class="field"><label>${isAdjustment?`Фактический остаток в ${esc(i.unit)}`:`Количество в ${esc(i.unit)}`}</label><input name="quantity" type="number" inputmode="decimal" min="0" step="0.001" value="${isAdjustment?esc(i.qty):""}" required></div>${hint}${type==="writeoff"?`<div class="field"><label>Причина</label><select name="reason">${WRITE_OFF_REASONS.map(r=>`<option>${r}</option>`).join("")}</select></div>`:""}${isAdjustment?"":`<div class="field"><label>Комментарий</label><input name="comment"></div>`}<button class="primary" type="submit">Сохранить количество</button></form>`);
    const input=el.querySelector('[name="quantity"]');if(["consumption","writeoff"].includes(type)){const cost=document.createElement("div");cost.className="conversion-preview active";const show=()=>{cost.textContent=input.value&&Number(input.value)>0?window.CREWSTOCK_COST.label(window.CREWSTOCK_COST.quote(state.items.find(x=>x.id===i.id),input.value,now())):"Стоимость в ₽ после ввода количества"};input.parentElement.after(cost);input.addEventListener("input",show);show()}setTimeout(()=>{input.focus();input.select()},80);
    el.querySelector("form").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const q=Number(f.quantity||0);if(!Number.isFinite(q)||q<0||(!isAdjustment&&q<=0)){toast("Укажи количество");return}const prev=Number(i.qty);let next=prev;if(type==="receipt")next=prev+q;else if(type==="adjustment")next=q;else next=prev-q;if(next<0){toast(`Недостаточный остаток: доступно ${fmt(prev)} ${i.unit}`);return}try{await persistOperation(i,type,type==="adjustment"?Math.abs(next-prev):q,prev,next,f.reason||null,f.comment||null);el.remove();await reload();toast("Операция сохранена")}catch(err){console.error(err);toast("Ошибка операции")}};
  }
  async function persistOperation(i,type,quantity,previous_qty,new_qty,reason=null,comment=null,stamp=now()){
    const current=state.items.find(x=>x.id===i.id);
    if(!current||current.unit!==i.unit||Number(current.qty)!==Number(previous_qty)||!Number.isFinite(new_qty)||new_qty<0)throw Error("Остаток изменился. Открой карточку заново.");
    const op=window.CREWSTOCK_COST.attach({id:uid(),item_id:i.id,item_name:itemLabel(i),type,quantity,reason,comment,user_name:state.user,unit:i.unit,previous_qty,new_qty,target_qty:type==="adjustment"?new_qty:null,created_at:stamp,pending:hasCloudConfig},current);
    const queue=getQueue();if(hasCloudConfig)queue.push({...op,kind:"operation",status:"pending"});
    const nextItems=state.items.map(x=>x.id===i.id?{...x,qty:new_qty}:x),nextOps=[op,...state.ops];
    const values={[STORAGE.queue]:JSON.stringify(queue),[STORAGE.items]:JSON.stringify(nextItems),[STORAGE.ops]:JSON.stringify(nextOps)};
    window.CREWSTOCK_RECOVERY_CORE.writeBatch(window.KAMBUZ_CONTRACTS.storage,values);
    i.qty=new_qty;state.items=nextItems;state.ops=nextOps;
    updateSyncLabel();scheduleSync();return {queued:hasCloudConfig};
  }

  function inventory(){
    const el=modal("Инвентаризация",`<div class="inventory-list">${state.items.map(i=>`<div class="inventory-row"><div><b>${esc(itemLabel(i))}</b><small>${fmt(i.qty)} ${esc(i.unit)} по базе</small></div><input data-inv="${i.id}" type="number" step="0.001" value="${i.qty}"></div>`).join("")||'<div class="empty">Каталог пуст</div>'}</div><button class="primary full" id="save-inventory">Сохранить расхождения</button>`,true);
    el.querySelector("#save-inventory").onclick=async()=>{const changes=[...el.querySelectorAll("[data-inv]")].map(inp=>({i:state.items.find(x=>x.id===inp.dataset.inv),next:Number(inp.value)})).filter(x=>x.next!==Number(x.i.qty));try{for(const x of changes)await persistOperation(x.i,"adjustment",Math.abs(x.next-Number(x.i.qty)),Number(x.i.qty),x.next,null,"Инвентаризация");el.remove();await reload();toast(`Сохранено изменений: ${changes.length}`)}catch(e){console.error(e);toast("Ошибка инвентаризации")}};
  }

  function profile(){
    if(window.KAMBUZ_AUTH?.openAccount){window.KAMBUZ_AUTH.openAccount();return}
    const el=modal("Пользователь",`<form class="form"><div class="field"><label>Имя в истории</label><input name="user" value="${esc(state.user)}"></div><button class="primary">Сохранить</button></form>`);
    el.querySelector("form").onsubmit=e=>{e.preventDefault();state.user=new FormData(e.target).get("user").trim()||"Пользователь";window.KAMBUZ_CONTRACTS.storage.setItem("kambuz_user",state.user);el.remove();render();toast("Пользователь изменён")};
  }

  function importJson(){
    const el=modal("Импорт каталога",`<div class="import-box"><div class="drop-zone"><div class="drop-icon">📥</div><b>Выбери JSON-файл</b><small>Поддерживаются файлы каталога «CrewStock» и обычные массивы товаров. Совпадения по штрихкоду обновятся, новые позиции добавятся с нулевым остатком.</small><input id="json-file" type="file" accept="application/json,.json"></div><div id="import-preview"></div></div>`);
    const inp=el.querySelector("#json-file"),preview=el.querySelector("#import-preview");
    inp.onchange=async()=>{
      const file=inp.files?.[0];if(!file)return;
      try{
        const raw=JSON.parse(await file.text());
        const products = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.products)
            ? raw.products
            : Array.isArray(raw?.items)
              ? raw.items
              : null;
        if(!products)throw new Error("Не найден массив products/items или корневой массив");
        const normalized=products.map(normalizeImport).filter(x=>x.name);
        if(!normalized.length)throw new Error("В файле нет подходящих товаров");
        const seen=new Set();
        const duplicateInFile=normalized.filter(x=>x.barcode&&(seen.has(x.barcode)||!seen.add(x.barcode))).length;
        const updates=normalized.filter(x=>x.barcode&&state.items.some(i=>i.barcode===x.barcode)).length;
        const withoutBarcode=normalized.filter(x=>!x.barcode).length;
        preview.innerHTML=`<div class="import-summary"><div><b>${normalized.length}</b><small>товаров</small></div><div><b>${updates}</b><small>обновятся</small></div><div><b>${normalized.length-updates}</b><small>добавятся</small></div></div>${withoutBarcode?`<div class="import-note">Без штрихкода: ${withoutBarcode}. Такие позиции будут сопоставляться по названию и бренду.</div>`:""}${duplicateInFile?`<div class="error-box">Внутри файла повторяются штрихкоды: ${duplicateInFile}</div>`:""}<button class="primary full" id="confirm-import">Импортировать ${normalized.length} товаров</button>`;
        preview.querySelector("#confirm-import").onclick=()=>runImport(normalized,el);
      }catch(e){preview.innerHTML=`<div class="error-box">Не удалось прочитать файл: ${esc(e.message)}</div>`}
    }
  }
  function normalizeImport(x){
    const cat=x.category==="Бытовая химия"?"Химия":["Бумажная продукция","Гигиена"].includes(x.category)?"Хозтовары":(CATEGORIES.includes(x.category)?x.category:"Хозтовары");
    const volume=x.packageQuantity??x.volume??x.weight??null;
    const packageUnit=x.packageUnit??x.package_unit??(x.volume!=null?"мл":x.weight!=null?"г":null);
    const noteParts=[x.notes,x.status&&x.status!=="confirmed"?`Статус каталога: ${x.status}`:null,x.originalName?`Оригинальное название: ${x.originalName}`:null].filter(Boolean);
    return {barcode:normalizeBarcode(x.barcode)||null,brand:String(x.brand||"").trim()||null,name:String(x.name||"").trim(),category:cat,subcategory:String(x.subcategory||"").trim()||null,volume:volume!=null&&volume!==""?Number(volume):null,package_unit:String(packageUnit||"").trim()||null,unit:String(x.unit||x.stockUnit||x.stock_unit||guessStockUnit(x,cat)),min_qty:Number(x.minQty??x.min_qty??0),location:String(x.location||"Основной склад"),notes:noteParts.join(" · ")||null,updated_at:now()};
  }
  function guessStockUnit(x,cat){if(cat==="Химия")return "бут.";if(String(x.subcategory||"").toLowerCase().includes("бумаг"))return "рулон";return "шт."}
  async function runImport(rows,el){
    try{
      let added=0,updated=0,skipped=0;
      const processed=new Set(),items=state.items.map(i=>({...i})),changed=[];
      for(const row of rows){
        const key=row.barcode?"b:"+row.barcode:"n:"+(row.brand||"").toLowerCase()+"|"+row.name.toLowerCase();
        if(processed.has(key)){skipped++;continue}processed.add(key);
        const existing=row.barcode?items.find(i=>i.barcode===row.barcode):items.find(i=>(i.brand||"").toLowerCase()===(row.brand||"").toLowerCase()&&String(i.name||"").toLowerCase()===row.name.toLowerCase());
        if(existing){Object.assign(existing,row);changed.push(existing);updated++}
        else{const item={id:uid(),qty:0,...row};items.push(item);changed.push(item);added++}
      }
      commitCatalogue(items,changed);el.remove();toast("Добавлено "+added+", обновлено "+updated+(skipped?", пропущено дублей "+skipped:"")+" · сохранено локально");
    }catch(e){console.error(e);toast("Ошибка импорта: "+(e.message||"проверь структуру базы"))}
  }
  async function scanBarcode(mode="quick"){
    const el=modal("Сканировать штрихкод",`<div class="scanner"><video id="scanner-video" playsinline muted></video><div class="scan-frame"></div><p id="scan-status">Наведи камеру на штрихкод</p><div class="field"><label>Или введи вручную</label><div class="manual-barcode"><input id="manual-code" inputmode="numeric"><button class="primary" id="manual-find">Найти</button></div></div></div>`);
    const finish=code=>{const normalized=normalizeBarcode(code);if(!normalized){toast("Введи штрихкод");return}stopScanner(el);el.remove();const item=state.items.find(i=>i.barcode===normalized);if(!item){unknownBarcode(normalized,mode);return}if(mode==="search"){state.tab="stock";state.query=item.barcode;render()}else quickScannedItem(item)};
    el.querySelector("#manual-find").onclick=()=>finish(el.querySelector("#manual-code").value);
    await startCameraScanner(el,finish);
  }
  async function scanBarcodeToBasket(parent){
    const el=modal("Добавить сканированием",`<div class="scanner"><video id="scanner-video" playsinline muted></video><div class="scan-frame"></div><p id="scan-status">Сканируй товары подряд — каждый скан добавит 1</p><div class="scan-basket-count">Добавлено: <b id="scan-added">0</b></div><div class="field"><label>Или введи штрихкод</label><div class="manual-barcode"><input id="manual-code" inputmode="numeric"><button class="primary" id="manual-find">Добавить</button></div></div><button class="secondary full" id="scan-done">Готово</button></div>`);
    let added=0,lastCode="",lastAt=0;
    const add=code=>{const normalized=normalizeBarcode(code);if(!normalized)return;const t=Date.now();if(normalized===lastCode&&t-lastAt<1500)return;lastCode=normalized;lastAt=t;const item=state.items.find(i=>i.barcode===normalized);if(!item){toast("Неизвестный штрихкод");return}addBasketLine(item.id);drawBasket(parent);added++;el.querySelector("#scan-added").textContent=added;toast(`${itemLabel(item)} добавлен`)};
    el.querySelector("#manual-find").onclick=()=>{add(el.querySelector("#manual-code").value);el.querySelector("#manual-code").value=""};
    el.querySelector("#scan-done").onclick=()=>{stopScanner(el);el.remove()};
    await startCameraScanner(el,add,true);
  }
  async function startCameraScanner(el,onCode,continuous=false){
    try{const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}}});const video=el.querySelector("#scanner-video");video.srcObject=stream;await video.play();el._stream=stream;if("BarcodeDetector" in window){const detector=new BarcodeDetector({formats:["ean_13","ean_8","code_128","upc_a","upc_e"]});let active=true;el._stop=()=>active=false;const tick=async()=>{if(!active||!document.body.contains(el))return;try{const codes=await detector.detect(video);if(codes[0]?.rawValue){onCode(codes[0].rawValue);if(!continuous)return}}catch{}setTimeout(tick,180)};tick()}else el.querySelector("#scan-status").textContent="Автосканер не поддерживается — введи код вручную"}catch(e){el.querySelector("#scan-status").textContent="Камера недоступна — введи код вручную"}
  }
  function quickScannedItem(item){
    const el=modal("Товар найден",`<div class="scan-found"><div class="item-avatar large">${esc((item.brand||item.name||"?").slice(0,1).toUpperCase())}</div><h3>${esc(itemLabel(item))}</h3><p>${esc(item.subcategory||item.category)}${packLabel(item)?` · ${packLabel(item)}`:""}</p><div class="big-qty">${fmt(item.qty)} <span>${esc(item.unit)}</span></div></div><div class="detail-actions"><button class="consumption" data-quick="consumption">− Расход</button><button class="receipt" data-quick="receipt">+ Поступление</button><button class="edit" data-card>Карточка</button><button class="secondary" data-scan-again>Сканировать ещё</button></div>`);
    el.querySelectorAll("[data-quick]").forEach(b=>b.onclick=()=>{const type=b.dataset.quick;el.remove();singleOperation(item,type)});
    el.querySelector("[data-card]").onclick=()=>{el.remove();openItem(item.id)};
    el.querySelector("[data-scan-again]").onclick=()=>{el.remove();scanBarcode("quick")};
  }
  function unknownBarcode(code,mode){
    const el=modal("Товар не найден",`<div class="unknown-code"><div>Штрихкод</div><b>${esc(code)}</b><p>Такого товара ещё нет в каталоге.</p></div><button class="primary full" id="create-unknown">Создать товар</button><button class="secondary full" id="cancel-unknown">Отмена</button>`);
    el.querySelector("#create-unknown").onclick=()=>{el.remove();itemForm({barcode:code,category:"Хозтовары",unit:"шт.",min_qty:0,location:"Основной склад",name:""})};
    el.querySelector("#cancel-unknown").onclick=()=>el.remove();
  }
  function stopScanner(el){el._stop?.();el._stream?.getTracks().forEach(t=>t.stop())}

  function analytics(){
    const days=30,from=Date.now()-days*86400000;const rows=state.ops.filter(o=>o.type==="consumption"&&new Date(o.created_at).getTime()>=from);const map={};for(const o of rows){const i=state.items.find(x=>x.id===o.item_id);const key=o.item_id||o.item_name;(map[key]??={name:i?itemLabel(i):o.item_name||"Товар",unit:i?.unit||o.unit||"",qty:0}).qty+=Number(o.quantity)}const top=Object.values(map).sort((a,b)=>b.qty-a.qty).slice(0,20);
    modal("Аналитика за 30 дней",`<div class="analytics-summary"><div><b>${rows.length}</b><small>операций расхода</small></div><div><b>${top.length}</b><small>товаров использовали</small></div></div><div class="analytics-list">${top.map((x,n)=>`<div><span>${n+1}. ${esc(x.name)}</span><b>${fmt(x.qty)} ${esc(x.unit)}</b></div>`).join("")||'<div class="empty">Пока нет расхода за период</div>'}</div>`);
  }

  const REPORT_GROUPS = [
    {id:"milk",name:"Молоко",unit:"л"},
    {id:"preserves",name:"Консервация",unit:"кг"},
    {id:"grocery",name:"Бакалея",unit:"кг"}
  ];
  function reportText(i){return `${i.name||""} ${i.brand||""} ${i.subcategory||""} ${i.notes||""}`.toLowerCase().replace(/ё/g,"е")}
  function reportGroup(i){
    const t=reportText(i);
    if(/молоко/.test(t)&&!/сгущ|сухое|кокос|миндал|соев/.test(t))return "milk";
    if(/консерв|консерва|лечо|икра кабач|икра из баклаж|шпрот|паштет|оливк|маслин|корнишон|горошек|кукуруз|сайра|горбуш|тунец|фасоль/.test(t))return "preserves";
    if(/круп|греч|рис|булгур|перлов|манн|пшенич|горох колот|макарон|мук|сахар|овсян|мюсли|хлоп|масло раст/.test(t))return "grocery";
    return null;
  }

  function itemReportAmount(i,group){
    const converted=reportAmountFromStock(i);if(!converted)return null;
    if(group==="milk")return converted.l??null;
    if(group==="grocery"&&/масло раст/.test(reportText(i))&&converted.l!=null)return converted.l*0.92;
    return converted.kg??null;
  }
  function unresolvedReportReason(i,group){
    const qty=Number(i.qty||0),unit=String(i.unit||"").trim().toLowerCase().replace(/\.$/,"");
    const volume=Number(i.volume??i.weight??0),packageUnit=String(i.package_unit||"").trim().toLowerCase().replace(/\.$/,"");
    if(!Number.isFinite(qty))return "Некорректный остаток";
    if(["шт","штук","бут","бан","уп","упак","пач","кор","рулон"].includes(unit)){
      if(!volume||volume<=0)return "Не указана фасовка";
      if(!packageUnit)return "Не указана единица фасовки";
      const allowed=group==="milk"?["мл","ml","л","l"]:["г","гр","g","кг","kg","мл","ml","л","l"];
      if(!allowed.includes(packageUnit))return `Неподходящая единица фасовки: ${i.package_unit}`;
      return "Фасовка не распознана";
    }
    if(group==="milk"&&!(["л","l","мл","ml"].includes(unit)))return `Нужны литры или миллилитры, сейчас: ${i.unit||"не указано"}`;
    if(group!=="milk"&&!(["кг","kg","г","гр","g","л","l","мл","ml"].includes(unit)))return `Неподходящая единица учёта: ${i.unit||"не указано"}`;
    return "Не удалось определить способ пересчёта";
  }
  function buildSummaryReport(){
    const totals=Object.fromEntries(REPORT_GROUPS.map(g=>[g.id,0]));
    const details=Object.fromEntries(REPORT_GROUPS.map(g=>[g.id,[]]));
    const unresolved=[];
    for(const i of state.items){
      const group=reportGroup(i);if(!group)continue;
      const amount=itemReportAmount(i,group);
      if(amount==null){unresolved.push({item:i,group,reason:unresolvedReportReason(i,group)});continue}
      totals[group]+=amount;details[group].push({item:i,amount});
    }
    return {totals,details,unresolved};
  }
  function showUnresolvedReportItems(rows){
    const body=rows.map(x=>{const g=REPORT_GROUPS.find(y=>y.id===x.group);return `<div class="report-problem-row"><div><b>${esc(itemLabel(x.item))}</b><small>${esc(g?.name||"")} · Остаток: ${fmt(x.item.qty)} ${esc(x.item.unit||"")}${packLabel(x.item)?` · Фасовка: ${esc(packLabel(x.item))}`:""}</small><em>${esc(x.reason)}</em></div><button class="secondary report-fix-btn" data-fix-report-item="${x.item.id}">Исправить</button></div>`}).join("");
    const problemModal=modal("Что нужно исправить",`<div class="report-problem-hint">Нажми «Исправить» у товара, укажи фасовку и её единицу, затем снова открой отчёт.</div><div class="report-problem-list">${body}</div>`);
    problemModal.querySelectorAll("[data-fix-report-item]").forEach(b=>b.onclick=()=>{const item=state.items.find(i=>i.id===b.dataset.fixReportItem);if(!item)return;problemModal.remove();itemForm(item)});
  }
  function summaryReport(){
    if(window.KAMBUZ_IMO_REPORT?.open){window.KAMBUZ_IMO_REPORT.open();return}
    toast("IMO / FAL отчёт пока недоступен — обнови CrewStock");
  }

  function periodBounds(kind){
    const end=new Date();end.setHours(23,59,59,999);
    const days=kind==="week"?7:30;
    const start=new Date(end);start.setDate(start.getDate()-(days-1));start.setHours(0,0,0,0);
    return {kind,days,start,end,label:kind==="week"?"За 7 дней":"За 30 дней"};
  }
  function reportDate(d){return d.toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric"})}
  function reportFileDate(d=new Date()){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
  function periodReportData(kind){
    const p=periodBounds(kind);
    const ops=state.ops.filter(o=>{const t=new Date(o.created_at).getTime();return Number.isFinite(t)&&t>=p.start.getTime()&&t<=p.end.getTime()}).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
    const byItem=new Map();
    let cost=0,missingCost=0;
    const counts={receipt:0,consumption:0,writeoff:0,adjustment:0};
    for(const o of ops){
      const item=state.items.find(i=>i.id===o.item_id);
      const key=o.item_id||`${o.item_name||"Товар"}|${o.unit||""}`;
      if(!byItem.has(key))byItem.set(key,{name:item?itemLabel(item):(o.item_name||"Товар"),unit:o.unit||item?.unit||"",receipt:0,consumption:0,writeoff:0,adjustment:0,ops:0});
      const row=byItem.get(key),q=Number(o.quantity||0);
      if(o.type in counts){counts[o.type]++;row[o.type]+=q}
      row.ops++;
      if(["consumption","writeoff"].includes(o.type)){
        if(o.cost_total_rub==null)missingCost++;
        else cost+=Number(o.cost_total_rub||0);
      }
    }
    const items=[...byItem.values()].sort((a,b)=>a.name.localeCompare(b.name,"ru"));
    return {...p,ops,items,counts,cost,missingCost};
  }
  function periodReportName(d){
    return `CrewStock · ${d.label.toLowerCase()} · ${reportDate(d.start)} — ${reportDate(d.end)}`;
  }
  function periodReportTableRows(d){
    return d.items.map((x,n)=>[
      String(n+1),x.name,x.unit||"—",
      x.receipt?fmt(x.receipt):"—",
      x.consumption?fmt(x.consumption):"—",
      x.writeoff?fmt(x.writeoff):"—",
      x.adjustment?fmt(x.adjustment):"—"
    ]);
  }
  function periodReports(){
    const week=periodReportData("week"),month=periodReportData("month");
    const card=d=>`<div class="period-report-card">
      <div class="period-report-head"><div><span>${d.label}</span><b>${reportDate(d.start)} — ${reportDate(d.end)}</b></div><strong>${d.ops.length}</strong></div>
      <div class="period-report-meta"><span>Приход: <b>${d.counts.receipt}</b></span><span>Расход: <b>${d.counts.consumption}</b></span><span>Списание: <b>${d.counts.writeoff}</b></span></div>
      <div class="period-report-actions">
        <button class="secondary" data-period-preview="${d.kind}">Открыть</button>
        <button class="primary" data-period-pdf="${d.kind}">Скачать PDF</button>
        <button class="secondary" data-period-doc="${d.kind}">Скачать DOC</button>
      </div>
    </div>`;
    const el=modal("Отчёты за период",`<div class="period-report-intro">Отчёт по движению запасов: приход, расход, списание и корректировки. PDF и DOC формируются прямо из данных CrewStock.</div>${card(week)}${card(month)}`,true);
    el.querySelectorAll("[data-period-preview]").forEach(b=>b.onclick=()=>previewPeriodReport(b.dataset.periodPreview));
    el.querySelectorAll("[data-period-pdf]").forEach(b=>b.onclick=()=>downloadPeriodPdf(b.dataset.periodPdf,b));
    el.querySelectorAll("[data-period-doc]").forEach(b=>b.onclick=()=>downloadPeriodDoc(b.dataset.periodDoc));
  }
  function previewPeriodReport(kind){
    const d=periodReportData(kind);
    const rows=d.items.map(x=>`<div class="period-preview-row"><div><b>${esc(x.name)}</b><small>${esc(x.unit||"")} · ${x.ops} операций</small></div><div><span class="in">+${fmt(x.receipt)}</span><span class="out">−${fmt(x.consumption)}</span><span class="write">×${fmt(x.writeoff)}</span></div></div>`).join("")||'<div class="empty">За период операций нет</div>';
    modal(periodReportName(d),`<div class="period-preview-kpis"><div><small>Приход</small><b>${d.counts.receipt}</b></div><div><small>Расход</small><b>${d.counts.consumption}</b></div><div><small>Списания</small><b>${d.counts.writeoff}</b></div><div><small>Стоимость</small><b>${moneyReport(d.cost)}</b></div></div>${d.missingCost?`<div class="report-warning static"><span><b>Без цены: ${d.missingCost}</b><small>Стоимость периода рассчитана не полностью.</small></span></div>`:""}<div class="period-preview-list">${rows}</div>`,true);
  }
  function moneyReport(n){return Number(n||0).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})+" ₽"}
  function periodReportHtml(d){
    const opRows=d.ops.map((o,n)=>{const item=state.items.find(i=>i.id===o.item_id);return `<tr><td>${n+1}</td><td>${new Date(o.created_at).toLocaleString("ru-RU")}</td><td>${esc(labelType(o.type))}</td><td>${esc(item?itemLabel(item):(o.item_name||"Товар"))}</td><td>${fmt(o.quantity)} ${esc(o.unit||item?.unit||"")}</td><td>${esc(o.user_name||"")}</td><td>${esc(o.reason||o.comment||"")}</td></tr>`}).join("");
    const sumRows=d.items.map((x,n)=>`<tr><td>${n+1}</td><td>${esc(x.name)}</td><td>${esc(x.unit||"")}</td><td>${x.receipt?fmt(x.receipt):"—"}</td><td>${x.consumption?fmt(x.consumption):"—"}</td><td>${x.writeoff?fmt(x.writeoff):"—"}</td><td>${x.adjustment?fmt(x.adjustment):"—"}</td></tr>`).join("");
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#162f43;padding:24px}h1{font-size:22px;margin:0 0 6px}h2{font-size:16px;margin:24px 0 8px}.muted{color:#697b88;font-size:12px}.kpis{display:flex;gap:18px;margin:14px 0}.kpis b{font-size:18px}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #aebcc5;padding:6px;vertical-align:top}th{background:#eef4f6;text-align:left}.warn{margin:10px 0;padding:8px;background:#fff4dd}</style></head><body><h1>${esc(periodReportName(d))}</h1><div class="muted">Сформировано: ${new Date().toLocaleString("ru-RU")}</div><div class="kpis"><span>Приход: <b>${d.counts.receipt}</b></span><span>Расход: <b>${d.counts.consumption}</b></span><span>Списания: <b>${d.counts.writeoff}</b></span><span>Стоимость: <b>${moneyReport(d.cost)}</b></span></div>${d.missingCost?`<div class="warn">Без цены: ${d.missingCost}. Стоимость периода рассчитана не полностью.</div>`:""}<h2>Движение по товарам</h2><table><thead><tr><th>№</th><th>Товар</th><th>Ед.</th><th>Приход</th><th>Расход</th><th>Списание</th><th>Корр.</th></tr></thead><tbody>${sumRows||'<tr><td colspan="7">Нет операций</td></tr>'}</tbody></table><h2>Журнал операций</h2><table><thead><tr><th>№</th><th>Дата</th><th>Тип</th><th>Товар</th><th>Кол-во</th><th>Пользователь</th><th>Комментарий</th></tr></thead><tbody>${opRows||'<tr><td colspan="7">Нет операций</td></tr>'}</tbody></table></body></html>`;
  }
  function downloadPeriodDoc(kind){
    const d=periodReportData(kind),html=periodReportHtml(d);
    download(new Blob(["\ufeff",html],{type:"application/msword;charset=utf-8"}),`crewstock-report-${d.kind}-${reportFileDate()}.doc`);
    toast("DOC сформирован");
  }
  async function ensurePdfMake(){
    if(window.pdfMake?.createPdf)return true;
    toast("Загружаю модуль PDF…");
    const load=src=>new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=src;s.onload=resolve;s.onerror=reject;document.head.appendChild(s)});
    try{
      if(!window.pdfMake)await load("https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/pdfmake.min.js");
      if(!window.pdfMake?.vfs)await load("https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/vfs_fonts.js");
      return Boolean(window.pdfMake?.createPdf);
    }catch(e){console.error(e);return false}
  }
  async function downloadPeriodPdf(kind,button){
    const d=periodReportData(kind);
    const old=button?.textContent;if(button){button.disabled=true;button.textContent="Формирую…"}
    try{
      if(!(await ensurePdfMake())){toast("Не удалось загрузить PDF-модуль");return}
      const tableBody=[["№","Товар","Ед.","Приход","Расход","Списание","Корр."],...periodReportTableRows(d)];
      const logBody=[["Дата","Тип","Товар","Количество","Пользователь"],...d.ops.map(o=>{const i=state.items.find(x=>x.id===o.item_id);return [new Date(o.created_at).toLocaleString("ru-RU"),labelType(o.type),i?itemLabel(i):(o.item_name||"Товар"),`${fmt(o.quantity)} ${o.unit||i?.unit||""}`,o.user_name||""]})];
      const doc={
        pageSize:"A4",pageOrientation:"landscape",pageMargins:[28,32,28,32],
        defaultStyle:{font:"Roboto",fontSize:8,color:"#17364d"},
        content:[
          {text:periodReportName(d),fontSize:18,bold:true,color:"#08243d",margin:[0,0,0,4]},
          {text:`Сформировано: ${new Date().toLocaleString("ru-RU")}`,color:"#718195",margin:[0,0,0,12]},
          {columns:[
            {text:[{text:"Приход\n",color:"#718195"},{text:String(d.counts.receipt),fontSize:16,bold:true}]},
            {text:[{text:"Расход\n",color:"#718195"},{text:String(d.counts.consumption),fontSize:16,bold:true}]},
            {text:[{text:"Списания\n",color:"#718195"},{text:String(d.counts.writeoff),fontSize:16,bold:true}]},
            {text:[{text:"Стоимость\n",color:"#718195"},{text:moneyReport(d.cost),fontSize:16,bold:true}]}
          ],margin:[0,0,0,12]},
          ...(d.missingCost?[{text:`Без цены: ${d.missingCost}. Стоимость периода рассчитана не полностью.`,color:"#8a5d00",fillColor:"#fff4dd",margin:[0,0,0,10]}]:[]),
          {text:"Движение по товарам",fontSize:12,bold:true,margin:[0,6,0,5]},
          {table:{headerRows:1,widths:[18,"*",34,44,44,44,44],body:tableBody},layout:"lightHorizontalLines"},
          {text:"Журнал операций",fontSize:12,bold:true,margin:[0,16,0,5]},
          {table:{headerRows:1,widths:[90,55,"*",65,70],body:logBody},layout:"lightHorizontalLines"}
        ],
        styles:{}
      };
      window.pdfMake.createPdf(doc).download(`crewstock-report-${d.kind}-${reportFileDate()}.pdf`);
      toast("PDF сформирован");
    }finally{
      if(button){button.disabled=false;button.textContent=old}
    }
  }

  function exportModal(){const el=modal("Экспорт остатков",`<div class="form"><div class="field"><label>Категория</label><select id="export-category"><option>Все</option>${CATEGORIES.map(c=>`<option>${c}</option>`).join("")}</select></div><button class="primary" id="export-pdf">PDF / печать</button><button class="secondary" id="export-doc">Word (.doc)</button></div>`);el.querySelector("#export-pdf").onclick=()=>exportPdf(el.querySelector("#export-category").value);el.querySelector("#export-doc").onclick=()=>exportDoc(el.querySelector("#export-category").value)}
  function exportItems(cat){return state.items.filter(i=>cat==="Все"||i.category===cat)}
  function exportPdf(cat){const items=exportItems(cat);const w=window.open("","_blank");w.document.write(`<html><head><meta charset="utf-8"><title>Остатки CrewStock</title><style>body{font-family:Arial;padding:20px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:7px}h1{margin-bottom:4px}.muted{color:#666}</style></head><body><h1>Инвентаризационная ведомость</h1><p class="muted">${new Date().toLocaleDateString("ru-RU")} · ${esc(cat)}</p><table><tr><th>№</th><th>Наименование</th><th>По базе</th><th>Ед.</th><th>Факт</th><th>Разница</th></tr>${items.map((i,n)=>`<tr><td>${n+1}</td><td>${esc(itemLabel(i))}</td><td>${fmt(i.qty)}</td><td>${esc(i.unit)}</td><td></td><td></td></tr>`).join("")}</table><p>Подпись: __________________</p><script>print()</script></body></html>`);w.document.close()}
  function exportDoc(cat){const items=exportItems(cat);const html=`<html><meta charset="utf-8"><body><h1>Инвентаризационная ведомость</h1><p>${new Date().toLocaleDateString("ru-RU")} · ${esc(cat)}</p><table border="1" cellspacing="0" cellpadding="6"><tr><th>№</th><th>Наименование</th><th>Остаток</th><th>Ед.</th><th>Факт</th></tr>${items.map((i,n)=>`<tr><td>${n+1}</td><td>${esc(itemLabel(i))}</td><td>${fmt(i.qty)}</td><td>${esc(i.unit)}</td><td></td></tr>`).join("")}</table><p>Подпись: __________________</p></body></html>`;download(new Blob(["\ufeff",html],{type:"application/msword"}),`kambuz-${new Date().toISOString().slice(0,10)}.doc`)}
  function download(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
  function labelType(t){return ({consumption:"Расход",receipt:"Поступление",writeoff:"Списание",adjustment:"Корректировка"})[t]||t}
  function sign(t){return t==="receipt"?"+":t==="adjustment"?"±":"−"}
  async function reload(){render();scheduleSync()}
  function storesSnapshot(){
    const q=getQueue(),deleted=new Set(q.filter(o=>o.kind==="operation_delete").map(o=>o.operation_id));
    return {items:state.items.map(i=>({...i})),ops:state.ops.filter(o=>!deleted.has(o.id)).map(o=>({...o})),pending:q.length,lastSync:window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_last_clean_sync")};
  }
  async function issueStores(lines,place,note){
    const api=window.KAMBUZ_CONTRACTS,store=api.storage;
    if(!api.owner)throw Error("Сначала войди в аккаунт");
    if(state.issuing)throw Error("Дождись завершения текущей локальной операции");
    if(api.isContract&&!api.list().some(c=>c.id===api.active.id&&c.status==="active"))throw Error("Контракт закрыт или недоступен");
    state.issuing=true;
    try{
      const core=window.CREWSTOCK_STORES_CORE,ops=core.prepareIssue(state.items,lines,place,note,uid,now(),state.user).map(o=>window.CREWSTOCK_COST.attach({...o,pending:hasCloudConfig},state.items.find(i=>i.id===o.item_id)));
      const changes=new Map(ops.map(o=>[o.item_id,o.new_qty]));
      const nextItems=state.items.map(i=>changes.has(i.id)?{...i,qty:changes.get(i.id),updated_at:ops[0].created_at}:i);
      const nextOps=[...ops,...state.ops],nextQueue=hasCloudConfig?[...getQueue(),...ops.map(o=>({...o,kind:"operation",status:"pending"}))]:getQueue();
      const writes=[[STORAGE.queue,JSON.stringify(nextQueue)],[STORAGE.items,JSON.stringify(nextItems)],[STORAGE.ops,JSON.stringify(nextOps)]],before=writes.map(([k])=>[k,store.getItem(k)]);
      try{for(const [k,v] of writes)store.setItem(k,v)}
      catch(err){let fail=false;for(const [k,v] of before)try{if(v===null)store.removeItem(k);else store.setItem(k,v)}catch{fail=true}throw Error(fail?"Ошибка хранения. Не продолжай операции; сохрани резервную копию.":"Выдача не сохранена: "+err.message)}
      state.items=nextItems;state.ops=nextOps;
      updateSyncLabel();scheduleSync();
      const pendingIds=new Set(getQueue().map(o=>o.id));
      return {count:ops.length,pending:ops.some(o=>pendingIds.has(o.id))};
    }finally{state.issuing=false}
  }
  window.CREWSTOCK_STORES_APP={snapshot:storesSnapshot,issue:issueStores};
  window.CREWSTOCK_CAN_SWITCH_NETWORK=()=>!state.syncing&&!state.connecting&&!state.issuing;
  window.CREWSTOCK_42_CAN_POST=()=>!state.syncing&&!state.connecting&&!state.issuing&&!getQueue().length;
  async function datedFoodExpense(itemId,amount,stamp,comment){
    const api=window.KAMBUZ_CONTRACTS;
    if(!api.owner)throw Error("Сначала войди в аккаунт");
    if(state.issuing)throw Error("Дождись завершения текущей локальной операции");
    if(api.isContract&&!api.list().some(c=>c.id===api.active.id&&c.status==="active"))throw Error("Контракт закрыт или недоступен");
    const i=state.items.find(i=>i.id===itemId&&i.category==="Продукты");
    const date=localDateKey(stamp);
    if(!i||!Number.isFinite(amount)||amount<=0||amount>Number(i.qty)||!Number.isFinite(Date.parse(stamp))||(api.active.start_date&&date<api.active.start_date))throw Error("Проверь товар, остаток, количество и дату начала контракта");
    state.issuing=true;
    try{return await persistOperation(i,"consumption",amount,Number(i.qty),Math.round((Number(i.qty)-amount)*1e9)/1e9,null,comment,stamp)}finally{state.issuing=false}
  }
  window.KAMBUZ_OPERATIONS={deleteOperation,datedFoodExpense};
  window.addEventListener("online",()=>{state.syncError=null;updateSyncLabel();scheduleSync()});
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")scheduleSync();else autoSync.cancel()});
  window.addEventListener("offline",()=>{autoSync.cancel();state.syncError=null;updateSyncLabel();toast(window.CREWSTOCK_OFFLINE.voyageEnabled()?"Режим «В рейсе» активен":"Нет интернета — работаем офлайн")});
  if("serviceWorker" in navigator){
    let registration=null,checking=false,lastCheck=0;
    const updateNotice=()=>{
      if(window.CREWSTOCK_OFFLINE.voyageEnabled()||document.getElementById("cs-update-notice"))return;
      const b=document.createElement("button");b.id="cs-update-notice";b.type="button";b.textContent="Доступно обновление · открыть после сохранения";
      b.style.cssText="position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top) + 4px);z-index:300000;padding:12px;border:1px solid #087e84;background:#e5f5f5;color:#12334a;border-radius:12px;font-weight:700;box-shadow:0 3px 12px #0002";
      b.onclick=()=>{if(confirm("Сохрани незавершённые формы перед перезапуском. Локальные данные и очередь не удаляются. Открыть новую версию?"))location.reload()};document.body.appendChild(b);
    };
    navigator.serviceWorker.addEventListener("controllerchange",updateNotice);
    const check=async()=>{if(!registration||!window.CREWSTOCK_OFFLINE.isOnline()||checking||Date.now()-lastCheck<60000)return;checking=true;lastCheck=Date.now();try{await registration.update()}catch(e){console.warn("Update check",e)}finally{checking=false}};
    if(!window.CREWSTOCK_OFFLINE.voyageEnabled()) navigator.serviceWorker.register("service-worker.js",{scope:"./",updateViaCache:"none"}).then(reg=>{registration=reg;void check()}).catch(console.error);
    window.addEventListener("online",check);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void check()});
  }
  window.CREWSTOCK_WORK_REFRESH=()=>{if(state.tab==="home"&&!state.syncing)render()};
  load();
  window.CREWSTOCK_WORK?.sync();
})();
