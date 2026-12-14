/* CrewStock 4.2 invoice parsing and validation. No network or storage side effects. */
(function(root){
"use strict";
const CATS=["Продукты","Химия","Хозтовары","Посуда","Инвентарь"];
const UNITS=["шт.","бут.","упак.","рулон","пачка","кг","г","л","мл","компл.","короб","мешок","канистра"];
const clean=v=>String(v??"").trim();
const norm=v=>clean(v).toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ");
const aliases={
 "шт.":["шт","штука","штук","pc","pcs","piece","pieces","ea","each","unit"],
 "кг":["кг","kg","kgs","kilogram","kilograms"],"г":["г","гр","g","gram"],
 "л":["л","l","ltr","ltrs","liter","litre","liters","litres"],"мл":["мл","ml"],
 "бут.":["бут","бутылка","bottle","bottles","btl"],"упак.":["уп","упак","упаковка","pack","packs","pkt","package"],
 "рулон":["рул","рулон","roll","rolls"],"пачка":["пачка"],"компл.":["компл","комплект","set","sets"],
 "короб":["короб","коробка","box","boxes","case","carton","ctn"],"мешок":["мешок","bag","bags"],"канистра":["канистра","canister"]
};
function unit(v){const s=norm(v).replace(/\.$/,"");for(const [k,x] of Object.entries(aliases))if(x.includes(s)||k.replace(/\.$/,"")===s)return k;return clean(v)}
function number(v,optional=false){
 if(v==null||clean(v)===""){if(optional)return null;throw Error("Пустое число")}
 if(typeof v==="number"){if(!Number.isFinite(v))throw Error("Некорректное число");return v}
 const s=clean(v).replace(/[\s\u00a0\u202f]/g,"");
 if(!/^[+-]?\d+(?:[.,]\d+)?$/.test(s))throw Error("Некорректное число: "+clean(v));
 const n=Number(s.replace(",","."));if(!Number.isFinite(n))throw Error("Некорректное число");return n;
}
function csv(text,delim){
 text=String(text).replace(/^\uFEFF/,"");if(!delim){const candidates=[";","\t",","].map(c=>{try{const rows=csv(text,c),d=detect(rows);return {c,score:d.score,cols:rows.slice(0,40).reduce((n,r)=>Math.max(n,r.length),0)}}catch{return {c,score:-1,cols:0}}});candidates.sort((a,b)=>b.score-a.score||b.cols-a.cols);delim=candidates[0].c}
 const rows=[];let row=[],s="",quoted=false;
 const push=()=>{row.push(s);s="";if(row.length>80)throw Error("Слишком много столбцов")};
 const finish=()=>{push();rows.push(row);row=[];if(rows.length>1500)throw Error("Слишком много строк; раздели файл")};
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){s+='"';i++}else if(quoted||s==="")quoted=!quoted;else s+=c}else if(!quoted&&c===delim)push();else if(!quoted&&(c==="\n"||c==="\r")){if(c==="\r"&&text[i+1]==="\n")i++;finish()}else s+=c}
 if(quoted)throw Error("CSV: незакрытая кавычка");if(s||row.length)finish();return rows;
}
const headers={
 name:["наименование","название","товар","продукт","описание","наименование товара","description","item","item name","product","product name","material description","goods","particulars"],
 qty:["количество","кол-во","кол во","факт","фактическое количество","qty","quantity","delivered qty","delivered quantity","received qty","actual qty","q'ty"],
 unit:["ед","ед.","ед. изм.","единица","единица измерения","ед. измерения","unit","uom","u/m","unit of measure"],
 price:["цена","цена за ед.","цена за единицу","цена без ндс","unit price","price","rate","unit cost"],
 amount:["сумма","стоимость","всего","сумма без ндс","amount","total","line total","total price","extended price"],
 category:["категория","category"]
};
function mapping(row){const m={};for(const [k,names] of Object.entries(headers)){const matches=row.map((v,i)=>names.includes(norm(v))?i:-1).filter(i=>i>=0);m[k]=matches.length===1?matches[0]:-1}return m}
function detect(rows){let best={header:0,score:-1,map:mapping(rows[0]||[])};rows.slice(0,40).forEach((r,i)=>{const m=mapping(r),score=Object.keys(m).filter(k=>m[k]>=0).reduce((s,k)=>s+(["name","qty","unit"].includes(k)?3:1),0);if(score>best.score)best={header:i,score,map:m}});return best}
function match(items,name,u){
 const n=norm(name);if(!n||!clean(u))return null;
 const matches=items.filter(i=>(norm(i.name)===n||norm([i.brand,i.name].filter(Boolean).join(" "))===n)&&unit(i.unit)===unit(u));
 return matches.length===1?matches[0]:null;
}
function rowsFrom(rows,h,m,items,uid){
 if(!Number.isInteger(h)||h<0||h>=rows.length||["name","qty","unit"].some(k=>!Number.isInteger(m[k])||m[k]<0)||new Set(Object.values(m).filter(i=>i>=0)).size!==Object.values(m).filter(i=>i>=0).length)throw Error("Укажи разные столбцы названия, количества и единицы");
 const lines=[];
 for(let i=h+1;i<rows.length;i++){
  const r=rows[i];if(!r.some(v=>clean(v)))continue;
  const get=k=>m[k]>=0?clean(r[m[k]]):"";
  const name=get("name"),source_unit=get("unit"),q=get("qty"),found=match(items,name,source_unit),category=get("category");
  // Include nonempty rows even when no name/quantity; user must explicitly skip totals and footers.
  lines.push({row:i+1,source_name:name,source_qty:q,source_unit,unit_price:get("price"),amount:get("amount"),category:CATS.includes(category)?category:"",name,stock_unit:found?found.unit:unit(source_unit),stock_qty:found?q:"",item_id:found?found.id:"",new_id:uid(),operation_id:uid(),skip:false});
 }
 if(!lines.length||lines.length>300)throw Error("Накладная должна содержать 1–300 строк. Выбери нужный лист или раздели файл.");
 return lines;
}
// Decimal arithmetic matches PostgreSQL numeric round for nonnegative invoice amounts.
function decimal(v){
 const s=String(v),m=s.match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);
 if(!m)throw Error("Некорректное денежное число");
 const scale=(m[2]||"").length-Number(m[3]||0);
 if(Math.abs(scale)>100)throw Error("Слишком высокая точность");
 let n=BigInt(m[1]+(m[2]||""));return scale<0?{n:n*10n**BigInt(-scale),s:0}:{n,s:scale};
}
function add(a,b){const s=Math.max(a.s,b.s);return {n:a.n*10n**BigInt(s-a.s)+b.n*10n**BigInt(s-b.s),s}}
function multiply(a,b){return {n:a.n*b.n,s:a.s+b.s}}
function cents(a){if(a.s<=2)return a.n*10n**BigInt(2-a.s);const d=10n**BigInt(a.s-2);return (a.n+d/2n)/d}
function money(n){if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error("Сумма превышает безопасную точность");return Number(n)/100}
const product2=(a,b)=>money(cents(multiply(decimal(a),decimal(b))));
function linePayload(r,items){
 const q=number(r.source_qty),stock=number(r.stock_qty);
 if(!(q>0&&q<=1e8&&stock>0&&stock<=1e8)||!clean(r.source_unit))throw Error("Укажи положительные количества и единицу поставки");
 const price=number(r.unit_price,true),amt=number(r.amount,true);
 if(price!==null&&!(price>=0&&price<=1e9)||amt!==null&&!(amt>=0&&amt<=1e12))throw Error("Цена или сумма вне допустимого диапазона");
 if(price!==null&&amt!==null&&Math.abs(amt-product2(q,price))>0.02000001)throw Error("Цена × количество не совпадает с суммой");
 const create=r.item_id==="__new",item=items.find(i=>i.id===r.item_id);
 if(create){if(!clean(r.name)||!CATS.includes(r.category)||!UNITS.includes(r.stock_unit))throw Error("Укажи название, категорию и единицу новой карточки")}
 else if(!item||item.unit!==r.stock_unit)throw Error("Выбери карточку склада и проверь её единицу");
 return {item_id:create?r.new_id:item.id,operation_id:r.operation_id,create_item:create,name:create?clean(r.name):item.name,category:create?r.category:item.category,source_name:clean(r.source_name),source_unit:clean(r.source_unit),source_qty:q,stock_unit:r.stock_unit,stock_qty:stock,unit_price:price,amount:amt};
}
function payload(d,items,contract){
 if(!contract||contract==="legacy")throw Error("Проведение накладных с ценами доступно в новом контракте");
 const date=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||"")&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
 const rate=number(d.rate);
 if(!d.supplier_id||!clean(d.number)||clean(d.number).length>150||!date(d.date)||!date(d.rate_date)||!/^[A-Z]{3}$/.test(d.currency)||!(rate>0&&rate<=1e6)||d.currency==="RUB"&&rate!==1)throw Error("Проверь поставщика, номер, даты, валюту и курс");
 const rows=d.lines.filter(r=>!r.skip),lines=[],seen=new Set(),newNames=new Set();
 if(!rows.length||rows.length>300)throw Error("Нет строк для проведения");
 for(const r of rows){try{const p=linePayload(r,items);if(seen.has(p.item_id))throw Error("Один товар указан несколько раз. Объедини его строки.");seen.add(p.item_id);if(p.create_item){const k=[norm(p.name),p.category,p.stock_unit].join("|");if(newNames.has(k))throw Error("Повтор новой карточки");newNames.add(k)}lines.push(p)}catch(e){throw Error("Строка "+r.row+": "+e.message)}}
 return {p_id:d.id,p_contract_id:contract,p_supplier_id:d.supplier_id,p_number:clean(d.number),p_date:d.date,p_currency:d.currency,p_rate:rate,p_rate_date:d.rate_date,p_lines:lines};
}
function totals(lines,rate){let original={n:0n,s:0},rub=0n,unpriced=0;for(const p of lines){const a=p.amount??(p.unit_price==null?null:product2(p.source_qty,p.unit_price));if(a===null){unpriced++;continue}const d=decimal(a);original=add(original,d);rub+=cents(multiply(d,decimal(rate)))}return {original:money(cents(original)),rub:money(rub),unpriced}}
const api={CATS,UNITS,clean,norm,unit,number,csv,mapping,detect,match,rowsFrom,linePayload,payload,totals};
if(typeof module!=="undefined"&&module.exports)module.exports=api;
if(root)root.CREWSTOCK_SUPPLY_CORE=api;
})(typeof window!=="undefined"?window:null);
