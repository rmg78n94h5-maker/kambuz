(()=>{
  const VERSION="1.1.6";
  const DATA=window.KAMBUZ_IMPA_DATA||{items:[],sections:{}};
  const KEY_DRAFT="kambuz_impa_draft_v1";
  const KEY_FAV="kambuz_impa_favorites_v1";
  const KEY_VESSEL="kambuz_impa_vessel";
  const $=(s,r=document)=>r.querySelector(s);
  const $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=s=>String(s??"").replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
  const read=(k,f)=>{try{return JSON.parse(window.KAMBUZ_CONTRACTS.storage.getItem(k)||"null")??f}catch{return f}};
  const write=(k,v)=>window.KAMBUZ_CONTRACTS.storage.setItem(k,JSON.stringify(v));
  const norm=s=>String(s||"").toLowerCase().replace(/ё/g,"е").replace(/×/g,"x").replace(/[^a-zа-я0-9]+/gi," ").trim();
  const today=()=>new Date().toISOString().slice(0,10);
  const fileDate=()=>today();
  const iconOf=i=>({"Кухня":"🍳","Посуда":"🍽","Оборудование":"⚙","Уборка":"🧽","Химия":"🧴","Бельё":"🛏","Санузлы":"🚿","Расходники":"▦"})[i.category]||"⚓";
  const labelSection=s=>DATA.sections?.[s]||("Section "+s);
  let root=null;
  const PAGE_SIZE=120;
  const state={view:"catalog",query:"",category:"Все",selected:null,catalogScroll:0,limit:PAGE_SIZE};

  function draft(){return read(KEY_DRAFT,[])}
  function favs(){return new Set(read(KEY_FAV,[]))}
  function saveDraft(v){write(KEY_DRAFT,v);render()}
  function saveFavs(set){write(KEY_FAV,[...set]);render()}
  function lineCount(){return draft().length}
  function totalQty(){return draft().reduce((s,x)=>s+Number(x.qty||0),0)}
  const SEARCH_CACHE=new WeakMap();
  function itemSearchBlob(i){
    let v=SEARCH_CACHE.get(i);
    if(v!==undefined)return v;
    v=norm([i.code,i.name,i.ru,i.audit_display_ru,...(i.audit_params_525||[]),i.category,i.section,...(i.aliases||[])].join(" "));
    SEARCH_CACHE.set(i,v);
    return v;
  }
  function filteredItems(){
    const q=norm(state.query);
    const f=favs();
    return DATA.items.filter(i=>{
      // Search is always global. Category chips are for browsing, not a hidden restriction.
      if(q){
        const words=q.split(/\s+/).filter(Boolean);
        const blob=itemSearchBlob(i);
        return words.every(w=>blob.includes(w));
      }
      if(state.category==="Избранное")return f.has(i.code);
      if(state.category==="Нужна сверка")return !!i.audit_order_review;
      if(state.category==="Без полного перевода")return i.audit_ru_kind!=="descriptive";
      if(state.category!=="Все"&&i.category!==state.category)return false;
      return true;
    });
  }
  function schematic(i){
    const paths={
      bag:'<path d="M25 14h30l-5 12 13 40H17l13-40Z"/><path d="M30 26h20"/>',
      peg:'<path d="m18 13 12 4 31 44-9 6L20 26Z"/><path d="m62 13-12 4-31 44 9 6 32-41Z"/>',
      coil:'<ellipse cx="40" cy="38" rx="27" ry="20"/><ellipse cx="40" cy="38" rx="18" ry="12"/><ellipse cx="40" cy="38" rx="9" ry="5"/><path d="M64 46 72 66"/>',
      hanger:'<path d="M40 23c-7-8 9-14 9-4v7L72 44v8H8v-8l32-21Z"/>',
      basket:'<path d="M12 27h56L61 62H19Z"/><path d="M24 27 33 12M56 27 47 12M28 34v21M40 34v21M52 34v21"/>',
      pad:'<path d="m12 27 47-8 10 34-48 8Z"/><path d="m23 32 30-5m-26 14 29-5m-26 14 29-5"/>',
      sponge:'<rect x="13" y="23" width="54" height="34" rx="5"/><path d="M13 44h54"/><circle cx="27" cy="33" r="2"/><circle cx="43" cy="31" r="2"/>',
      holder:'<rect x="14" y="48" width="52" height="14" rx="4"/><path d="M25 48V33c0-15 30-15 30 0v15"/>',
      brush:'<path d="M45 15 33 49"/><rect x="26" y="43" width="20" height="15" rx="4"/><path d="m28 58-3 10m8-10-1 10m7-10 1 10m5-10 3 10"/>',
      box:'<path d="M10 31 49 17 70 30v28L31 70 10 57Z"/><path d="m10 31 21 13 39-14M31 44v26"/>',
      paper:'<rect x="15" y="20" width="48" height="37" rx="2"/><path d="m21 26 48 0v37H21"/>',
      roll:'<ellipse cx="36" cy="21" rx="21" ry="9"/><path d="M15 21v36c0 12 42 12 42 0V21M57 28h10v33H46"/><ellipse cx="36" cy="21" rx="6" ry="3"/>',
      plunger:'<path d="M40 12v35M40 47c-14 0-22 8-24 18h48c-2-10-10-18-24-18Z"/>',
      mop:'<path d="M47 10 34 52M34 52l-19 15m19-15-9 18m9-18 2 19m-2-19 14 15m-14-15 23 10"/>',
      bucket:'<path d="M15 26h50L58 65H22Z"/><path d="M20 26c0-25 40-25 40 0M49 32v20h12"/>',
      mat:'<path d="M11 24h58v34H11Z"/><path d="M17 31h46M17 38h46M17 45h46M17 52h46"/>'
    };
    const shape=paths[i.audit_kind];if(!shape)return "";
    return '<div style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;color:#64818b"><svg viewBox="0 0 80 80" width="70%" height="70%" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'+shape+'</svg><small style="font-size:9px;line-height:1">Схема типа</small></div>';
  }
  function auditLabel(i){return i.audit_modern?(i.audit_order_review?"Онлайн-код подтверждён · уточнить у поставщика":"Онлайн-каталог проверен"):i.audit_order_review?"Нужна сверка":i.audit_status==="edition_checked"?"Историческая таблица проверена":i.audit_status==="supplier_record"?"Позиция из списка поставщика":"Источник не подтверждён"}
  function auditDetails(i){
    let h='<div class="impa-visual-note"><b>'+auditLabel(i)+'</b>';
    if(i.audit_page)h+='<br>Marine Stores Guide, 3-е изд., 1998 · PDF стр. '+esc(i.audit_page)+' (раздел '+esc(i.audit_printed)+')';
    if(i.audit_note)h+='<br>'+esc(i.audit_note);
    if(i.audit_correction)h+='<br>'+esc(i.audit_correction);
    if(i.audit_edition_record)h+='<br><b>Издание 1998 г.:</b> '+esc(i.audit_edition_record.ru)+' · '+esc(i.audit_edition_record.uom);
    if(i.audit_original&&(i.audit_original.name!==i.name||i.audit_original.uom!==i.uom))h+='<br>Прежняя запись: '+esc(i.audit_original.name)+' · '+esc(i.audit_original.uom);
    if(i.audit_public_candidate)h+='<br>Публичная запись для сверки: '+esc(i.audit_public_candidate.ru)+' · '+esc(i.audit_public_candidate.uom)+' <a href="'+esc(i.audit_public_candidate.url)+'" target="_blank" rel="noopener noreferrer">Источник</a>';
    if(i.audit_modern)h+='<br><b>ShipServ IMPA:</b> <a href="'+esc(i.audit_modern.url)+'" target="_blank" rel="noopener noreferrer">Источник · '+esc(i.audit_modern.checked)+'</a>';
    if(i.audit_supplier&&(i.audit_comparison==="different"||i.audit_order_review))h+='<br>Список поставщика: '+esc(i.audit_supplier.name)+' · '+esc(i.audit_supplier.uom);
    if(i.audit_ru_kind==="structured_source"||i.audit_ru_kind==="legacy_ru_unverified"||i.audit_ru_kind==="keyword_or_short"||i.audit_ru_kind==="type_only")h+='<br>Русское название и извлечённые параметры; не полный ручной перевод. Английское описание сохранено.';
    if(i.audit_ru_type&&i.audit_ru_type!==i.ru)h+='<br>Тип: '+esc(i.audit_ru_type);
    if(i.audit_unit_ru)h+='<br>Единица заказа: '+esc(i.audit_unit_ru);
    if(i.audit_scan_codes?.length&&!i.audit_page)h+='<br>Код распознан в текстовом слое PDF: стр. '+esc(i.audit_scan_codes.join(", "))+'; модель и единица вручную не проверены.';
    else if(i.audit_scan_prefix?.length&&!i.audit_page)h+='<br>Похожие коды (только префикс): PDF стр. '+esc(i.audit_scan_prefix.join(", "))+'; точное совпадение не подтверждено.';
    if(i.audit_bulk_presence===false)h+='<br>Нет совпадения в загруженном списке поставщика.';
    if(i.audit_ru_kind==="missing")h+='<br>Русского названия пока нет.';
    if(i.audit_ru_kind==="not_reviewed"||i.audit_ru_kind==="legacy_ru_unverified")h+='<br>Русское описание ещё не сверено вручную.';
    return h+'</div>';
  }
  function imageHtml(i,cls="impa-thumb"){
    if(i.audit_critical||!window.CREWSTOCK_OFFLINE.isOnline()||!i.image)return '<div class="'+cls+'">'+(schematic(i)||'<span>'+esc(iconOf(i))+'</span>')+'</div>';
    const fallback="";
    const priority=cls==="impa-product-image"?' loading="eager" fetchpriority="high"':' loading="lazy"';
    return '<div class="'+cls+'"><img data-impa-img data-impa-code="'+esc(i.code)+'" data-impa-icon="'+esc(iconOf(i))+'"'+priority+' decoding="async" src="'+esc(i.image)+'"'+fallback+' alt="'+esc(i.name||("IMPA "+i.code))+'"></div>';
  }
  function imageLabel(i){
    if(i.audit_critical)return '<div class="impa-image-source">Изображение скрыто: модель не подтверждена</div>';
    if(!window.CREWSTOCK_OFFLINE.isOnline())return '<div class="impa-image-source">Офлайн: схема типа или значок, не фото конкретной модели</div>';
    if(!i.image_label)return '<div class="impa-image-source">Внешняя иллюстрация · соответствие не проверено</div>';
    const isPhoto=i.image_kind==="supplier-photo"||i.image_kind==="representative-photo";
    const kind=i.image_kind==="representative-photo"?"Пример":isPhoto?"Фото":"Иллюстрация";
    return '<div class="impa-image-source '+(isPhoto?"photo":"illustration")+'"><span>'+kind+'</span><b>'+esc(i.image_label)+' · соответствие не проверено</b></div>';
  }
  function thumb(i,cls="impa-thumb"){return imageHtml(i,cls)}
  function bindImages(scope=root){
    $$("[data-impa-img]",scope).forEach(img=>{
      const paintPlaceholder=()=>{
        const wrap=img.parentElement;
        if(wrap){const item=DATA.items.find(i=>i.code===img.dataset.impaCode);wrap.innerHTML=(item&&schematic(item))||'<span class="impa-local-placeholder">'+esc(img.dataset.impaIcon||"⚓")+'</span>';if(wrap.parentElement?.classList.contains("impa-product-media")){const note=root?.querySelector(".impa-image-source");if(note)note.textContent="Схема типа или значок; фотография недоступна";}}
      };
      const fail=()=>{
        const fallback=img.dataset.impaFallback;
        if(fallback&&img.src!==fallback){
          img.dataset.impaFallback="";
          img.src=fallback;
          return;
        }
        paintPlaceholder();
      };
      img.onerror=fail;
      img.onload=()=>{
        // Some ShipServ URLs return a tiny generic question-mark bitmap with HTTP 200.
        // Do not treat that as a valid catalogue image.
        if(img.naturalWidth>0&&img.naturalHeight>0&&img.naturalWidth<=80&&img.naturalHeight<=80)fail();
      };
      // Safari may complete a cached request before handlers are attached.
      if(img.complete){
        if(img.naturalWidth===0)fail();
        else if(img.naturalWidth<=80&&img.naturalHeight<=80)fail();
      }
    });
  }
  function shell(){
    return `<div class="impa-screen">
      <div class="impa-top">
        <div class="impa-head">
          <button type="button" data-impa-navback aria-label="${state.view==="catalog"?"Закрыть каталог":"Назад в каталог"}">‹</button>
          <div class="impa-head-title"><b>IMPA · Камбуз и быт</b><small>${DATA.items.length} позиций · офлайн-каталог</small></div>
          <button type="button" data-impa-draft aria-label="Заявка">▤</button>
        </div>
        <div class="impa-search">
          <span>⌕</span>
          <input id="impa-search" autocomplete="off" inputmode="search" placeholder="Код IMPA, название или слово" value="${esc(state.query)}">
          <button type="button" data-impa-clear ${state.query?"":"hidden"}>✕</button>
        </div>
        <div class="impa-chips">
          ${["Все","Кухня","Посуда","Оборудование","Расходники","Уборка","Химия","Бельё","Санузлы","Избранное","Нужна сверка","Без полного перевода"].map(c=>`<button class="impa-chip ${state.category===c?"active":""}" type="button" data-impa-cat="${esc(c)}">${esc(c)}</button>`).join("")}
        </div>
      </div>
      <div class="impa-body" id="impa-body"></div>
      ${lineCount()?`<div class="impa-draftbar"><div><b>Заявка · ${lineCount()} позиций</b><small>Количество: ${totalQty()}</small></div><button type="button" data-impa-draft>Открыть →</button></div>`:""}
    </div>`;
  }
  function catalogHtml(){
    const all=filteredItems();
    const items=all.slice(0,state.limit);
    const left=Math.max(0,all.length-items.length);
    return `
      <div class="impa-intro"><small>Судовой справочник</small><b>Только камбуз и быт</b><p>Продукты, одежда, малярка и техническая химия убраны. Поиск по всему каталогу. ${DATA.audit?("Автопроверка: "+(DATA.audit.allReviewed||DATA.items.length)+" · вручную по изданию 1998: "+DATA.audit.checked+" · онлайн: "+(DATA.audit.modernChecked||0)+" · требуют сверки: "+(DATA.audit.reviewRequired||0)):""}. Совпадение с прежним списком не подтверждает актуальность. Русские параметры извлечены из английских строк; полный ручной перевод не заявлен.</p></div>
      <div class="impa-section-head"><div><b>${state.query?"Поиск":state.category==="Все"?"Каталог":esc(state.category)}</b><small>${all.length} найдено · показано ${items.length}</small></div><small>IMPA</small></div>
      <div class="impa-grid">
      ${items.length?items.map(i=>`<article class="impa-item" data-impa-item="${esc(i.code)}">
        ${thumb(i)}
        <div class="impa-meta">
          <div class="impa-code">IMPA ${esc(i.code)} <i>${esc(i.uom)}</i></div>
          <b>${esc(i.audit_display_ru||i.ru||i.name)}</b>
          <p>${esc(i.name)}</p>
          <small>${esc(i.category)} · ${esc(labelSection(i.section))}</small>${i.audit_order_review?'<small style="color:#a46b18">⚠ Нужна сверка</small>':""}
        </div>
        <button class="impa-add" type="button" data-impa-add="${esc(i.code)}" aria-label="Добавить">＋</button>
      </article>`).join(""):'<div class="impa-empty"><b>Ничего не нашёл</b>Попробуй другой код или русское название.</div>'}
      </div>
      ${left?'<button class="impa-secondary impa-load-more" type="button" data-impa-more>Показать ещё · осталось '+left+'</button>':""}`;
  }
  function productHtml(i){
    const f=favs(),inFav=f.has(i.code);
    return `
      <button class="impa-secondary" style="width:auto;padding:0 14px;margin-bottom:10px" type="button" data-impa-back>← Каталог</button>
      <div class="impa-product-media">${i.image?imageHtml(i,"impa-product-image"):'<span>'+esc(iconOf(i))+'</span>'}</div>
      ${imageLabel(i)}
      ${i.audit_photo_verified?'':'<div class="impa-visual-note">Изображение справочное. Модель и размер сверяй по коду и описанию.</div>'}
      <div class="impa-product-code">IMPA ${esc(i.code)}</div>
      <h2 class="impa-product-title">${esc(i.audit_display_ru||i.ru||i.name)}</h2>
      <p class="impa-product-ru">${esc(i.name)}</p>
      <div class="impa-pills"><span>${esc(i.category)}</span><span>Section ${esc(i.section)}</span>${i.legacy?'<span>Ранее заказывали</span>':""}</div>
      ${i.audit_params_525?.length?'<div class="impa-visual-note"><b>Параметры из английского описания</b><br>'+i.audit_params_525.map(esc).join(" · ")+'</div>':""}
      ${auditDetails(i)}
      <div class="impa-info-grid">
        <div><small>Единица заказа</small><b>${esc(i.uom)}</b></div>
        <div><small>Раздел IMPA</small><b>${esc(labelSection(i.section))}</b></div>
      </div>
      ${i.audit_pack?'<div class="impa-visual-note"><b>Фасовка поставки:</b> '+esc(i.audit_pack.quantity)+' шт. / коробка. В заявке количество указывается в штуках, не коробках.</div>':""}
      ${i.audit_related_code?'<div class="impa-visual-note">Связанная позиция: IMPA '+esc(i.audit_related_code)+'</div>':""}
      ${i.audit_voltage?'<div class="impa-visual-note"><b>Напряжение по каталогу:</b> '+esc(i.audit_voltage)+(i.audit_power?' · '+esc(i.audit_power):'')+'</div>':""}
      ${i.audit_order_note?'<div class="impa-visual-note">'+esc(i.audit_order_note)+'</div>':""}
      ${i.audit_set_count?'<div class="impa-visual-note">В комплекте '+esc(i.audit_set_count)+' изделий. В заявке количество указывается в комплектах (SET).</div>':""}
      ${i.audit_order_contents?'<div class="impa-visual-note"><b>Содержимое единицы заказа:</b> '+esc(i.audit_order_contents)+'</div>':""}
      ${i.audit_safety_note?'<div class="impa-visual-note"><b>Безопасность:</b> '+esc(i.audit_safety_note)+'</div>':""}
      <button class="impa-primary" type="button" data-impa-add="${esc(i.code)}">＋ В заявку</button>
      <button class="impa-secondary" style="margin-top:8px" type="button" data-impa-link="${esc(i.code)}">Связать со складом</button>
      <button class="impa-secondary" style="margin-top:8px" type="button" data-impa-fav="${esc(i.code)}">${inFav?"♥ Убрать из избранного":"♡ В избранное"}</button>
    `;
  }
  function draftHtml(){
    const d=draft();
    const sections=new Set(d.map(x=>x.section)).size;
    return `
      <button class="impa-secondary" style="width:auto;padding:0 14px;margin-bottom:10px" type="button" data-impa-back>← Каталог</button>
      <div class="impa-section-head"><div><b>Черновик заявки</b><small>Можно редактировать до выгрузки</small></div><small>${d.length} поз.</small></div>
      <div class="impa-summary"><div><small>Позиций</small><b>${d.length}</b></div><div><small>Разделов</small><b>${sections}</b></div></div>
      <div class="impa-draft-list">
      ${d.length?d.map((x,n)=>`<div class="impa-draft-row">
        ${thumb(x,"impa-thumb")}
        <div><b>${n+1}. IMPA ${esc(x.code)} · ${esc(x.ru||x.name)}</b><small>${esc(x.name)} · ${esc(x.qty)} ${esc(x.uom)}${x.comment?' · '+esc(x.comment):""}</small></div>
        <div class="impa-row-actions"><button type="button" data-impa-edit="${esc(x.code)}">✎</button><button class="danger" type="button" data-impa-remove="${esc(x.code)}">⌫</button></div>
      </div>`).join(""):'<div class="impa-empty"><b>Заявка пустая</b>Добавь позиции из каталога кнопкой «＋».</div>'}
      </div>
      ${d.length?'<button class="impa-primary" type="button" data-impa-export>Сформировать файл</button><button class="impa-secondary" style="margin-top:8px" type="button" data-impa-clear-draft>Очистить черновик</button>':""}
    `;
  }
  function rememberCatalogScroll(){
    const body=$("#impa-body",root);
    if(state.view==="catalog"&&body)state.catalogScroll=body.scrollTop||0;
  }
  function goCatalog({restore=true}={}){
    state.view="catalog";state.selected=null;render();
    if(restore)requestAnimationFrame(()=>{const body=$("#impa-body",root);if(body)body.scrollTop=state.catalogScroll||0});
  }
  function headerBack(){
    if(state.view==="catalog"){close();return}
    goCatalog();
  }
  function render(){
    if(!root)return;
    root.innerHTML=shell();
    const body=$("#impa-body",root);
    body.innerHTML=state.view==="draft"?draftHtml():state.view==="product"&&state.selected?productHtml(state.selected):catalogHtml();
    bind();
  }
  function bind(){
    const search=$("#impa-search",root);
    if(search)search.oninput=e=>{state.query=e.target.value;state.catalogScroll=0;state.limit=PAGE_SIZE;const b=$("[data-impa-clear]",root);if(b)b.hidden=!state.query;state.view="catalog";$("#impa-body",root).innerHTML=catalogHtml();bindBody()};
    $$("[data-impa-navback]",root).forEach(b=>b.onclick=headerBack);
    $$("[data-impa-draft]",root).forEach(b=>b.onclick=()=>{rememberCatalogScroll();state.view="draft";state.selected=null;render()});
    $$("[data-impa-cat]",root).forEach(b=>b.onclick=()=>{state.category=b.dataset.impaCat;state.catalogScroll=0;state.limit=PAGE_SIZE;state.view="catalog";state.selected=null;render()});
    const clear=$("[data-impa-clear]",root);if(clear)clear.onclick=()=>{state.query="";state.catalogScroll=0;state.limit=PAGE_SIZE;state.view="catalog";render();setTimeout(()=>$("#impa-search",root)?.focus(),0)};
    bindBody();
  }
  function bindBody(){
    $$("[data-impa-item]",root).forEach(el=>el.onclick=e=>{if(e.target.closest("[data-impa-add]"))return;const i=DATA.items.find(x=>x.code===el.dataset.impaItem);if(i){rememberCatalogScroll();state.selected=i;state.view="product";render()}});
    $$("[data-impa-add]",root).forEach(b=>b.onclick=e=>{e.stopPropagation();const i=DATA.items.find(x=>x.code===b.dataset.impaAdd);if(i)editLine(i)});
    $$("[data-impa-link]",root).forEach(b=>b.onclick=()=>{const code=b.dataset.impaLink;close();window.CREWSTOCK_STORES?.openLink("",code)});
    $$("[data-impa-back]",root).forEach(b=>b.onclick=()=>goCatalog());
    $$("[data-impa-fav]",root).forEach(b=>b.onclick=()=>{const f=favs(),code=b.dataset.impaFav;f.has(code)?f.delete(code):f.add(code);saveFavs(f)});
    $$("[data-impa-edit]",root).forEach(b=>b.onclick=()=>{const line=draft().find(x=>x.code===b.dataset.impaEdit),i=DATA.items.find(x=>x.code===b.dataset.impaEdit)||line;if(i)editLine(i,line)});
    $$("[data-impa-remove]",root).forEach(b=>b.onclick=()=>saveDraft(draft().filter(x=>x.code!==b.dataset.impaRemove)));
    $$("[data-impa-clear-draft]",root).forEach(b=>b.onclick=()=>{if(confirm("Очистить весь черновик заявки?"))saveDraft([])});
    $$("[data-impa-export]",root).forEach(b=>b.onclick=exportSheet);
    const more=$("[data-impa-more]",root);
    if(more)more.onclick=()=>{
      const body=$("#impa-body",root),y=body?.scrollTop||0;
      state.limit+=PAGE_SIZE;
      if(body){body.innerHTML=catalogHtml();bindBody();requestAnimationFrame(()=>{body.scrollTop=y})}
    };
    bindImages(root);
  }
  function editLine(i,existing=null){
    const old=existing||draft().find(x=>x.code===i.code);
    const variants=[{name:i.name,uom:i.uom,ru:i.ru,label:"Текущая карточка"}];
    if(!i.audit_modern&&i.audit_supplier&&(i.audit_supplier.name!==i.name||i.audit_supplier.uom!==i.uom))variants.push({...i.audit_supplier,ru:"",label:"Список поставщика"});
    if(old&&!variants.some(v=>v.name===old.name&&v.uom===old.uom))variants.push({name:old.name,uom:old.uom,ru:old.ru,label:"Сохранённая заявка"});
    const previous=old?variants.findIndex(v=>v.name===old.name&&v.uom===old.uom):-1;
    const mustChoose=!!i.audit_order_review&&!old;
    const back=document.createElement("div");back.className="impa-sheetback";
    back.innerHTML=`<div class="impa-sheet">
      <div class="impa-sheet-handle"></div>
      <h3>${esc(i.audit_display_ru||i.ru||i.name)}</h3><p>IMPA ${esc(i.code)} · ${esc(i.name)}</p>
      ${i.audit_order_review?auditDetails(i):""}
      ${i.audit_order_contents?'<div class="impa-note">В одной единице заказа: '+esc(i.audit_order_contents)+'.</div>':""}
      ${i.audit_safety_note?'<div class="impa-note">'+esc(i.audit_safety_note)+'</div>':""}
      ${i.audit_set_count?'<div class="impa-note">Количество в комплектах (SET), в одном комплекте '+esc(i.audit_set_count)+' изделий.</div>':""}
      ${i.audit_voltage?'<div class="impa-note"><b>Напряжение: '+esc(i.audit_voltage)+'</b></div>':""}
      ${i.audit_order_note?'<div class="impa-note">'+esc(i.audit_order_note)+'</div>':""}
      ${i.audit_pack?'<div class="impa-note">Указывай количество в штуках. Стандартная упаковка: '+esc(i.audit_pack.quantity)+' шт. в коробке.</div>':""}
      <div class="impa-field"><label>Описание и единица заказа</label><select id="impa-variant" style="width:100%;min-height:44px">${mustChoose?'<option value="">Выбери после сверки</option>':""}${variants.map((v,n)=>'<option value="'+n+'" '+(!mustChoose&&n===Math.max(0,previous)?'selected':'')+'>'+esc(v.label+" · "+v.name+" · "+v.uom)+'</option>').join("")}</select></div>
      ${old&&(old.uom!==i.uom||old.name!==i.name)?'<div class="impa-note">Каталог изменился. Проверь количество и выбери актуальную единицу; исходный черновик не изменён.</div>':""}
      <div class="impa-field"><label>Количество</label><div class="impa-qty"><button type="button" data-qminus>−</button><input id="impa-qty" type="number" inputmode="decimal" min="0.001" step="1" value="${esc(old?.qty||1)}"><button type="button" data-qplus>＋</button><span id="impa-uom">${esc(mustChoose?"—":variants[Math.max(0,previous)].uom)}</span></div></div>
      <div class="impa-field"><label>Комментарий для поставщика (English)</label><textarea id="impa-comment" maxlength="300" placeholder="Например: Prefer 5–7 L if available">${esc(old?.comment||"")}</textarea></div>
      <button class="impa-primary" type="button" data-save-line>${old?"Сохранить":"Добавить в заявку"}</button>
      <button class="impa-secondary" style="margin-top:8px" type="button" data-sheet-close>Отмена</button>
    </div>`;
    document.body.appendChild(back);
    const q=$("#impa-qty",back),variant=$("#impa-variant",back);
    variant.onchange=()=>{$("#impa-uom",back).textContent=variant.value===""?"—":variants[Number(variant.value)].uom};
    $("[data-qminus]",back).onclick=()=>q.value=String(Math.max(1,Number(q.value||1)-1));
    $("[data-qplus]",back).onclick=()=>q.value=String(Number(q.value||0)+1);
    const closeSheet=()=>back.remove();
    $("[data-sheet-close]",back).onclick=closeSheet;
    back.onclick=e=>{if(e.target===back)closeSheet()};
    $("[data-save-line]",back).onclick=()=>{
      const qty=Number(q.value||0);if(!(qty>0)||!Number.isFinite(qty)||qty>100000000){q.focus();return}
      if(variant.value===""){variant.focus();return}const chosen=variants[Number(variant.value)];if(!chosen)return;
      if(i.audit_order_review&&!confirm("Ты проверил выбранное описание, модель и единицу заказа у поставщика?"))return;
      if(old&&(chosen.name!==old.name||chosen.uom!==old.uom)&&!confirm("Изменить описание или единицу существующей заявки? Количество не пересчитывается автоматически."))return;
      const d=draft().filter(x=>x.code!==i.code);
      d.push({...i,name:chosen.name,ru:chosen.ru||"",qty,uom:chosen.uom,order_source:chosen.label,comment:$("#impa-comment",back).value.trim()});
      write(KEY_DRAFT,d);closeSheet();render();
    };
  }
  function exportSheet(){
    const d=draft();if(!d.length)return;
    const issues=d.filter(x=>{const i=DATA.items.find(i=>i.code===x.code);return !i||i.audit_order_review||x.uom!==i.uom||x.name!==i.name});
    if(issues.length&&!confirm("Проверь перед отправкой "+issues.length+" поз.: "+issues.slice(0,12).map(x=>x.code).join(", ")+(issues.length>12?"…":"")+". Есть расхождения или старые данные черновика. Экспортировать как есть?"))return;
    const back=document.createElement("div");back.className="impa-sheetback";
    const user=window.KAMBUZ_CONTRACTS.storage.getItem("kambuz_user")||"";
    const vessel=window.KAMBUZ_CONTRACTS.storage.getItem(KEY_VESSEL)||(window.KAMBUZ_CONTRACTS.isContract?window.KAMBUZ_CONTRACTS.active.name:"");
    back.innerHTML=`<div class="impa-sheet">
      <div class="impa-sheet-handle"></div>
      <h3>Формирование файла</h3><p>${d.length} позиций · таблица для снабжения</p>
      <div class="impa-field"><label>Судно</label><input id="impa-vessel" value="${esc(vessel)}" placeholder="Название судна"></div>
      <div class="impa-field"><label>Отдел</label><input id="impa-dept" value="Galley / Accommodation"></div>
      <div class="impa-field"><label>Дата</label><input id="impa-date" type="date" value="${today()}"></div>
      <div class="impa-field"><label>Запросил</label><input id="impa-requested" value="${esc(user)}"></div>
      <div class="impa-note">Файл содержит: № · IMPA No. · Part Name · Unit · Qty · Comments. Названия IMPA и комментарии для поставщика остаются на английском.</div>
      <div class="impa-export-options">
        <button type="button" data-format="xlsx"><span>▦</span>XLSX</button>
        <button type="button" data-format="pdf"><span>▧</span>PDF</button>
        <button type="button" data-format="doc"><span>▤</span>DOC</button>
      </div>
      <button class="impa-secondary" style="margin-top:10px" type="button" data-sheet-close>Отмена</button>
    </div>`;
    document.body.appendChild(back);
    const closeSheet=()=>back.remove();
    $("[data-sheet-close]",back).onclick=closeSheet;
    back.onclick=e=>{if(e.target===back)closeSheet()};
    $$("[data-format]",back).forEach(b=>b.onclick=async()=>{
      const meta={
        vessel:$("#impa-vessel",back).value.trim(),
        dept:$("#impa-dept",back).value.trim()||"Galley / Accommodation",
        date:$("#impa-date",back).value||today(),
        requested:$("#impa-requested",back).value.trim()
      };
      window.KAMBUZ_CONTRACTS.storage.setItem(KEY_VESSEL,meta.vessel);
      b.disabled=true;
      const old=b.innerHTML;b.innerHTML="<span>…</span>Готовлю";
      try{
        if(b.dataset.format==="xlsx")await exportXlsx(meta,d);
        else if(b.dataset.format==="pdf")await exportPdf(meta,d);
        else exportDoc(meta,d);
      }finally{b.disabled=false;b.innerHTML=old}
    });
  }
  function tableRows(d){return d.map((x,n)=>[n+1,x.code,x.name,x.uom,Number(x.qty||0),x.comment||""])}
  function filename(ext){return "IMPA_Requisition_Galley_"+fileDate()+"."+ext}
  function trigger(blob,name){
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1200);
  }
  function exportDoc(meta,d){
    const rows=tableRows(d).map(r=>"<tr>"+r.map(v=>"<td>"+esc(v)+"</td>").join("")+"</tr>").join("");
    const html=`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#162f43;padding:24px}h1{font-size:20px;margin:0 0 8px}.meta{font-size:11px;margin-bottom:14px}.meta div{margin:3px 0}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #9eacb6;padding:6px;text-align:left;vertical-align:top}th{background:#eaf1f4}</style></head><body><h1>GALLEY / ACCOMMODATION REQUISITION</h1><div class="meta"><div><b>Vessel:</b> ${esc(meta.vessel||"")}</div><div><b>Date:</b> ${esc(meta.date)}</div><div><b>Department:</b> ${esc(meta.dept)}</div><div><b>Requested by:</b> ${esc(meta.requested)}</div></div><table><thead><tr><th>No.</th><th>IMPA No.</th><th>Part Name</th><th>Unit</th><th>Qty</th><th>Comments</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    trigger(new Blob(["\ufeff",html],{type:"application/msword;charset=utf-8"}),filename("doc"));
  }
  function loadScript(src){
    return new Promise((resolve,reject)=>{
      const old=[...document.scripts].find(s=>s.src===src);if(old){if(old.dataset.ready==="1")return resolve();old.addEventListener("load",resolve,{once:true});old.addEventListener("error",reject,{once:true});return}
      const s=document.createElement("script");s.src=src;s.async=true;s.onload=()=>{s.dataset.ready="1";resolve()};s.onerror=reject;document.head.appendChild(s);
    });
  }
  async function exportXlsx(meta,d){
    try{
      if(!window.XLSX)await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js");
      if(!window.XLSX)throw new Error("XLSX unavailable");
      const aoa=[
        ["GALLEY / ACCOMMODATION REQUISITION"],
        ["Vessel",meta.vessel],["Date",meta.date],["Department",meta.dept],["Requested by",meta.requested],[],
        ["No.","IMPA No.","Part Name","Unit","Qty","Comments"],
        ...tableRows(d)
      ];
      const ws=window.XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"]=[{wch:6},{wch:12},{wch:48},{wch:10},{wch:8},{wch:55}];
      const wb=window.XLSX.utils.book_new();window.XLSX.utils.book_append_sheet(wb,ws,"Requisition");
      window.XLSX.writeFile(wb,filename("xlsx"));
    }catch(e){console.error(e);alert("Не удалось загрузить модуль XLSX. Попробуй при наличии интернета.")}
  }
  async function ensurePdf(){
    try{
      if(!window.pdfMake)await loadScript("https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/pdfmake.min.js");
      if(!window.pdfMake?.vfs)await loadScript("https://cdn.jsdelivr.net/npm/pdfmake@0.2.23/build/vfs_fonts.js");
      return Boolean(window.pdfMake?.createPdf);
    }catch(e){console.error(e);return false}
  }
  async function exportPdf(meta,d){
    if(!(await ensurePdf())){alert("Не удалось загрузить PDF-модуль.");return}
    const body=[
      [{text:"No.",bold:true},{text:"IMPA No.",bold:true},{text:"Part Name",bold:true},{text:"Unit",bold:true},{text:"Qty",bold:true},{text:"Comments",bold:true}],
      ...tableRows(d).map(r=>r.map(v=>String(v)))
    ];
    const doc={
      pageSize:"A4",pageOrientation:"landscape",pageMargins:[28,28,28,28],
      content:[
        {text:"GALLEY / ACCOMMODATION REQUISITION",fontSize:17,bold:true,color:"#10243a"},
        {columns:[
          [{text:"Vessel: "+(meta.vessel||""),fontSize:9},{text:"Department: "+meta.dept,fontSize:9}],
          [{text:"Date: "+meta.date,fontSize:9,alignment:"right"},{text:"Requested by: "+meta.requested,fontSize:9,alignment:"right"}]
        ],margin:[0,6,0,12]},
        {table:{headerRows:1,widths:[24,55,"*",44,36,"*"],body},layout:"lightHorizontalLines"}
      ],
      defaultStyle:{font:"Roboto",fontSize:8}
    };
    window.pdfMake.createPdf(doc).download(filename("pdf"));
  }
  function open(){
    if(root)return;
    root=document.createElement("div");root.className="impa-overlay";document.body.appendChild(root);
    state.view="catalog";state.selected=null;state.catalogScroll=0;state.limit=PAGE_SIZE;render();
  }
  function close(){root?.remove();root=null}
  function appendSuggested(lines){
    const d=draft(),seen=new Set(d.map(x=>String(x.code)));let count=0;
    for(const x of lines){const code=String(x.code),i=DATA.items.find(i=>String(i.code)===code),qty=Number(x.qty);if(!i||i.audit_order_review||seen.has(code)||!Number.isFinite(qty)||qty<=0||qty>100000000||i.uom!==x.uom)continue;d.push({...i,qty,comment:""});seen.add(code);count++}
    if(count)saveDraft(d);return count;
  }
  function openDraft(){open();state.view="draft";state.selected=null;render()}
  window.KAMBUZ_IMPA={version:VERSION,open,close,getDraft:draft,appendSuggested,openDraft};
})();