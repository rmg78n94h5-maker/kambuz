/* CrewStock 4.2: suppliers, invoice drafts, reviewed posting and history. */
(function(root){
"use strict";
if(!root?.document)return;
const doc=root.document,api=root.KAMBUZ_CONTRACTS,core=root.CREWSTOCK_SUPPLY_CORE,store=api.storage;
const KEY="kambuz_supply_draft_v42",CACHE="kambuz_supply_suppliers_v42:"+api.owner,XLS="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
const uid=()=>root.crypto.randomUUID();
const day=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
const read=(k,f)=>{try{return JSON.parse(store.getItem(k)||"null")??f}catch{return f}};
const listItems=()=>{const a=read("kambuz_items",[]);return Array.isArray(a)?a:[]};
const queue=()=>read("kambuz_pending_ops",[]);
const fmt=n=>Number(n).toLocaleString("ru-RU",{maximumFractionDigits:2});
const node=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,fn,cls="secondary")=>{const b=node("button",text,cls);b.type="button";b.onclick=fn;return b};
const field=(label,control)=>{const el=node("label",null,"cs42-field");el.append(node("span",label),control);return el};
const input=(value,type="text",onchange)=>{const n=node("input");n.type=type;n.value=value??"";if(onchange)n.onchange=()=>onchange(n.value);return n};
const select=(options,value,onchange)=>{const n=node("select");for(const [v,t] of options){const o=node("option",t);o.value=v;n.append(o)}n.value=value??"";if(onchange)n.onchange=()=>onchange(n.value);return n};
function modal(title){
 doc.getElementById("cs42-overlay")?.remove();
 const el=node("div",null,"cs42-overlay");el.id="cs42-overlay";const wrap=node("section",null,"cs42-wrap"),head=node("header",null,"cs42-head"),body=node("div"),status=node("p",null,"cs42-status");
 const close=button("×",()=>{if(!el.dataset.busy)el.remove()},"cs42-close");close.setAttribute("aria-label","Закрыть");
 head.append(node("h2",title),close);wrap.append(head,status,body);el.append(wrap);doc.body.append(el);
 return {el,body,status,close,info:(text,error=false)=>{status.textContent=text;status.classList.toggle("error",error)}};
}
function loadDraft(){
 const raw=store.getItem(KEY);if(raw){const d=JSON.parse(raw);if(!d||d.owner!==api.owner||d.contract_id!==api.active.id||!Array.isArray(d.lines)||d.lines.length>300)throw Error("Черновик принадлежит другому контракту или повреждён");return d}
 return {id:uid(),owner:api.owner,contract_id:api.active.id,supplier_id:"",number:"",date:day(),currency:"RUB",rate:"1",rate_date:day(),lines:[]};
}
function save(d){store.setItem(KEY,JSON.stringify(d))}
let suppliers=[];
function cachedSuppliers(){try{const a=JSON.parse(root.localStorage.getItem(CACHE)||"[]");return Array.isArray(a)?a:[]}catch{return []}}
async function fetchSuppliers(){
 const c=await api.registryClient();const {data,error}=await c.from("crewstock_suppliers").select("id,name,port,contact,notes").order("name").limit(1000);if(error)throw error;
 suppliers=data||[];try{root.localStorage.setItem(CACHE,JSON.stringify(suppliers))}catch{}return suppliers;
}
function supplierText(s){return [s.name,s.port].filter(Boolean).join(" · ")}
function openSuppliers(){
 const ui=modal("Поставщики");if(!api.owner){ui.info("Войди в аккаунт CrewStock",true);return}
 suppliers=cachedSuppliers();
 const form=node("div",null,"cs42-card"),listing=node("div");ui.body.append(form,listing);
 function editor(s){
  form.replaceChildren(node("h3",s?"Редактирование":"Новый поставщик"));
  const name=input(s?.name),port=input(s?.port),contact=input(s?.contact),notes=input(s?.notes);
  name.maxLength=200;port.maxLength=200;contact.maxLength=500;notes.maxLength=2000;
  form.append(field("Название компании",name),field("Порт / город",port),field("Телефон, почта, контакт",contact),field("Примечания",notes));
  const b=button("Сохранить поставщика",async()=>{
   if(!name.value.trim()){ui.info("Укажи название",true);return}b.disabled=true;ui.el.dataset.busy="1";
   try{const c=await api.registryClient(),v={name:name.value.trim(),port:port.value.trim(),contact:contact.value.trim(),notes:notes.value.trim()};let q=s?c.from("crewstock_suppliers").update(v).eq("id",s.id):c.from("crewstock_suppliers").insert(v);const {error}=await q.select("id").single();if(error)throw error;await fetchSuppliers();editor(null);draw();ui.info("Поставщик сохранён в облаке")}
   catch(e){ui.info(e.message||"Не удалось сохранить",true)}finally{b.disabled=false;delete ui.el.dataset.busy}
  },"primary full");form.append(b);if(s)form.append(button("Новый поставщик",()=>editor(null)));
 }
 function draw(){listing.replaceChildren(node("h3","Справочник · "+suppliers.length));for(const s of suppliers){const card=node("div",null,"cs42-card");card.append(node("b",supplierText(s)),node("p",s.contact||"Контакт не указан"),node("p",s.notes||""),button("Изменить",()=>editor(s)));listing.append(card)}}
 editor(null);draw();fetchSuppliers().then(()=>{draw();ui.info("Облачный справочник")}).catch(()=>ui.info("Локальная копия. Добавление и изменение требуют интернета."));
}
let xlsxLib=null;
async function excel(){
 if(xlsxLib)return xlsxLib;if(root.XLSX?.version==="0.20.3")return xlsxLib=root.XLSX;
 await new Promise((ok,fail)=>{const s=node("script");s.src=XLS;s.onload=ok;s.onerror=()=>fail(Error("Excel-модуль не загрузился. Открой приложение с интернетом или используй CSV."));doc.head.append(s)});
 if(root.XLSX?.version!=="0.20.3")throw Error("Не удалось загрузить Excel-модуль");return xlsxLib=root.XLSX;
}
async function loadFile(f){
 if(f.size>8*1024*1024)throw Error("Файл больше 8 МБ");
 if(/\.(csv|tsv|txt)$/i.test(f.name)){const rows=core.csv(await f.text(),/\.tsv$/i.test(f.name)?"\t":undefined);return [{name:f.name,rows}]}
 if(!/\.(xlsx|xls)$/i.test(f.name))throw Error("Поддерживаются Excel (.xlsx/.xls), CSV и TSV");
 const x=await excel(),book=x.read(await f.arrayBuffer(),{type:"array",sheetRows:1501,cellFormula:false,cellHTML:false});
 return book.SheetNames.map(name=>({name,getRows:()=>{const sheet=book.Sheets[name],ref=sheet["!fullref"]||sheet["!ref"];if(!ref)return [];const range=x.utils.decode_range(ref);if(range.e.r-range.s.r>1499||range.e.c-range.s.c>79)throw Error("Лист слишком большой: максимум 1500 строк и 80 столбцов");return x.utils.sheet_to_json(sheet,{header:1,raw:true,defval:"",blankrows:true})}}));
}
function openImport(){
 const ui=modal("Накладная");if(!api.owner){ui.info("Войди в аккаунт CrewStock",true);return}
 let d;try{d=loadDraft()}catch(e){ui.info(e.message,true);return}
 const items=listItems(),legacy=api.active.id==="legacy";
 const rebuild=()=>{ui.el.remove();openImport()};
 function persist(){try{save(d);return true}catch(e){ui.info("Черновик не сохранён: "+e.message,true);return false}}
 async function post(p,btn){
  if(legacy){ui.info("Создай новый контракт для проведения накладных с ценами.",true);return}
  if(!root.CREWSTOCK_OFFLINE.isOnline()){ui.info("Нет интернета. Черновик сохранён, проведение доступно онлайн.",true);return}
  if(queue().length||root.CREWSTOCK_42_CAN_POST?.()===false){ui.info("Сначала дождись завершения синхронизации и отправь предыдущие операции.",true);return}
  if(!d.frozen){d.frozen=p;if(!persist()){delete d.frozen;return}}
  btn.disabled=true;ui.body.inert=true;ui.el.dataset.busy="1";ui.info("Отправка накладной…");
  try{
   const c=await api.registryClient();
   const {data,error}=await c.rpc("crewstock_post_invoice",d.frozen);
   if(error){
    if(["P0001","23505","23514","22P02","22003","22007","42501","23503","40001","40P01","23502"].includes(error.code)){delete d.frozen;persist();ui.info("Сервер отклонил накладную: "+error.message,true);btn.textContent="Вернуться к сверке";btn.onclick=rebuild;return}
    throw error;
   }
   if(!["posted","already_posted"].includes(data?.status))throw Error("Сервер не подтвердил проведение");
   store.removeItem(KEY);store.removeItem("kambuz_last_clean_sync");
   ui.body.replaceChildren(node("div","Накладная проведена. "+fmt(data.total_rub)+" ₽ по известным ценам.","cs42-card"),button("Обновить склад",()=>root.location.reload(),"primary full"));
   ui.close.onclick=()=>root.location.reload();ui.info("Остатки и цены сохранены на сервере. Обнови склад.");
  }catch(e){rebuild()}
  finally{btn.disabled=false;ui.body.inert=false;delete ui.el.dataset.busy}
 }
 if(d.frozen){const p=d.frozen,t=core.totals(p.p_lines,p.p_rate);ui.info("Подтверждение проведения не получено. Повторная отправка того же документа безопасна.");ui.body.append(node("p","Накладная ожидает подтверждения сервера. Изменение документа заблокировано до получения результата."),node("p",p.p_number+" · "+p.p_currency+" · "+fmt(t.rub)+" ₽ · строк "+p.p_lines.length));const b=button("Проверить / повторить отправку",()=>post(p,b),"primary full");ui.body.append(b);return}
 if(legacy)ui.body.append(node("p","Предыдущий контракт: можно подготовить и проверить накладную. Проведение с ценами доступно только в новом контракте, чтобы не менять старую схему учёта.","cs42-note"));
 const meta=node("div",null,"cs42-card"),importBox=node("div",null,"cs42-card"),summary=node("p",null,"cs42-note"),rowsBox=node("div"),actions=node("div",null,"cs42-card");ui.body.append(meta,importBox,summary,rowsBox,actions);
 suppliers=cachedSuppliers();
 function opts(){return [["","Выбрать поставщика"],...suppliers.map(s=>[s.id,supplierText(s)])]}
 const supplier=select(opts(),d.supplier_id,v=>{d.supplier_id=v;persist();updateSummary()});
 meta.append(node("h3","Документ"),field("Поставщик",supplier),button("Справочник поставщиков",()=>{if(persist())openSuppliers()}));
 function bindMeta(key,type,label){const n=input(d[key],type,v=>{d[key]=v;persist();updateSummary()});meta.append(field(label,n));return n}
 bindMeta("number","text","Номер накладной");bindMeta("date","date","Дата накладной");
 const currency=input(d.currency,"text",v=>{const n=v.toUpperCase().trim();d.currency=n;currency.value=n;if(n==="RUB"){d.rate="1";rate.value="1";rate.disabled=true}else{d.rate="";rate.value="";rate.disabled=false}persist();updateSummary()});currency.maxLength=3;currency.autocapitalize="characters";meta.append(field("Валюта (RUB, USD, EUR, CNY…)",currency));
 const rate=bindMeta("rate","text","Рублей за 1 единицу валюты");rate.inputMode="decimal";rate.disabled=d.currency==="RUB";bindMeta("rate_date","date","Дата курса");
 meta.append(node("small","Вводи согласованный курс поставки. RUB = 1. Цены для текущих отчётов хранятся в рублях; валюта и курс документа сохраняются в истории."));
 fetchSuppliers().then(()=>{const o=select(opts(),d.supplier_id,v=>{d.supplier_id=v;persist();updateSummary()});supplier.replaceChildren(...o.children);supplier.value=d.supplier_id;updateSummary()}).catch(()=>{ui.info("Справочник из локальной копии. Для актуального списка и проведения нужен интернет.")});
 importBox.append(node("h3","Импорт Excel / CSV"));
 const file=node("input");file.type="file";file.accept=".xlsx,.xls,.csv,.tsv,.txt";const mapBox=node("div");importBox.append(file,mapBox,node("small","Файл не отправляется поставщику или в сторонний сервис. Выбирай лист, строку заголовков и столбцы. Строки итога и примечаний исключаются вручную."));
 let sheets=[],sheetRows=[],header=0,mapping={};
 function chooseSheet(idx){sheetRows=sheets[idx].getRows?sheets[idx].getRows():sheets[idx].rows;if(!sheetRows.length)throw Error("Лист пуст");header=core.detect(sheetRows).header;mapping=core.mapping(sheetRows[header]);drawMapping(idx)}
 function drawMapping(idx){
  mapBox.replaceChildren();
  const sheet=select(sheets.map((s,i)=>[String(i),s.name]),String(idx),v=>{try{chooseSheet(Number(v))}catch(e){ui.info(e.message,true)}});mapBox.append(field("Лист",sheet));
  const h=input(String(header+1),"number",v=>{const i=Number(v)-1;if(!Number.isInteger(i)||i<0||i>=sheetRows.length){ui.info("Некорректная строка заголовков",true);return}header=i;mapping=core.mapping(sheetRows[header]);drawMapping(idx)});h.min="1";h.max=String(sheetRows.length);mapBox.append(field("Номер строки заголовков",h));
  const count=Math.max(...sheetRows.slice(header,Math.min(sheetRows.length,header+40)).map(r=>r.length),1);
  const choices=[["-1","Не выбран"],...Array.from({length:count},(_,i)=>[String(i),(i+1)+": "+String(sheetRows[header]?.[i]??"").slice(0,80)])];
  for(const [k,label] of [["name","Наименование *"],["qty","Фактически принято *"],["unit","Единица поставки *"],["price","Цена за ед."],["amount","Сумма"],["category","Категория"]])mapBox.append(field(label,select(choices,String(mapping[k]??-1),v=>{mapping[k]=Number(v)})));
  mapBox.append(button("Подготовить строки для сверки",()=>{
   try{if(d.lines.length&&!root.confirm("Заменить текущие строки черновика?"))return;const next=core.rowsFrom(sheetRows,header,mapping,items,uid),old=d.lines;d.lines=next;if(!persist()){d.lines=old;return}page=0;drawRows();ui.info("Подготовлено "+next.length+" строк. Проверь каждую перед проведением.")}
   catch(e){ui.info(e.message,true)}
  },"primary full"));
 }
 file.onchange=async()=>{if(!file.files?.[0])return;mapBox.replaceChildren();ui.info("Чтение файла…");try{sheets=await loadFile(file.files[0]);chooseSheet(0);ui.info("Файл прочитан. Подтверди столбцы.")}catch(e){ui.info(e.message,true)}};
 let page=0;
 const displayItem=i=>[i.brand,i.name,i.unit,i.category].filter(Boolean).join(" · ");
 const sorted=items.slice().sort((a,b)=>displayItem(a).localeCompare(displayItem(b),"ru"));
 const itemOpts=[["","Не сопоставлено"],["__new","+ Создать новую карточку"],...sorted.map(i=>[i.id,displayItem(i)])];
 function updateSummary(){
  const active=d.lines.filter(r=>!r.skip),valid=[],seen=new Set();let issue="";
  for(const r of active){try{const p=core.linePayload(r,items);if(seen.has(p.item_id))throw Error("Повтор товара");seen.add(p.item_id);valid.push(p)}catch(e){if(!issue)issue="Строка "+r.row+": "+e.message}}
  let t="Строк: "+d.lines.length+" · к проведению: "+active.length+" · проверено по данным: "+valid.length;
  try{const rate=core.number(d.rate);if(rate>0){const sum=core.totals(valid,rate);t+=" · Известная сумма: "+fmt(sum.original)+" "+d.currency+" / "+fmt(sum.rub)+" ₽ · без цены: "+sum.unpriced}}catch{}
  summary.textContent=t+(issue?" · "+issue:"");
 }
 function drawRows(){
  rowsBox.replaceChildren();const size=10,pages=Math.max(1,Math.ceil(d.lines.length/size));page=Math.max(0,Math.min(page,pages-1));
  const nav=()=>{const x=node("div",null,"cs42-nav");const prev=button("←",()=>{page--;drawRows()}),next=button("→",()=>{page++;drawRows()});prev.disabled=page===0;next.disabled=page>=pages-1;x.append(prev,node("span","Страница "+(page+1)+" / "+pages),next);return x};
  if(d.lines.length)rowsBox.append(nav());
  for(const r of d.lines.slice(page*size,(page+1)*size)){
   const card=node("div",null,"cs42-card");card.append(node("b","Строка "+r.row+" · "+(r.source_name||"Без названия")));
   const skip=node("input");skip.type="checkbox";skip.checked=!!r.skip;skip.onchange=()=>{r.skip=skip.checked;persist();drawRows()};card.append(field("Исключить строку (итог, примечание, нулевая поставка)",skip));
   if(!r.skip){
    const sourceChange=()=>{if(core.unit(r.source_unit)===core.unit(r.stock_unit))r.stock_qty=r.source_qty;else r.stock_qty="";persist();drawRows()};
    const bind=(key,label,decimal=false,callback)=>{const n=input(r[key],"text",v=>{r[key]=v;if(callback)callback();else{persist();updateSummary()}});if(decimal)n.inputMode="decimal";card.append(field(label,n));return n};
    bind("source_name","Название из накладной");bind("source_qty","Количество по накладной",true,sourceChange);bind("source_unit","Единица поставки",false,sourceChange);
    bind("unit_price","Цена за единицу поставки",true);bind("amount","Сумма строки (если указана)",true);
    card.append(field("Карточка склада",select(itemOpts,r.item_id,v=>{r.item_id=v;const i=items.find(i=>i.id===v);if(i){r.stock_unit=i.unit;r.name=i.name;r.category=i.category}else if(v==="__new"){r.name=r.source_name;r.stock_unit=core.unit(r.source_unit);r.category=core.CATS.includes(r.category)?r.category:""}else r.stock_unit="";r.stock_qty=core.unit(r.source_unit)===core.unit(r.stock_unit)&&r.stock_unit?r.source_qty:"";persist();drawRows()})));
    if(r.item_id==="__new"){bind("name","Название новой карточки");card.append(field("Категория",select([["","Выбрать"],...core.CATS.map(c=>[c,c])],r.category,v=>{r.category=v;persist();updateSummary()})),field("Единица склада",select([["","Выбрать"],...core.UNITS.map(u=>[u,u])],r.stock_unit,v=>{r.stock_unit=v;sourceChange()})))}
    else if(r.item_id)card.append(node("small","Единица склада: "+r.stock_unit+" (не меняется)"));
    bind("stock_qty","Фактическое количество в единицах склада",true);
    if(core.unit(r.source_unit)!==core.unit(r.stock_unit))card.append(node("small","Разные единицы: введи пересчитанное количество вручную. Например, 2 коробки × 5 л = 10 л.","cs42-note"));
   }
   rowsBox.append(card);
  }
  if(d.lines.length)rowsBox.append(nav());updateSummary();
 }
 const add=button("Добавить строку вручную",()=>{if(d.lines.length>=300){ui.info("Максимум 300 строк",true);return}d.lines.push({row:d.lines.length?Math.max(...d.lines.map(r=>Number(r.row)||0))+1:1,source_name:"",source_qty:"",source_unit:"",unit_price:"",amount:"",category:"",name:"",stock_unit:"",stock_qty:"",item_id:"",new_id:uid(),operation_id:uid(),skip:false});persist();page=Math.floor((d.lines.length-1)/10);drawRows()});
 actions.append(add,button("Сохранить черновик",()=>{if(persist())ui.info("Черновик сохранён на устройстве")}));
 const postBtn=button("Проверить и провести накладную",()=>{
  try{const p=core.payload(d,listItems(),api.active.id);const t=core.totals(p.p_lines,p.p_rate);if(!root.confirm("Провести "+p.p_lines.length+" строк? Известная сумма: "+fmt(t.original)+" "+p.p_currency+" / "+fmt(t.rub)+" ₽. Без цены: "+t.unpriced+". Остатки увеличатся, цены обновятся."))return;post(p,postBtn)}
  catch(e){ui.info(e.message,true)}
 },"primary full");postBtn.disabled=legacy;actions.append(postBtn);
 actions.append(button("Удалить локальный черновик",()=>{if(root.confirm("Удалить только этот черновик? Остатки и серверные данные не изменятся.")){store.removeItem(KEY);rebuild()}}));
 drawRows();
}
function openHistory(){
 const ui=modal("История накладных");if(api.active.id==="legacy"){ui.info("Новая история ведётся по новым контрактам. Старые операции остаются в истории склада.");return}
 ui.info("Загрузка…");(async()=>{try{const c=await api.registryClient();const {data,error}=await c.from("crewstock_invoices").select("id,supplier_name,document_no,document_date,currency,rate_rub,rate_date,total_original,total_rub,unpriced,created_at").eq("contract_id",api.active.id).order("created_at",{ascending:false}).limit(100);if(error)throw error;ui.info(data?.length?"Последние "+data.length+" накладных":"Накладных пока нет");
 for(const v of data||[]){const card=node("div",null,"cs42-card");card.append(node("b",v.document_no+" · "+v.supplier_name),node("p",v.document_date+" · "+fmt(v.total_original)+" "+v.currency+" / "+fmt(v.total_rub)+" ₽"),node("small","Курс "+v.rate_rub+" · "+v.rate_date+" · без цены: "+v.unpriced));const b=button("Строки документа",async()=>{b.disabled=true;try{const {data,error}=await c.from("crewstock_invoices").select("lines").eq("id",v.id).single();if(error)throw error;for(const r of data.lines||[]){card.append(node("p",r.source_name+" · "+r.source_qty+" "+r.source_unit+" → "+r.stock_qty+" "+r.stock_unit+" · "+(r.amount??(r.unit_price==null?"без цены":fmt(Number(r.source_qty)*Number(r.unit_price))))+" "+v.currency))}}catch(e){ui.info(e.message,true);b.disabled=false}});card.append(b);ui.body.append(card)}
 }catch(e){ui.info(e.message||"История доступна онлайн",true)}})();
}
root.CREWSTOCK_SUPPLY={openImport,openSuppliers,openHistory};
})(typeof window!=="undefined"?window:null);
