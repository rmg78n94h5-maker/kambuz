/* CrewStock 4.3: stores, cabin issue, IMPA link and replenishment. */
(function(root){
"use strict";
if(!root?.document)return;
const doc=root.document,api=root.KAMBUZ_CONTRACTS,core=root.CREWSTOCK_STORES_CORE,store=api.storage;
const KEY="kambuz_stores_impa_links_v43";
const catalog=()=>root.KAMBUZ_IMPA_DATA?.items||[];
const snapshot=()=>root.CREWSTOCK_STORES_APP.snapshot();
const fmt=n=>n==null?"—":Number(n).toLocaleString("ru-RU",{maximumFractionDigits:3});
const name=i=>[i.brand,i.name].filter(Boolean).join(" ");
const node=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,fn,cls="secondary")=>{const b=node("button",text,cls);b.type="button";b.onclick=fn;return b};
const field=(label,control)=>{const n=node("label",null,"cs42-field");n.append(node("span",label),control);return n};
const input=(value,type="text")=>{const n=node("input");n.type=type;n.value=value??"";return n};
const select=(options,value)=>{const n=node("select");for(const [v,t] of options){const o=node("option",t);o.value=v;n.append(o)}n.value=value??"";return n};
const card=()=>node("div",null,"cs42-card");
function modal(title){
 doc.getElementById("cs43-overlay")?.remove();
 const el=node("div",null,"cs42-overlay");el.id="cs43-overlay";el.style.zIndex="220000";
 const wrap=node("section",null,"cs42-wrap"),head=node("header",null,"cs42-head"),body=node("div"),status=node("p",null,"cs42-status");
 const close=button("×",()=>{if(!el.dataset.busy)el.remove()},"cs42-close");close.setAttribute("aria-label","Закрыть");
 head.append(node("h2",title),close);wrap.append(head,status,body);el.append(wrap);doc.body.append(el);
 return {el,body,info:(text,error=false)=>{status.textContent=text;status.classList.toggle("error",error)}};
}
function ownerOk(){return typeof api.owner==="string"&&/^[0-9a-f-]{36}$/i.test(api.owner)}
function cacheLinks(rows){store.setItem(KEY,JSON.stringify({owner:api.owner,contract:api.active.id,links:rows}))}
function cachedLinks(){try{const a=JSON.parse(store.getItem(KEY)||"null");return a?.owner===api.owner&&a?.contract===api.active.id&&Array.isArray(a.links)?a.links:[]}catch{return []}}
async function readLinks(){
 if(!ownerOk())throw Error("Войди в аккаунт CrewStock");
 if(!api.isContract)return {rows:cachedLinks(),source:"Локальные привязки старого склада"};
 try{
  const c=await api.registryClient(),rows=[];
  for(let offset=0;;offset+=500){const {data,error}=await c.from("crewstock_impa_links").select("contract_id,item_id,code,stock_unit,order_unit,stock_per_order").eq("contract_id",api.active.id).order("item_id").range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)break}
  try{cacheLinks(rows)}catch{}return {rows,source:"Облачные привязки"};
 }catch{return {rows:cachedLinks(),source:"Кэш привязок; может быть устаревшим"}}
}
async function setLink(item,c,factor){
 if(!ownerOk())throw Error("Войди в аккаунт");
 const live=snapshot().items.find(i=>i.id===item.id),latest=catalog().find(x=>String(x.code)===String(c.code));
 if(!live||!core.eligible(live)||live.unit!==item.unit||!latest||latest.uom!==c.uom||!Number.isFinite(factor)||factor<=0||factor>1e6)throw Error("Карточка, единица или фасовка изменилась");
 const row={contract_id:api.active.id,item_id:live.id,code:String(c.code),stock_unit:live.unit,order_unit:c.uom,stock_per_order:factor};
 if(api.isContract){
  const client=await api.registryClient(),{error}=await client.from("crewstock_impa_links").upsert({...row,updated_at:new Date().toISOString()},{onConflict:"contract_id,item_id"});if(error)throw error;
  await readLinks();
 }else cacheLinks([...cachedLinks().filter(x=>x.item_id!==live.id),row]);
}
async function removeLink(id){
 if(!ownerOk())throw Error("Войди в аккаунт");
 if(api.isContract){const c=await api.registryClient(),{data,error}=await c.from("crewstock_impa_links").delete().eq("contract_id",api.active.id).eq("item_id",id).select("item_id");if(error)throw error;if(!data?.length)throw Error("Привязка не удалена: проверь доступность контракта");await readLinks()}
 else cacheLinks(cachedLinks().filter(x=>x.item_id!==id));
}
function openLink(itemId="",initialCode=""){
 const ui=modal("Привязка IMPA");
 if(!ownerOk()){ui.info("Войди в аккаунт",true);return}
 const items=snapshot().items.filter(core.eligible).sort((a,b)=>name(a).localeCompare(name(b),"ru"));
 const opts=[["","Выбрать товар"],...items.map(i=>[i.id,name(i)+" · "+i.unit+" · "+i.category])];
 const pick=select(opts,itemId),search=input(""),results=node("div"),chosen=node("p"),factor=input("");factor.inputMode="decimal";search.placeholder="IMPA-код или название";
 const form=card(),list=card();let code=initialCode,links=cachedLinks();let selected=()=>catalog().find(c=>String(c.code)===String(code));
 function setCurrent(){
  const item=items.find(i=>i.id===pick.value),l=links.find(l=>l.item_id===pick.value);
  if(l&&!initialCode){code=l.code;factor.value=String(l.stock_per_order)}else{if(!initialCode)code="";factor.value=""}
  drawChosen();drawSearch();drawList();
 }
 function drawChosen(){const c=selected(),i=items.find(i=>i.id===pick.value);chosen.textContent=c?"IMPA "+c.code+" · "+(c.ru||c.name)+" · "+c.uom:"Код не выбран";factor.placeholder=i&&c?"Сколько "+i.unit+" в 1 "+c.uom:"Количество"}
 function drawSearch(){results.replaceChildren();const q=search.value.toLowerCase().trim();if(!q){results.append(node("small","Введи шесть цифр кода или часть названия."));return}
  const found=catalog().filter(c=>[c.code,c.name,c.ru].join(" ").toLowerCase().includes(q)).slice(0,30);
  for(const c of found){results.append(button(c.code+" · "+(c.ru||c.name)+" · "+c.uom,()=>{initialCode="";code=c.code;factor.value="";drawChosen()},"secondary full"))}
  if(!found.length)results.append(node("p","Не найдено в текущем каталоге."));
 }
 function drawList(){list.replaceChildren(node("h3","Связанные карточки · "+links.length));for(const l of links){const i=items.find(i=>i.id===l.item_id),c=catalog().find(c=>String(c.code)===String(l.code));if(!i)continue;const b=button(name(i)+" → "+l.code+" · "+fmt(l.stock_per_order)+" "+l.stock_unit+"/"+l.order_unit,()=>{pick.value=i.id;code=l.code;factor.value=String(l.stock_per_order);drawChosen();ui.el.scrollTop=0},"secondary full");list.append(b);if(!c||i.unit!==l.stock_unit||c.uom!==l.order_unit)list.append(node("small","Привязка требует повторной проверки."))}}
 pick.onchange=()=>{if(initialCode){code=initialCode;factor.value="";drawChosen();drawSearch();drawList()}else setCurrent()};search.oninput=drawSearch;
 form.append(field("Карточка склада",pick),field("Найти код IMPA",search),results,chosen,field("Складских единиц в одной единице заказа",factor),node("small","Например: склад в литрах, заказ в канистрах по 5 л → 5. Проверь фактическую фасовку по каталогу/поставщику. Автоматически она не угадывается."));
 const save=button("Сохранить привязку",async()=>{const i=items.find(i=>i.id===pick.value),c=selected(),n=core.num(factor.value);if(!i||!c||!(n>0&&n<=1e6)){ui.info("Выбери товар, код и коэффициент",true);return}save.disabled=true;ui.el.dataset.busy="1";try{await setLink(i,c,n);links=(await readLinks()).rows;drawList();ui.info(api.isContract?"Привязка сохранена на сервере":"Привязка сохранена на устройстве")}catch(e){ui.info(e.message||"Не удалось сохранить",true)}finally{save.disabled=false;delete ui.el.dataset.busy}},"primary full");
 const del=button("Удалить привязку выбранного товара",async()=>{if(!pick.value||!root.confirm("Удалить только связь IMPA? Товар и остатки останутся."))return;del.disabled=true;ui.el.dataset.busy="1";try{await removeLink(pick.value);links=(await readLinks()).rows;initialCode="";setCurrent();ui.info("Привязка удалена")}catch(e){ui.info(e.message,true)}finally{del.disabled=false;delete ui.el.dataset.busy}});
 form.append(save,del);ui.body.append(form,list);setCurrent();
 readLinks().then(r=>{if(!ui.el.isConnected)return;links=r.rows;drawList();ui.info(r.source+(api.isContract?". Изменение требует интернета.":"."));if(!factor.value&&pick.value&&!initialCode){const l=links.find(l=>l.item_id===pick.value);if(l){code=l.code;factor.value=String(l.stock_per_order);drawChosen()}}}).catch(e=>ui.info(e.message,true));
}
function openIssue(prefill=""){
 const ui=modal("Выдача по каютам");const {items}=snapshot();const available=items.filter(i=>core.eligible(i)&&Number(i.qty)>0).sort((a,b)=>name(a).localeCompare(name(b),"ru"));
 const place=input(""),note=input(""),q=input(""),find=input(""),pick=select([],""),basket=new Map();
 place.placeholder="101 / столовая / прачечная";place.maxLength=80;note.maxLength=300;q.inputMode="decimal";find.placeholder="Поиск по названию";
 const form=card(),lines=card(),actions=card();ui.body.append(form,lines,actions);
 function fill(){const s=find.value.toLowerCase().trim(),value=pick.value||prefill;const xs=available.filter(i=>[name(i),i.category].join(" ").toLowerCase().includes(s));const fresh=select([["","Выбрать товар"],...xs.map(i=>[i.id,name(i)+" · "+fmt(i.qty)+" "+i.unit])],value);pick.replaceChildren(...fresh.children);pick.value=xs.some(i=>i.id===value)?value:"";prefill=""}
 find.oninput=fill;fill();
 form.append(node("p","Для белья и другого имущества с возвратом используй отдельный режим: здесь оформляется окончательный расход.","cs42-note"),button("Перейти к выдаче с возвратом",()=>{ui.el.remove();root.CREWSTOCK_ASSETS?.openLoans()}),field("Каюта / помещение / подразделение",place),field("Комментарий (необязательно)",note),field("Найти товар",find),field("Запасы в наличии",pick),field("Количество в складской единице",q));
 const add=button("Добавить к выдаче",()=>{const i=available.find(i=>i.id===pick.value),n=core.num(q.value),total=(basket.get(pick.value)||0)+n;if(!i||!(n>0)||!Number.isFinite(n)||total>Number(i.qty)){ui.info("Проверь товар и доступный остаток",true);return}basket.set(i.id,total);q.value="";draw()},"primary full");form.append(add);
 function draw(){lines.replaceChildren(node("h3","К выдаче · "+basket.size));for(const [id,n] of basket){const i=available.find(i=>i.id===id);const row=node("div",null,"cs42-nav");row.append(node("span",name(i)+" · "+fmt(n)+" "+i.unit),button("Убрать",()=>{basket.delete(id);draw()}));lines.append(row)}if(!basket.size)lines.append(node("small","Добавь химию, расходники, посуду или инвентарь."))}
 const save=button("Подтвердить выдачу",async()=>{const items=[...basket].map(([item_id,quantity])=>({item_id,quantity}));try{core.issueComment(place.value,note.value);if(!items.length)throw Error("Нет позиций к выдаче")}catch(e){ui.info(e.message,true);return}if(!root.confirm("Выдать "+items.length+" поз. · "+place.value.trim()+"? Количество будет списано как обычный расход."))return;save.disabled=true;ui.el.dataset.busy="1";ui.body.inert=true;try{const r=await root.CREWSTOCK_STORES_APP.issue(items,place.value,note.value);basket.clear();ui.body.replaceChildren(node("p","Выдано "+r.count+" поз. "+(r.pending?"Сохранено в очереди синхронизации.":"Сохранено."),"cs42-card"),button("Журнал выдачи",openIssueHistory,"primary full"),button("Новая выдача",()=>openIssue(),"secondary full"));ui.info("Расход учтён один раз.")}catch(e){ui.info(e.message||"Не удалось сохранить выдачу",true)}finally{save.disabled=false;ui.body.inert=false;delete ui.el.dataset.busy}},"primary full");
 actions.append(save);draw();if(!available.length)ui.info("Нет хозяйственных товаров в наличии.");
}
function csv(rows,filename){
 const cell=v=>'"'+String(v??"").replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';
 const a=node("a"),u=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(r=>r.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));a.href=u;a.download=filename;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000);
}
function openIssueHistory(){
 const ui=modal("Журнал выдачи");const q=input(""),list=card(),from=input(core.fmtDay(new Date()).slice(0,7)+"-01","date"),to=input(core.fmtDay(new Date()),"date");q.placeholder="Каюта, помещение, товар";
 ui.body.append(field("С даты",from),field("По дату",to),field("Поиск",q),list);
 const rows=()=>snapshot().ops.filter(o=>o.type==="consumption"&&o.reason===core.REASON&&core.fmtDay(o.created_at)>=from.value&&core.fmtDay(o.created_at)<=to.value&&[o.comment,o.item_name].join(" ").toLowerCase().includes(q.value.toLowerCase().trim())).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 function draw(){const xs=rows();list.replaceChildren(node("h3","Операций · "+xs.length));for(const o of xs.slice(0,200)){const p=node("p");p.append(node("b",o.item_name+" · "+fmt(o.quantity)+" "+o.unit),node("br"),node("small",new Date(o.created_at).toLocaleString("ru-RU")+" · "+o.comment+(o.pending?" · ждёт синхронизации":"")));list.append(p)}if(xs.length>200)list.append(node("small","Первые 200 операций; в CSV все строки периода."));if(!xs.length)list.append(node("small","Нет выдач за период."))}
 const exp=button("Экспорт CSV",()=>csv([["Дата","Товар","Количество","Ед.","Каюта / комментарий","Кто","Статус"],...rows().map(o=>[o.created_at,o.item_name,o.quantity,o.unit,o.comment,o.user_name,o.pending?"Ожидает":"Сохранено"])],"crewstock-cabin-issues.csv"),"primary full");
 ui.body.append(exp);q.oninput=draw;from.onchange=draw;to.onchange=draw;draw();ui.info("По данным текущего устройства и контракта. Удалённые расходы исключаются после синхронизации.");
}
function openForecast(){
 const ui=modal("Заявка на хозснабжение");let links=cachedLinks(),source="Кэш привязок";const days=input("30","number"),cat=select([["Все","Все хозяйственные"],...core.CATS.map(c=>[c,c])],"Все"),list=card(),summary=node("p",null,"cs42-note");
 days.min="1";days.max="90";ui.body.append(field("Запас на сколько дней (1–90)",days),field("Категория",cat),summary,list);
 const draft=()=>root.KAMBUZ_IMPA?.getDraft?.()||[];
 function calculate(){const s=snapshot(),r=core.forecast(s.items,s.ops,api.active,Number(days.value));const rows=r.rows.filter(x=>cat.value==="Все"||x.item.category===cat.value);return {r,rows,plan:core.orderPlan(rows,links,catalog(),draft())}}
 function draw(){try{const {r,rows,plan}=calculate();summary.textContent="История: "+r.sample+" завершённых дней (до 30). "+source+". "+(r.sample<3?"Менее 3 дней: только минимальный запас.":"Для химии и хозтоваров — среднесуточный расход, для посуды и инвентаря — минимальный запас.")+" В расчёте нет уже заказанных поставок; проверь их перед заказом."+(r.unitMismatch?" Несовместимые единицы у "+r.unitMismatch+" поз.; прогноз для них только по минимуму.":"");
 list.replaceChildren(node("h3","Рекомендации · "+rows.filter(x=>x.need>0).length));
 for(const x of rows){const i=x.item,l=links.find(l=>l.item_id===i.id),c=l&&catalog().find(c=>String(c.code)===String(l.code));const n=node("div");n.append(node("b",name(i)+" · "+i.category),node("p","Остаток "+fmt(x.qty)+" "+i.unit+" · минимум "+fmt(x.min)+" · в сутки "+fmt(x.rate)+" · заказать "+fmt(x.need)+" "+i.unit),node("small",l&&c?"IMPA "+l.code+" · "+fmt(l.stock_per_order)+" "+l.stock_unit+"/"+l.order_unit:"Нет подтверждённой привязки IMPA"));if(x.need>0)n.append(button("Проверить привязку",()=>openLink(i.id),"secondary"));list.append(n)}
 if(!rows.length)list.append(node("p","Нет рекомендаций. Укажи минимумы или накопи историю расхода."));
 ui.info("Новых строк IMPA: "+plan.add.length+" · без действующей привязки: "+plan.unlinked.length+" · уже в черновике: "+plan.existing.length);
 }catch(e){ui.info(e.message,true)}}
 const add=button("Добавить рекомендации в черновик IMPA",()=>{try{const {plan}=calculate();if(!plan.add.length){ui.info("Нет новых связанных позиций. Уже существующие строки не заменяются.",true);return}if(!root.confirm("Добавить "+plan.add.length+" кодов в черновик IMPA? "+plan.unlinked.length+" поз. без привязки и "+plan.existing.length+" уже в черновике будут пропущены. Это не отправка заказа."))return;const count=root.KAMBUZ_IMPA.appendSuggested(plan.add);draw();ui.info("Добавлено "+count+" кодов. Проверь количество и фасовку перед экспортом.")}catch(e){ui.info(e.message,true)}},"primary full");
 ui.body.append(add,button("Открыть черновик IMPA",()=>{ui.el.remove();root.KAMBUZ_IMPA.openDraft()}),button("Экспорт расчёта CSV",()=>{try{const {rows}=calculate();csv([["Товар","Категория","Ед.","Остаток","Минимум","Расход/сутки","Дней хватит","Рекомендация"],...rows.map(x=>[name(x.item),x.item.category,x.item.unit,x.qty,x.min,x.rate,x.cover,x.need])],"crewstock-stores-forecast.csv")}catch(e){ui.info(e.message,true)}}));
 days.onchange=draw;cat.onchange=draw;draw();readLinks().then(r=>{if(!ui.el.isConnected)return;links=r.rows;source=r.source;draw()}).catch(e=>ui.info(e.message,true));
}
function openCosts(){
 const ui=modal("Расход хозснабжения"),from=input(core.fmtDay(new Date()).slice(0,7)+"-01","date"),to=input(core.fmtDay(new Date()),"date"),list=card();
 const rows=()=>{const s=snapshot();return core.costGroups(s.items,s.ops,from.value,to.value)};
 function draw(){const xs=rows();list.replaceChildren(node("h3","По известным ценам"));for(const g of xs)list.append(node("b",g.cat+" · "+fmt(g.cost)+" ₽"),node("small","Операций: "+g.count+" · без цены: "+g.missing));ui.info("Провизия не включена. Локальные данные; неотправленные расходы могут не иметь цены.")}
 ui.body.append(field("С даты",from),field("По дату",to),list,button("Экспорт CSV",()=>csv([["Категория","Расход RUB","Операций","Без цены"],...rows().map(g=>[g.cat,g.cost,g.count,g.missing])],"crewstock-stores-cost.csv"),"primary full"));
 from.onchange=draw;to.onchange=draw;draw();
}
root.CREWSTOCK_STORES={openLink,openIssue,openIssueHistory,openForecast,openCosts};
})(typeof window!=="undefined"?window:null);