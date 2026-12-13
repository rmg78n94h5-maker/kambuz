-- Kambuz 3.0: additive contract storage. Legacy tables are deliberately untouched.
-- Apply once after rollback tests. No production item/operation/price rows are migrated or deleted.
create table public.kambuz_contracts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null check (length(btrim(name)) between 1 and 100),
  imo text check (imo is null or imo ~ '^[0-9]{7}$'),
  start_date date not null,
  crew_count integer not null check (crew_count between 1 and 1000),
  currency text not null default 'RUB' check (currency='RUB'),
  daily_budget_rub numeric check (daily_budget_rub is null or daily_budget_rub >= 0),
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now()
);
create table public.kambuz_contract_items (like public.items including defaults including constraints);
alter table public.kambuz_contract_items add column contract_id uuid not null references public.kambuz_contracts(id), add primary key(id), add unique(contract_id,id);
create unique index kambuz_contract_items_barcode on public.kambuz_contract_items(contract_id,barcode) where barcode is not null;
create table public.kambuz_contract_operations (like public.operations including defaults including constraints);
alter table public.kambuz_contract_operations add column contract_id uuid not null references public.kambuz_contracts(id), add primary key(id), add foreign key(contract_id,item_id) references public.kambuz_contract_items(contract_id,id) on delete cascade;
create index kambuz_contract_operations_date on public.kambuz_contract_operations(contract_id,created_at desc);
create index kambuz_contract_operations_item on public.kambuz_contract_operations(contract_id,item_id);
create table public.kambuz_contract_item_prices (like public.item_prices including defaults including constraints);
alter table public.kambuz_contract_item_prices add column contract_id uuid not null references public.kambuz_contracts(id), add primary key(id), add foreign key(contract_id,item_id) references public.kambuz_contract_items(contract_id,id) on delete cascade, add unique(contract_id,source_ref,source_line);
create index kambuz_contract_prices_lookup on public.kambuz_contract_item_prices(contract_id,item_id,effective_at desc);
create table public.kambuz_contract_item_merges (like public.item_merges including defaults including constraints);
alter table public.kambuz_contract_item_merges add column contract_id uuid not null references public.kambuz_contracts(id), add primary key(id);
create table public.kambuz_contract_operation_deletions (like public.operation_deletions including defaults including constraints);
alter table public.kambuz_contract_operation_deletions add column contract_id uuid not null references public.kambuz_contracts(id), add primary key(operation_id);
alter table public.kambuz_contracts enable row level security;
revoke all on public.kambuz_contracts from public, anon, authenticated;
grant select on public.kambuz_contracts to authenticated;
create policy contracts_owner_read on public.kambuz_contracts for select to authenticated using (owner_id=(select auth.uid()));

-- Every workspace row is readable only by the owner; archived workspaces cannot be modified.
-- Prevent accidental transfer of a row even between two workspaces belonging to the same owner.
create function public.kambuz_contract_immutable_scope() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.contract_id is distinct from old.contract_id then raise exception 'Нельзя перемещать запись между контрактами'; end if;
  return new;
