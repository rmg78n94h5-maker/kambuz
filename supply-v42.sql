begin;
create table public.crewstock_suppliers (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id),
 name text not null check(length(btrim(name)) between 1 and 200),
 port text not null default '' check(length(port)<=200),
 contact text not null default '' check(length(contact)<=500),
 notes text not null default '' check(length(notes)<=2000),
 created_at timestamptz not null default now()
);
create unique index crewstock_supplier_name_idx on public.crewstock_suppliers(owner_id,lower(btrim(name)),lower(btrim(port)));
alter table public.crewstock_suppliers enable row level security;
revoke all on public.crewstock_suppliers from public,anon,authenticated;
grant select,insert,update(name,port,contact,notes) on public.crewstock_suppliers to authenticated;
create policy supplier_read on public.crewstock_suppliers for select to authenticated using(owner_id=(select auth.uid()));
create policy supplier_create on public.crewstock_suppliers for insert to authenticated with check(owner_id=(select auth.uid()));
create policy supplier_edit on public.crewstock_suppliers for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));

create table public.crewstock_invoices (
 id uuid primary key,
 contract_id uuid not null references public.kambuz_contracts(id),
 owner_id uuid not null default auth.uid() references auth.users(id),
 supplier_id uuid not null references public.crewstock_suppliers(id),
 supplier_name text not null,
 document_no text not null check(length(btrim(document_no)) between 1 and 150),
 document_date date not null,
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 rate_rub numeric not null check(rate_rub>0 and rate_rub<=1000000 and (currency<>'RUB' or rate_rub=1)),
 rate_date date not null,
 lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 300),
 total_original numeric not null check(total_original>=0),
 total_rub numeric not null check(total_rub>=0),
 unpriced integer not null check(unpriced>=0),
 created_at timestamptz not null default now()
);
create unique index crewstock_invoice_document_idx on public.crewstock_invoices(contract_id,supplier_id,lower(btrim(document_no)));
create index crewstock_invoice_history_idx on public.crewstock_invoices(contract_id,created_at desc);
alter table public.crewstock_invoices enable row level security;
revoke all on public.crewstock_invoices from public,anon,authenticated;
grant select,insert on public.crewstock_invoices to authenticated;
create policy invoice_read on public.crewstock_invoices for select to authenticated using(owner_id=(select auth.uid()) and exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy invoice_create on public.crewstock_invoices for insert to authenticated with check(owner_id=(select auth.uid()) and exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active') and exists(select 1 from public.crewstock_suppliers s where s.id=supplier_id and s.owner_id=(select auth.uid())));

create function public.crewstock_post_invoice(p_id uuid,p_contract_id uuid,p_supplier_id uuid,p_number text,p_date date,p_currency text,p_rate numeric,p_rate_date date,p_lines jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_owner uuid:=auth.uid(); v_supplier text; v_existing public.crewstock_invoices%rowtype;
 v_item public.kambuz_contract_items%rowtype; v_line jsonb; v_line_no integer:=0;
 v_item_id uuid; v_op_id uuid; v_new boolean; v_source_qty numeric; v_stock_qty numeric; v_unit_price numeric; v_amount numeric; v_rub numeric; v_stock_price numeric;
 v_total numeric:=0; v_total_rub numeric:=0; v_unpriced integer:=0; v_stamp timestamptz:=now(); v_result jsonb;
 v_item_ids uuid[]:='{}'; v_operation_ids uuid[]:='{}';
begin
 if v_owner is null or not exists(select 1 from public.kambuz_contracts where id=p_contract_id and owner_id=v_owner and status='active') then raise exception 'Активный контракт недоступен';end if;
 select name into v_supplier from public.crewstock_suppliers where id=p_supplier_id and owner_id=v_owner;
 if not found then raise exception 'Поставщик недоступен';end if;
 if p_id is null or p_number is null or length(btrim(p_number)) not between 1 and 150 or p_date is null or p_rate_date is null or p_date>current_date+1 or p_rate_date>current_date+1 or p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_rate is null or not(p_rate>0 and p_rate<=1000000) or (p_currency='RUB' and p_rate<>1) then raise exception 'Проверь номер, дату, валюту и курс';end if;
 if p_lines is null or jsonb_typeof(p_lines)<>'array' then raise exception 'Нет строк накладной';end if;
 if jsonb_array_length(p_lines) not between 1 and 300 then raise exception 'Допустимо 1–300 строк';end if;
 -- Retrying exactly the same document is safe; a changed document with same id is refused.
 select * into v_existing from public.crewstock_invoices where id=p_id;
 if found then
  if v_existing.contract_id=p_contract_id and v_existing.supplier_id=p_supplier_id and v_existing.document_no=btrim(p_number) and v_existing.document_date=p_date and v_existing.currency=p_currency and v_existing.rate_rub=p_rate and v_existing.rate_date=p_rate_date and v_existing.lines=p_lines then
   return jsonb_build_object('status','already_posted','id',p_id,'total_rub',v_existing.total_rub);
  end if;
  raise exception 'Этот идентификатор накладной уже использован';
 end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_item_id:=(v_line->>'item_id')::uuid;v_op_id:=(v_line->>'operation_id')::uuid;
  v_source_qty:=(v_line->>'source_qty')::numeric;v_stock_qty:=(v_line->>'stock_qty')::numeric;
  v_unit_price:=nullif(v_line->>'unit_price','')::numeric;v_amount:=nullif(v_line->>'amount','')::numeric;
  if v_item_id is null or v_op_id is null or v_item_id=any(v_item_ids) or v_op_id=any(v_operation_ids) then raise exception 'Повтор товара или идентификатора операции: объедините строки одного товара';end if;
  v_item_ids:=array_append(v_item_ids,v_item_id);v_operation_ids:=array_append(v_operation_ids,v_op_id);
  if v_source_qty is null or v_stock_qty is null or not(v_source_qty>0 and v_source_qty<=100000000 and v_stock_qty>0 and v_stock_qty<=100000000) or length(btrim(coalesce(v_line->>'source_unit',''))) not between 1 and 80 or length(btrim(coalesce(v_line->>'stock_unit',''))) not between 1 and 80 then raise exception 'Некорректное количество или единица';end if;
  if v_unit_price is not null and not(v_unit_price>=0 and v_unit_price<=1000000000) then raise exception 'Некорректная цена';end if;
  if v_amount is not null and not(v_amount>=0 and v_amount<=1000000000000) then raise exception 'Некорректная сумма';end if;
  if v_amount is not null and v_unit_price is not null and abs(v_amount-round(v_source_qty*v_unit_price,2))>0.02 then raise exception 'Цена и сумма строки не совпадают';end if;
  v_amount:=coalesce(v_amount,round(v_source_qty*v_unit_price,2));
  if v_amount is null then v_unpriced:=v_unpriced+1;
  else v_total:=v_total+v_amount;v_total_rub:=v_total_rub+round(v_amount*p_rate,2);end if;
 end loop;
 insert into public.crewstock_invoices(id,contract_id,supplier_id,supplier_name,document_no,document_date,currency,rate_rub,rate_date,lines,total_original,total_rub,unpriced)
 values(p_id,p_contract_id,p_supplier_id,v_supplier,btrim(p_number),p_date,p_currency,p_rate,p_rate_date,p_lines,v_total,v_total_rub,v_unpriced)
 on conflict(id) do nothing;
 if not found then
  select * into v_existing from public.crewstock_invoices where id=p_id;
  if found and v_existing.contract_id=p_contract_id and v_existing.supplier_id=p_supplier_id and v_existing.document_no=btrim(p_number) and v_existing.document_date=p_date and v_existing.currency=p_currency and v_existing.rate_rub=p_rate and v_existing.rate_date=p_rate_date and v_existing.lines=p_lines then return jsonb_build_object('status','already_posted','id',p_id,'total_rub',v_existing.total_rub);end if;
  raise exception 'Конфликт идентификатора накладной';
 end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_line_no:=v_line_no+1;v_item_id:=(v_line->>'item_id')::uuid;v_op_id:=(v_line->>'operation_id')::uuid;
  v_new:=coalesce((v_line->>'create_item')::boolean,false);
  v_source_qty:=(v_line->>'source_qty')::numeric;v_stock_qty:=(v_line->>'stock_qty')::numeric;
  v_unit_price:=nullif(v_line->>'unit_price','')::numeric;v_amount:=coalesce(nullif(v_line->>'amount','')::numeric,round(v_source_qty*v_unit_price,2));
  if v_new then
   if length(btrim(coalesce(v_line->>'name',''))) not between 1 and 300 or coalesce(v_line->>'category','') not in ('Продукты','Химия','Хозтовары','Посуда','Инвентарь') then raise exception 'Новая карточка: проверь название и категорию';end if;
   if exists(select 1 from public.kambuz_contract_items where contract_id=p_contract_id and lower(btrim(name))=lower(btrim(v_line->>'name')) and unit=v_line->>'stock_unit' and category=v_line->>'category') then raise exception 'Похожая карточка уже существует; выбери её';end if;
   insert into public.kambuz_contract_items(id,contract_id,name,category,unit,qty,min_qty,updated_at)
   values(v_item_id,p_contract_id,btrim(v_line->>'name'),v_line->>'category',v_line->>'stock_unit',0,0,v_stamp);
  end if;
  select * into v_item from public.kambuz_contract_items where id=v_item_id and contract_id=p_contract_id for update;
  if not found or v_item.unit is distinct from v_line->>'stock_unit' then raise exception 'Карточка или единица учёта изменилась; обновите накладную';end if;
  v_result:=public.kambuz_contract_apply_operation(p_contract_id,v_op_id,v_item_id,'receipt',v_stock_qty,null,v_item.name,null,'Накладная '||btrim(p_number)||' · '||v_supplier,null,v_item.unit,v_stamp);
  if v_result->>'status' is distinct from 'applied' then raise exception 'Операция уже существовала; накладная отменена';end if;
  if v_amount is not null then
   v_rub:=round(v_amount*p_rate,2);v_stock_price:=round(v_rub/v_stock_qty,6);
   insert into public.kambuz_contract_item_prices(id,contract_id,item_id,source_ref,source_line,source_description,source_unit,source_qty,source_unit_price_rub,source_total_rub,accounting_unit_price_rub,effective_at,created_at)
   values(gen_random_uuid(),p_contract_id,v_item_id,'crewstock-invoice:'||p_id,v_line_no,left(coalesce(v_line->>'source_name',v_item.name),500),v_line->>'source_unit',v_source_qty,round(v_rub/v_source_qty,6),v_rub,v_stock_price,v_stamp,v_stamp);
   update public.kambuz_contract_items set price_rub=v_stock_price,price_updated_at=v_stamp where contract_id=p_contract_id and id=v_item_id and (price_updated_at is null or price_updated_at<=v_stamp);
  end if;
 end loop;
 return jsonb_build_object('status','posted','id',p_id,'total_rub',v_total_rub,'unpriced',v_unpriced);
end;$$;
revoke all on function public.crewstock_post_invoice(uuid,uuid,uuid,text,date,text,numeric,date,jsonb) from public,anon;
grant execute on function public.crewstock_post_invoice(uuid,uuid,uuid,text,date,text,numeric,date,jsonb) to authenticated;
commit;
