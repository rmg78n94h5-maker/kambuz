/* Kambuz 3.0: account-bound, isolated contract workspaces. */
(function(root){
  "use strict";
  const LEGACY="legacy",NONE="none",OWNER="kambuz_contract_owner_v2";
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
  function contractReport(contract,items,ops,horizon=14,day=new Date()){
    const num=x=>Number.isFinite(Number(x))?Number(x):0;
    const dateKey=d=>{const x=new Date(d);return Number.isFinite(x.getTime())?[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-"):""};
    const asOf=dateKey(contract.closed_at||day),start=contract.start_date||ops.map(o=>dateKey(o.created_at)).filter(Boolean).sort()[0]||asOf;
    const end=Date.parse(asOf),from=Math.max(Date.parse(start),end-30*86400000);
    // Forecast uses completed calendar days, including days with no consumption.
    const days=Math.max(0,Math.round((end-from)/86400000));
    const rows=new Map(items.map(i=>[i.id,{id:i.id,name:[i.name,i.brand].filter(Boolean).join(" · "),category:i.category,unit:i.unit,qty:num(i.qty),min:num(i.min_qty),received:0,used:0,written:0,adjustments:0,cost:0,unpriced:0,recent:0}]));
    let count=0,foodCost=0,foodUnpriced=0,unknown=0,unitMismatch=0;
    for(const o of ops){
      const dt=dateKey(o.created_at);if(!dt||dt<start||dt>asOf)continue;
      count++;
      let row=rows.get(o.item_id);
      if(!row){row={id:o.item_id,name:o.item_name||"Без карточки",category:"Неизвестно",unit:o.unit,qty:null,min:0,received:0,used:0,written:0,adjustments:0,cost:0,unpriced:0,recent:0};rows.set(o.item_id,row)}
      const q=num(o.quantity),same=o.unit===row.unit;
      if(!same){unitMismatch++;row.unitMismatch=(row.unitMismatch||0)+1}
      if(o.type==="receipt"){if(same)row.received+=q}
      else if(o.type==="adjustment"){if(same)row.adjustments+=num(o.new_qty)-num(o.previous_qty)}
      else if(o.type==="consumption"||o.type==="writeoff"){
        if(same)row[o.type==="consumption"?"used":"written"]+=q;
        if(o.type==="consumption"&&Date.parse(dt)>=from&&dt<asOf){if(same)row.recent+=q;else row.badRecent=true}
        const priced=o.cost_total_rub!=null&&o.cost_total_rub!==""&&Number.isFinite(Number(o.cost_total_rub));
        if(priced)row.cost+=num(o.cost_total_rub);else row.unpriced++;
        if(row.category==="Продукты"){if(priced)foodCost+=num(o.cost_total_rub);else foodUnpriced++}
        else if(row.category==="Неизвестно")unknown++;
      }
    }
    const all=[...rows.values()].sort((a,b)=>a.name.localeCompare(b.name,"ru"));
    const forecast=all.filter(r=>r.category==="Продукты"&&r.qty!=null).map(r=>{
      const rate=days>=3&&!r.badRecent?r.recent/days:0,cover=rate>0?Math.max(0,r.qty)/rate:null;
      const need=Math.max(0,Math.max(r.min,rate*horizon)-r.qty);
      return {...r,rate,cover,need:/^(шт\.?|бут\.?|упак\.?|пачка|рулон|компл\.?)$/i.test(r.unit||"")?Math.ceil(need):Math.ceil(need*1000)/1000};
    }).filter(r=>r.need>0||r.rate>0).sort((a,b)=>(a.cover??Infinity)-(b.cover??Infinity)||b.need-a.need);
    return {start,asOf,count,days,horizon,rows:all,forecast,foodCost,foodUnpriced,unknown,unitMismatch};
  }
  function copySources(list,activeId){
    return list.filter(c=>c.id===LEGACY||uuidOk(c.id)).slice().sort((a,b)=>{
      if(a.id===activeId)return -1;if(b.id===activeId)return 1;
      const t=c=>Date.parse(c.closed_at||c.created_at||c.start_date||"")||0;
      return t(b)-t(a);
    });
  }
  function copySourceId(list,id){
    if(!copySources(list).some(c=>c.id===id))throw Error("Выбери доступный контракт-источник");
    return id===LEGACY?null:id;
  }
  function makeWorkspace(raw,originalConfig){
    const read=(k,f)=>{try{return JSON.parse(raw.getItem(k)||"null")??f}catch{return f}};
    const owner=raw.getItem(OWNER)||"";
    const indexKey="kambuz_contract_index_v2:"+owner,activeKey="kambuz_contract_active_v2:"+owner;
    const legacyKey="kambuz_legacy_closed_v1:"+owner;
    const legacy=()=>({id:LEGACY,name:"Предыдущий контракт",start_date:"",imo:"",crew_count:null,currency:"RUB",daily_budget_rub:null,status:owner&&raw.getItem(legacyKey)?"archived":"legacy",closed_at:owner?raw.getItem(legacyKey):null});
    const cleanRows=rows=>Array.isArray(rows)?rows.filter(x=>x&&uuidOk(x.id)&&typeof x.name==="string"): [];
    const list=()=>[legacy(),...cleanRows(read(indexKey,[]))];
    const candidate=owner?raw.getItem(activeKey)||LEGACY:LEGACY;
    const active=list().find(x=>x.id===candidate&&x.status!=="archived")||{id:NONE,name:"Нет активного контракта",status:"none",currency:"RUB"};
    const scopeKey=(key,id=active.id)=>id===LEGACY||GLOBAL.has(key)||!String(key).startsWith("kambuz_")?key:"kambuz_contract_"+owner+"_"+id+"__"+key;
    const storage={getItem:key=>raw.getItem(scopeKey(key)),setItem:(key,value)=>raw.setItem(scopeKey(key),value),removeItem:key=>raw.removeItem(scopeKey(key))};
    const config=active.id===LEGACY?originalConfig:{...originalConfig,PROJECT_NAME:active.name};
    function select(id){
      if(id!==NONE&&!list().some(x=>x.id===id&&x.status!=="archived"))throw Error("Контракт не найден или закрыт");
      if(id!==LEGACY&&!owner)throw Error("Сначала войди в аккаунт");
      raw.setItem(activeKey,id);
    }
    function archiveLegacy(){if(!owner||active.id!==LEGACY)throw Error("Нет текущего предыдущего контракта");raw.setItem(legacyKey,new Date().toISOString());select(NONE)}
    function cache(rows){if(!owner)throw Error("Сначала войди в аккаунт");raw.setItem(indexKey,JSON.stringify(cleanRows(rows)))}
    function add(row){cache([...list().filter(x=>x.id!==LEGACY&&x.id!==row.id),row])}
    function accountReady(id){
      if(!uuidOk(id))throw Error("Некорректный аккаунт");
      if(owner===id)return true;
      raw.setItem(OWNER,id);return false;
    }
    return {owner,active,list,select,archiveLegacy,cache,add,accountReady,storage,config,scopeKey,noActive:active.id===NONE,isContract:uuidOk(active.id),wrapClient:c=>makeDataClient(c,active.id)};
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={makeWorkspace,makeDataClient,budgetSummary,contractReport,copySources,copySourceId};
  if(!root||!root.document||!root.localStorage)return;
  const raw=root.localStorage,originalConfig=root.KAMBUZ_CONFIG||{};
  const api=makeWorkspace(raw,originalConfig);
  root.KAMBUZ_CONTRACTS=api;
  let registry=null;
  async function registryClient(){
    if(!root.CREWSTOCK_OFFLINE.isOnline())throw Error("Нужен интернет и вход в аккаунт");
    const lib=root.supabase||await root.CREWSTOCK_OFFLINE.library();
    registry=registry||lib.createClient(originalConfig.SUPABASE_URL,originalConfig.SUPABASE_ANON_KEY,root.CREWSTOCK_OFFLINE.options());
    const {data,error}=await registry.auth.getSession();
    if(error||!data?.session?.user||data.session.user.id!==api.owner)throw Error("Войди в свой аккаунт");
    return registry;
  }
  async function refresh(){
    const c=await registryClient();
    const {data,error}=await c.from("kambuz_contracts").select("id,name,imo,start_date,crew_count,currency,daily_budget_rub,status,created_at,closed_at").order("created_at",{ascending:false});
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
    let sourceId=null;
    if(input.copy){
      sourceId=copySourceId(api.list(),input.source);
      const queue=JSON.parse(raw.getItem(api.scopeKey("kambuz_pending_ops",input.source))||"[]");
      if(!Array.isArray(queue)||queue.length)throw Error("В контракте-источнике есть неотправленные операции. Сначала проверь очередь.");
    }
    const c=await registryClient();
    if(input.copy&&input.source===LEGACY){
      const {data:member,error:roleError}=await c.from("crew_members").select("role").eq("user_id",api.owner).maybeSingle();
      if(roleError)throw roleError;
      if(member?.role!=="admin")throw Error("Перенос справочника предыдущего склада доступен администратору. Выбери другой контракт.");
    }
    const {data,error}=await c.rpc("kambuz_create_contract",{p_name:name,p_imo:imo||null,p_start_date:start,p_crew_count:crew,p_daily_budget_rub:budget,p_copy:!!input.copy,p_source_contract_id:sourceId});
    if(error)throw error;
    if(!uuidOk(data?.id))throw Error("Сервер не вернул новый контракт");
    api.add(data);return data;
  }
  async function reportData(contract){
    const read=k=>{try{return JSON.parse(raw.getItem(api.scopeKey(k,contract.id))||"null")}catch{return null}};
    const cached={items:read("kambuz_items"),ops:read("kambuz_ops"),pending:read("kambuz_pending_ops")||[]};
    try{
      const client=makeDataClient(await registryClient(),contract.id);
      async function all(table){
        let rows=[];
        for(let i=0;;i+=500){
          const {data,error}=await client.from(table).select("*").order("id").range(i,i+499);
          if(error)throw error;
          rows.push(...(data||[]));if(!data||data.length<500)return rows;
        }
      }
      const [items,ops]=await Promise.all([all("items"),all("operations")]);
      return {items,ops,source:"Серверные данные; неотправленные операции не включены",pending:cached.pending.length};
    }catch(e){
      if(!Array.isArray(cached.items)||!Array.isArray(cached.ops))throw Error("Нет доступной копии. Открой отчёт с интернетом.");
      return {items:cached.items,ops:cached.ops,source:"Локальная копия; полнота и актуальность не гарантированы",pending:cached.pending.length};
    }
  }
  async function closeContract(contract){
    if(!["active","legacy"].includes(contract.status)||contract.id!==api.active.id)throw Error("Закрыть можно только текущий контракт");
    if(!api.owner)throw Error("Сначала войди в аккаунт");
    if(root.CREWSTOCK_42_CAN_POST&&!root.CREWSTOCK_42_CAN_POST())throw Error("Дождись завершения синхронизации и операций склада");
    const queue=JSON.parse(api.storage.getItem("kambuz_pending_ops")||"[]");
    if(!Array.isArray(queue)||queue.length)throw Error("Сначала отправь все операции из очереди синхронизации");
    if(api.storage.getItem("kambuz_loan_pending_v44"))throw Error("Сначала проверь незавершённую выдачу / возврат белья.");
    const work=JSON.parse(api.storage.getItem("kambuz_work_v45")||"null");
    if(work&&work.owner===api.owner&&work.contract===contract.id&&work.pending?.length)throw Error("Сначала синхронизируй рабочие журналы.");
    if(!root.confirm("Закрыть контракт «"+contract.name+"»? Остатки и история сохранятся в архиве. Склад больше не будет активным. Проверь, что на всех устройствах нет неотправленных операций."))return;
    if(contract.id===LEGACY){api.archiveLegacy();root.location.reload();return}
    const client=await registryClient();
    const {data,error}=await client.from("kambuz_contracts").update({status:"archived"}).eq("id",contract.id).eq("status","active").select("id,name,imo,start_date,crew_count,currency,daily_budget_rub,status,created_at,closed_at").single();
    if(error)throw error;
    if(data?.status!=="archived")throw Error("Сервер не подтвердил закрытие");
    api.add(data);api.select(NONE);root.location.reload();
  }
  const format=n=>n==null?"—":Number(n).toLocaleString("ru-RU",{maximumFractionDigits:3});
  const csvCell=x=>'"'+String(x??"").replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';
  function downloadCsv(name,rows){
    const csv="\uFEFF"+rows.map(row=>row.map(csvCell).join(";")).join("\r\n");
    const a=root.document.createElement("a"),u=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
  }
  async function pdf(title,meta,headers,rows,filename){
    const load=src=>new Promise((resolve,reject)=>{const s=root.document.createElement("script");s.src=src;s.onload=resolve;s.onerror=()=>reject(Error("PDF-модуль недоступен. Попробуй с интернетом."));root.document.head.appendChild(s)});
    if(!root.pdfMake?.createPdf)await load("https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/pdfmake.min.js");
    if(!root.pdfMake?.vfs)await load("https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/vfs_fonts.js");
    root.pdfMake.createPdf({pageSize:"A4",pageOrientation:"landscape",pageMargins:[30,30,30,35],defaultStyle:{fontSize:8},content:[{text:title,fontSize:18,bold:true,margin:[0,0,0,8]}, {text:meta.join("\n"),margin:[0,0,0,12]},{table:{headerRows:1,widths:headers.map((_,i)=>i===0?"*":"auto"),body:[headers.map(text=>({text,bold:true,fillColor:"#e9eef4"})),...rows.map(r=>r.map(x=>String(x??"")))]},layout:"lightHorizontalLines"}],footer:(p,n)=>({text:p+" / "+n,alignment:"center",fontSize:8})}).download(filename);
  }
  async function showReport(contract,mode){
    const doc=root.document,wrap=doc.createElement("div");wrap.className="modal-backdrop";wrap.style.zIndex="10005";
    wrap.innerHTML='<div class="modal wide" role="dialog" aria-modal="true"><div class="modal-head"><h3></h3><button class="close" type="button">✕</button></div><div class="modal-scroll"><p id="cr-info">Загружаю данные…</p><div id="cr-controls"></div><div id="cr-result"></div></div></div>';
    doc.body.appendChild(wrap);wrap.querySelector(".close").onclick=()=>wrap.remove();
    wrap.querySelector("h3").textContent=mode==="forecast"?"Прогноз и заявка на провизию":"Отчёт за контракт";
    const info=wrap.querySelector("#cr-info"),controls=wrap.querySelector("#cr-controls"),result=wrap.querySelector("#cr-result");
    try{
      const data=await reportData(contract);
      const horizon=doc.createElement("input");horizon.type="number";horizon.min="1";horizon.max="90";horizon.value="14";
      if(mode==="forecast"){const label=doc.createElement("label");label.textContent="Запас на сколько дней: ";label.appendChild(horizon);controls.appendChild(label)}
      const actions=doc.createElement("div");actions.style.cssText="display:flex;gap:8px;margin:12px 0;flex-wrap:wrap";
      const pbtn=doc.createElement("button"),xbtn=doc.createElement("button");pbtn.className="primary";pbtn.textContent="PDF";xbtn.className="secondary";xbtn.textContent="CSV / Excel";actions.append(pbtn,xbtn);controls.append(actions);
      function render(){
        const h=Math.min(90,Math.max(1,Math.trunc(Number(horizon.value)||14))),r=contractReport(contract,data.items,data.ops,h);
        const forecast=mode==="forecast";
        const meta=[contract.name+" · "+r.start+" — "+r.asOf,data.source+(data.pending?" · очередь: "+data.pending:""),forecast?"Расход за "+r.days+" завершённых дней (до 30), горизонт "+h+" дн.":"Операций: "+r.count+" · расход продуктов по известным ценам: "+format(r.foodCost)+" ₽ · без цены: "+r.foodUnpriced+" · без карточки: "+r.unknown];
        if(forecast)meta.push(r.days<3?"Менее 3 завершённых дней: прогноз по расходу недоступен; только заданный минимум.":"Расход без списаний; предполагается неизменное потребление. Заказ = максимум нормы на период и минимального остатка минус фактический остаток.");
        if(r.unitMismatch)meta.push("Несовместимых единиц: "+r.unitMismatch+". Количества исключены; сохранённые денежные суммы учтены. При несовпадении единиц недавнего расхода прогноз по товару — только минимум.");
        info.textContent=meta.join("\n");info.style.whiteSpace="pre-line";
        const headers=forecast?["Продукт","Ед.","Остаток","В сутки","Дней хватит","Заказать"]:["Наименование","Ед.","Приход","Расход","Списано","Коррект.","Остаток","Расход ₽","Без цены"];
        const rows=forecast?r.forecast.map(x=>[x.name,x.unit,format(x.qty),format(x.rate),format(x.cover),format(x.need)]):r.rows.map(x=>[x.name,x.unit,format(x.received),format(x.used),format(x.written),format(x.adjustments),format(x.qty),format(x.cost),x.unpriced]);
        result.replaceChildren();
        const table=doc.createElement("table");table.style.cssText="width:100%;border-collapse:collapse;font-size:12px";const head=doc.createElement("tr");for(const h of headers){const th=doc.createElement("th");th.textContent=h;th.style.cssText="padding:6px;border-bottom:1px solid #999;text-align:left";head.append(th)}table.append(head);
        for(const row of rows){const tr=doc.createElement("tr");for(const x of row){const td=doc.createElement("td");td.textContent=x??"";td.style.cssText="padding:6px;border-bottom:1px solid #aaa4";tr.append(td)}table.append(tr)}
        const scroll=doc.createElement("div");scroll.style.overflowX="auto";scroll.append(table);result.append(scroll);
        if(!rows.length){const p=doc.createElement("p");p.textContent="Нет позиций для отчёта / заявки.";result.append(p)}
        const file=(forecast?"crewstock-provision-order-":"crewstock-contract-report-")+r.asOf;
        pbtn.onclick=async()=>{pbtn.disabled=true;try{await pdf("CrewStock · "+wrap.querySelector("h3").textContent,meta,headers,rows,file+".pdf")}catch(e){root.alert(e.message)}finally{pbtn.disabled=false}};
        xbtn.onclick=()=>downloadCsv(file+".csv",[...meta.map(x=>[x]),headers,...rows]);
      }
      horizon.onchange=render;render();
    }catch(e){info.textContent=e.message||"Не удалось загрузить отчёт"}
  }
  function show(){
    const doc=root.document;
    if(doc.getElementById("contract-manager"))return;
    const wrap=doc.createElement("div");wrap.id="contract-manager";wrap.className="modal-backdrop";
    wrap.innerHTML='<div class="modal" role="dialog" aria-modal="true" aria-labelledby="contract-title"><div class="modal-head"><h3 id="contract-title">Суда и контракты</h3><button class="close" type="button" aria-label="Закрыть">✕</button></div><div class="modal-scroll"><p>У каждого контракта свои остатки, операции, цены и заявки. Предыдущий склад сохранён.</p><div id="contract-list"></div><p id="contract-status" role="status"></p><div id="contract-budget"></div><hr><h3>Новый контракт</h3><form id="contract-form" class="form"><div class="field"><label>Название судна</label><input name="name" maxlength="100" required></div><div class="field"><label>IMO (необязательно)</label><input name="imo" inputmode="numeric" pattern="[0-9]{7}"></div><div class="field"><label>Дата начала</label><input name="start" type="date" required></div><div class="field"><label>Экипаж, человек</label><input name="crew" type="number" min="1" max="1000" required></div><div class="field"><label>Суточный бюджет на человека, ₽ (необязательно)</label><input name="budget" type="number" min="0" step="0.01"></div><label class="check-row"><input type="checkbox" name="copy" checked>Перенести справочник товаров</label><div class="field" id="copy-source-field"><label for="copy-source">Из какого контракта</label><select name="source" id="copy-source" style="width:100%;min-height:44px"></select><small>Можно выбрать закрытый контракт, не активируя его.</small></div><p>Переносятся только карточки из сохранённого на сервере справочника: названия, категории, единицы, фасовка и штрихкоды. Остатки начинаются с нуля. Цены, операции и очереди не переносятся.</p><p id="contract-error" role="alert"></p><button class="primary full" type="submit">Создать контракт</button></form></div></div>';
    doc.body.appendChild(wrap);
    const close=()=>wrap.remove();
    wrap.querySelector(".close").onclick=close;wrap.onclick=e=>{if(e.target===wrap)close()};
    const list=wrap.querySelector("#contract-list"),status=wrap.querySelector("#contract-status"),form=wrap.querySelector("form"),button=form.querySelector('button[type="submit"]');
    const source=form.elements.source,copy=form.elements.copy,sourceField=wrap.querySelector("#copy-source-field");
    function toggleSource(){source.disabled=!copy.checked;sourceField.style.display=copy.checked?"":"none"}
    function drawSources(){
      const previous=source.value,choices=copySources(api.list(),api.active.id);
      source.replaceChildren();
      for(const c of choices){const option=doc.createElement("option");option.value=c.id;option.textContent=c.name+(c.start_date?" · "+c.start_date:"")+(c.status==="archived"?" · Архив":c.id===api.active.id?" · Текущий":"");source.append(option)}
      if(choices.some(c=>c.id===previous))source.value=previous;
      copy.disabled=!choices.length;if(!choices.length)copy.checked=false;
      toggleSource();
    }
    copy.onchange=toggleSource;
    function draw(){
      drawSources();
      list.replaceChildren();
      const ordered=api.list().slice().sort((a,b)=>(a.status==="archived")-(b.status==="archived"));
      for(const c of ordered){
        const card=doc.createElement("button");card.type="button";card.className="secondary full";card.style.marginBottom="8px";
        card.textContent=c.name+(c.start_date?" · "+c.start_date:"")+(c.status==="archived"?" · Архив":c.id===api.active.id?" · Текущий":"");
        card.disabled=c.id===api.active.id||c.status==="archived";
        card.onclick=()=>{
          if(!root.CREWSTOCK_OFFLINE.isOnline()&&c.id!==LEGACY&&!raw.getItem(api.scopeKey("kambuz_items",c.id))){status.textContent="Первое открытие этого контракта требует интернета.";return}
          if(root.confirm("Переключить контракт? Незавершённая корзина может быть потеряна.")){api.select(c.id);root.location.reload()}
        };
        list.appendChild(card);
        const row=doc.createElement("div");row.style.cssText="display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px";
        const action=(label,fn)=>{const b=doc.createElement("button");b.type="button";b.className="secondary compact";b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){status.textContent=e.message}finally{b.disabled=false}};row.append(b)};
        action("Отчёт PDF / Excel",()=>showReport(c,"report"));
        if(c.status!=="archived")action("Прогноз / заявка",()=>showReport(c,"forecast"));
        if(c.id===api.active.id&&["active","legacy"].includes(c.status))action("Закрыть контракт",()=>closeContract(c));
        list.append(row);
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
    button.disabled=!root.CREWSTOCK_OFFLINE.isOnline()||!api.owner;
    form.onsubmit=async e=>{
      e.preventDefault();button.disabled=true;const f=new FormData(form);
      try{const c=await create({name:f.get("name"),imo:f.get("imo"),start:f.get("start"),crew:f.get("crew"),budget:f.get("budget"),copy:f.has("copy"),source:f.get("source")});api.select(c.id);root.location.reload()}
      catch(err){wrap.querySelector("#contract-error").textContent=err.message||"Не удалось создать контракт";button.disabled=false}
    };
  }
  api.open=show;api.refresh=refresh;api.registryClient=registryClient;api.closeCurrent=()=>closeContract(api.active);
  api.showIdle=()=>{const el=root.document.getElementById("app");el.innerHTML='<div style="padding:calc(env(safe-area-inset-top) + 32px) 20px 24px;max-width:560px;margin:auto"><img src="icons/crewstock-192.png" width="64" height="64" alt="" style="border-radius:16px"><h2>Нет активного контракта</h2><p>Прошлые контракты сохранены в архиве. Склад и автоматическая синхронизация не запускаются.</p><button class="primary full" data-contract-manager>Суда и контракты · новый контракт</button><button class="secondary full" id="idle-account" style="margin-top:10px">Аккаунт</button><button class="secondary full" id="idle-voyage" style="margin-top:10px">Режим «В рейсе»</button><p class="app-version"></p></div>';el.querySelector("#idle-voyage").onclick=()=>root.CREWSTOCK_OFFLINE.openPreparation();el.querySelector("#idle-account").onclick=()=>root.KAMBUZ_AUTH?.openAccount()};
  root.document.addEventListener("click",e=>{if(e.target.closest?.("[data-contract-manager]"))show()});
})(typeof window!=="undefined"?window:null);