end $$;
revoke all on function public.kambuz_contract_immutable_scope() from public,anon,authenticated;
do $$
declare t text; writable boolean;
begin
  foreach t in array array['kambuz_contract_items','kambuz_contract_operations','kambuz_contract_item_prices','kambuz_contract_item_merges','kambuz_contract_operation_deletions'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,insert on public.%I to authenticated',t);
    execute format('create policy workspace_read on public.%I for select to authenticated using (exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())))',t);
    execute format('create policy workspace_insert on public.%I for insert to authenticated with check (exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status=''active''))',t);
    writable := t in ('kambuz_contract_items','kambuz_contract_operations','kambuz_contract_item_prices');
    if writable then
      execute format('grant update,delete on public.%I to authenticated',t);
      execute format('create policy workspace_update on public.%I for update to authenticated using (exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status=''active'')) with check (exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status=''active''))',t);
      execute format('create policy workspace_delete on public.%I for delete to authenticated using (exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status=''active''))',t);
      execute format('create trigger immutable_contract before update on public.%I for each row execute function public.kambuz_contract_immutable_scope()',t);
    end if;
  end loop;
end $$;
create trigger normalize_contract_barcode before insert or update of barcode on public.kambuz_contract_items for each row execute function public.kambuz_normalize_item_barcode();

-- The only privileged RPC: create the workspace and optionally copy a permitted catalogue in one transaction.
create function public.kambuz_create_contract(p_name text,p_imo text,p_start_date date,p_crew_count integer,p_daily_budget_rub numeric,p_copy boolean default true,p_source_contract_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c public.kambuz_contracts%rowtype; n integer:=0;
begin
  if u is null or not exists(select 1 from public.crew_members where user_id=u) then raise exception 'Требуется доступ к Камбузу'; end if;
  if p_source_contract_id is not null and not exists(select 1 from public.kambuz_contracts where id=p_source_contract_id and owner_id=u) then raise exception 'Контракт-источник недоступен'; end if;
  insert into public.kambuz_contracts(owner_id,name,imo,start_date,crew_count,daily_budget_rub)
  values(u,btrim(p_name),nullif(btrim(p_imo),''),p_start_date,p_crew_count,p_daily_budget_rub) returning * into c;
  if p_copy then
    if p_source_contract_id is null then
      insert into public.kambuz_contract_items(contract_id,name,category,unit,brand,subcategory,volume,package_unit,barcode,report_group,report_density)
      select c.id,name,category,unit,brand,subcategory,volume,package_unit,barcode,report_group,report_density from public.items;
    else
      insert into public.kambuz_contract_items(contract_id,name,category,unit,brand,subcategory,volume,package_unit,barcode,report_group,report_density)
      select c.id,name,category,unit,brand,subcategory,volume,package_unit,barcode,report_group,report_density from public.kambuz_contract_items where contract_id=p_source_contract_id;
    end if;
    get diagnostics n=row_count;
  end if;
  return to_jsonb(c)||jsonb_build_object('item_count',n);
end $$;
revoke all on function public.kambuz_create_contract(text,text,date,integer,numeric,boolean,uuid) from public,anon,authenticated;
grant execute on function public.kambuz_create_contract(text,text,date,integer,numeric,boolean,uuid) to authenticated;

create function public.kambuz_contract_apply_operation(p_contract_id uuid,p_operation_id uuid,p_item_id uuid,p_type text,p_quantity numeric,p_target_qty numeric default null,p_item_name text default null,p_reason text default null,p_comment text default null,p_user_name text default null,p_unit text default null,p_created_at timestamptz default now())
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_item public.kambuz_contract_items%rowtype; v_existing public.kambuz_contract_operations%rowtype; v_next numeric; v_opqty numeric; v_price numeric; v_source text;
begin
  if not exists(select 1 from public.kambuz_contracts where id=p_contract_id and owner_id=auth.uid() and status='active') then raise exception 'Контракт недоступен для записи'; end if;
  select * into v_item from public.kambuz_contract_items where contract_id=p_contract_id and id=p_item_id for update;
  if not found then raise exception 'Товар не найден в этом контракте'; end if;
  select * into v_existing from public.kambuz_contract_operations where contract_id=p_contract_id and id=p_operation_id;
  if found then
    if v_existing.item_id<>p_item_id then raise exception 'Конфликт идентификатора операции'; end if;
    return jsonb_build_object('status','already_applied','operation_id',v_existing.id,'previous_qty',v_existing.previous_qty,'new_qty',v_existing.new_qty,'unit_price_rub',v_existing.unit_price_rub,'cost_total_rub',v_existing.cost_total_rub);
  end if;
  if exists(select 1 from public.kambuz_contract_operation_deletions where contract_id=p_contract_id and operation_id=p_operation_id) then return jsonb_build_object('status','already_deleted','operation_id',p_operation_id); end if;
  if p_type='adjustment' then
    if p_target_qty is null or p_target_qty<0 then raise exception 'Укажи корректный фактический остаток'; end if;
    v_next:=p_target_qty;
  elsif p_type in ('receipt','consumption','writeoff') then
    if p_quantity is null or p_quantity<=0 then raise exception 'Количество должно быть больше нуля'; end if;
    v_next:=v_item.qty+case when p_type='receipt' then p_quantity else -p_quantity end;
  else raise exception 'Неизвестный тип операции'; end if;
  if v_next<0 then raise exception 'Недостаточный остаток'; end if;
  v_opqty:=case when p_type='adjustment' then abs(v_next-v_item.qty) else p_quantity end;
  if p_type in ('consumption','writeoff') then
    select accounting_unit_price_rub,source_ref into v_price,v_source from public.kambuz_contract_item_prices where contract_id=p_contract_id and item_id=p_item_id and effective_at<=coalesce(p_created_at,now()) order by effective_at desc,source_line desc limit 1;
    if v_price is null and v_item.price_rub is not null and v_item.price_updated_at<=coalesce(p_created_at,now()) then v_price:=v_item.price_rub;v_source:='item_price'; end if;
  end if;
  insert into public.kambuz_contract_operations(contract_id,id,item_id,item_name,type,quantity,reason,comment,user_name,unit,previous_qty,new_qty,created_at,unit_price_rub,cost_total_rub,price_source)
  values(p_contract_id,p_operation_id,p_item_id,coalesce(p_item_name,v_item.name),p_type,v_opqty,p_reason,p_comment,p_user_name,coalesce(p_unit,v_item.unit),v_item.qty,v_next,coalesce(p_created_at,now()),v_price,case when v_price is null then null else round(v_opqty*v_price,2) end,v_source);
  update public.kambuz_contract_items set qty=v_next,updated_at=now() where contract_id=p_contract_id and id=p_item_id;
  return jsonb_build_object('status','applied','operation_id',p_operation_id,'previous_qty',v_item.qty,'new_qty',v_next,'unit_price_rub',v_price,'cost_total_rub',case when v_price is null then null else round(v_opqty*v_price,2) end);
end $$;
revoke all on function public.kambuz_contract_apply_operation(uuid,uuid,uuid,text,numeric,numeric,text,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.kambuz_contract_apply_operation(uuid,uuid,uuid,text,numeric,numeric,text,text,text,text,text,timestamptz) to authenticated;

create function public.kambuz_contract_delete_operation(p_contract_id uuid,p_operation_id uuid,p_deleted_by text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare o public.kambuz_contract_operations%rowtype; v_current numeric; v_delta numeric; v_next numeric;
begin
  if not exists(select 1 from public.kambuz_contracts where id=p_contract_id and owner_id=auth.uid() and status='active') then raise exception 'Контракт недоступен для записи'; end if;
  select * into o from public.kambuz_contract_operations where contract_id=p_contract_id and id=p_operation_id for update;
  if not found then return jsonb_build_object('status','already_deleted','operation_id',p_operation_id); end if;
  if o.type not in ('consumption','writeoff') then raise exception 'Удалять можно только расход или списание';end if;
  select qty into v_current from public.kambuz_contract_items where contract_id=p_contract_id and id=o.item_id for update;
  if not found then raise exception 'Товар не найден';end if;
  v_delta:=case when o.previous_qty is not null and o.new_qty is not null then abs(o.new_qty-o.previous_qty) else o.quantity end;
  v_next:=v_current+v_delta;
  insert into public.kambuz_contract_operation_deletions(contract_id,operation_id,item_id,item_name,operation_type,quantity,unit,previous_qty,new_qty,unit_price_rub,cost_total_rub,original_created_at,deleted_by)
  values(p_contract_id,o.id,o.item_id,o.item_name,o.type,o.quantity,o.unit,o.previous_qty,o.new_qty,o.unit_price_rub,o.cost_total_rub,o.created_at,p_deleted_by);
  update public.kambuz_contract_items set qty=v_next,updated_at=now() where contract_id=p_contract_id and id=o.item_id;
  delete from public.kambuz_contract_operations where contract_id=p_contract_id and id=o.id;
  return jsonb_build_object('status','deleted','operation_id',o.id,'item_id',o.item_id,'returned_qty',v_delta,'new_qty',v_next);
end $$;
revoke all on function public.kambuz_contract_delete_operation(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.kambuz_contract_delete_operation(uuid,uuid,text) to authenticated;

create function public.kambuz_contract_merge_items(p_contract_id uuid,p_target_id uuid,p_source_id uuid,p_user_name text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t public.kambuz_contract_items%rowtype;s public.kambuz_contract_items%rowtype;v_qty numeric;
begin
  if not exists(select 1 from public.kambuz_contracts where id=p_contract_id and owner_id=auth.uid() and status='active') then raise exception 'Контракт недоступен для записи'; end if;
  if p_target_id is null or p_source_id is null or p_target_id=p_source_id then raise exception 'Выбери две разные карточки';end if;
  perform 1 from public.kambuz_contract_items where contract_id=p_contract_id and id in (p_target_id,p_source_id) order by id for update;
  select * into t from public.kambuz_contract_items where contract_id=p_contract_id and id=p_target_id;
  if not found then raise exception 'Основная карточка не найдена';end if;
  select * into s from public.kambuz_contract_items where contract_id=p_contract_id and id=p_source_id;
  if not found then raise exception 'Дублирующая карточка не найдена';end if;
  if regexp_replace(lower(trim(t.unit)),'\.$','')<>regexp_replace(lower(trim(s.unit)),'\.$','') then raise exception 'Единицы учета различаются';end if;
  if t.barcode is null and s.barcode is not null then update public.kambuz_contract_items set barcode=null where contract_id=p_contract_id and id=s.id;end if;
  update public.kambuz_contract_operations set item_id=t.id where contract_id=p_contract_id and item_id=s.id;
  update public.kambuz_contract_item_prices set item_id=t.id where contract_id=p_contract_id and item_id=s.id;
  v_qty:=t.qty+s.qty;
  update public.kambuz_contract_items set qty=v_qty,min_qty=greatest(t.min_qty,s.min_qty),brand=coalesce(nullif(t.brand,''),s.brand),barcode=coalesce(t.barcode,s.barcode),subcategory=coalesce(nullif(t.subcategory,''),s.subcategory),volume=coalesce(nullif(t.volume,0),s.volume),package_unit=coalesce(nullif(t.package_unit,''),s.package_unit),location=coalesce(nullif(t.location,''),s.location),notes=coalesce(nullif(t.notes,''),s.notes),updated_at=now() where contract_id=p_contract_id and id=t.id;
  insert into public.kambuz_contract_item_merges(contract_id,target_item_id,source_item_id,target_name,source_name,target_qty_before,source_qty_before,qty_after,user_name)
  values(p_contract_id,t.id,s.id,t.name,s.name,t.qty,s.qty,v_qty,p_user_name);
  delete from public.kambuz_contract_items where contract_id=p_contract_id and id=s.id;
  return jsonb_build_object('status','merged','target_id',t.id,'source_id',s.id,'target_name',t.name,'source_name',s.name,'target_qty_before',t.qty,'source_qty_before',s.qty,'qty_after',v_qty);
end $$;
revoke all on function public.kambuz_contract_merge_items(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.kambuz_contract_merge_items(uuid,uuid,uuid,text) to authenticated;
