begin;
create table public.crewstock_lot_register(
 contract_id uuid not null,
 item_id uuid not null,
 stock_unit text not null,
 stock_qty numeric not null,
 stock_updated_at timestamptz not null,
 lots jsonb not null check(jsonb_typeof(lots)='array' and jsonb_array_length(lots)<=100),
 checked_at timestamptz not null default now(),
 primary key(contract_id,item_id),
 foreign key(contract_id,item_id) references public.kambuz_contract_items(contract_id,id) on delete cascade
);
create table public.crewstock_assets(
 id uuid primary key default gen_random_uuid(),
 contract_id uuid not null references public.kambuz_contracts(id),
 name text not null check(length(btrim(name)) between 1 and 200),
 model text not null default '' check(length(model)<=200),
 serial_no text not null default '' check(length(serial_no)<=200),
 location text not null default '' check(length(location)<=200),
 condition text not null default 'working' check(condition in ('working','worn','repair','out_of_service')),
 notes text not null default '' check(length(notes)<=2000),
 manual_ref text not null default '' check(length(manual_ref)<=500),
 created_at timestamptz not null default now(),
 unique(contract_id,id)
);
create table public.crewstock_asset_faults(
 id uuid primary key default gen_random_uuid(),
 contract_id uuid not null,
 asset_id uuid not null,
 description text not null check(length(btrim(description)) between 1 and 2000),
 status text not null default 'open' check(status in ('open','resolved')),
 resolution text not null default '' check(length(resolution)<=2000),
 created_at timestamptz not null default now(),
 resolved_at timestamptz,
 foreign key(contract_id,asset_id) references public.crewstock_assets(contract_id,id)
);
create table public.crewstock_loan_events(
 id uuid primary key,
 contract_id uuid not null,
 item_id uuid not null,
 parent_id uuid references public.crewstock_loan_events(id),
 kind text not null check(kind in ('issue','return')),
 quantity numeric not null check(quantity>0 and quantity<=100000000 and quantity=trunc(quantity,3)),
 item_name text not null,
 unit text not null,
 destination text not null check(length(btrim(destination)) between 1 and 100),
 condition text not null check(condition in ('good','worn','damaged')),
 note text not null default '' check(length(note)<=500),
 created_at timestamptz not null default now(),
 foreign key(contract_id,item_id) references public.kambuz_contract_items(contract_id,id),
 check((kind='issue' and parent_id is null) or (kind='return' and parent_id is not null))
);
create index crewstock_loan_parent_idx on public.crewstock_loan_events(parent_id);
create index crewstock_loan_contract_idx on public.crewstock_loan_events(contract_id,created_at desc);
create index crewstock_fault_asset_idx on public.crewstock_asset_faults(contract_id,asset_id);
create function public.crewstock_validate_lots() returns trigger language plpgsql security invoker set search_path='' as $$
declare i public.kambuz_contract_items%rowtype;l jsonb;q numeric;total numeric:=0;seen text[]:='{}';k text;d date;
begin
 select * into i from public.kambuz_contract_items where contract_id=new.contract_id and id=new.item_id for share;
 if not found or i.category not in ('Продукты','Химия') or i.unit is distinct from new.stock_unit then raise exception 'Карточка или единица изменилась';end if;
 if i.qty is distinct from new.stock_qty or i.updated_at is distinct from new.stock_updated_at then raise exception 'Остаток изменился. Обнови данные и пересчитай партии';end if;
 for l in select value from jsonb_array_elements(new.lots) loop
  k:=btrim(coalesce(l->>'lot',''));q:=(l->>'qty')::numeric;
  if length(k) not between 1 and 100 or lower(k)=any(seen) or q is null or not(q>0 and q<=100000000 and q=trunc(q,3)) then raise exception 'Проверь номер и количество партии';end if;
  seen:=array_append(seen,lower(k));total:=total+q;
  if nullif(l->>'expiry','') is not null then d:=(l->>'expiry')::date;if d<'1900-01-01' or d>'2200-01-01' then raise exception 'Некорректная дата срока';end if;end if;
 end loop;
 if total>i.qty then raise exception 'Количество партий превышает остаток';end if;
 new.checked_at:=now();return new;
end;$$;
create trigger validate_lot_register before insert or update on public.crewstock_lot_register for each row execute function public.crewstock_validate_lots();
create function public.crewstock_fault_stamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.status<>'open' or new.resolved_at is not null or new.resolution<>'' then raise exception 'Новая неисправность должна быть открыта';end if;
  new.created_at:=now();
 else
  if old.status<>'open' or new.status<>'resolved' or length(btrim(new.resolution))=0 then raise exception 'Укажи результат устранения; закрытая запись неизменяема';end if;
  new.resolved_at:=now();
 end if;
 return new;
end;$$;
create trigger fault_stamp before insert or update on public.crewstock_asset_faults for each row execute function public.crewstock_fault_stamp();
create function public.crewstock_apply_loan_event() returns trigger language plpgsql security invoker set search_path='' as $$
declare i public.kambuz_contract_items%rowtype;p public.crewstock_loan_events%rowtype;returned numeric;target numeric;r jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.kambuz_contracts where id=new.contract_id and owner_id=auth.uid() and status='active') then raise exception 'Активный контракт недоступен';end if;
 select * into i from public.kambuz_contract_items where contract_id=new.contract_id and id=new.item_id for update;
 if not found or i.category not in ('Хозтовары','Инвентарь','Посуда') or i.unit is distinct from new.unit then raise exception 'Карточка или единица возвратного инвентаря недоступна';end if;
 if exists(select 1 from public.crewstock_loan_events where id=new.id) then raise unique_violation using message='Операция выдачи уже существует';end if;
 if new.quantity is null or not(new.quantity>0 and new.quantity<=100000000 and new.quantity=trunc(new.quantity,3)) then raise exception 'Некорректное количество';end if;
 new.created_at:=now();new.item_name:=i.name;
 if new.kind='issue' then
  target:=i.qty-new.quantity;
  if target<0 then raise exception 'Недостаточно свободного инвентаря';end if;
 elsif new.kind='return' then
  select * into p from public.crewstock_loan_events where id=new.parent_id and contract_id=new.contract_id and item_id=new.item_id and kind='issue';
  if not found or p.unit<>new.unit then raise exception 'Исходная выдача не найдена или единица изменилась';end if;
  select coalesce(sum(quantity),0) into returned from public.crewstock_loan_events where contract_id=new.contract_id and parent_id=p.id and kind='return';
  if returned+new.quantity>p.quantity then raise exception 'Количество возврата превышает выданное';end if;
  new.destination:=p.destination;target:=i.qty+new.quantity;
 else raise exception 'Неизвестный вид выдачи';end if;
 r:=public.kambuz_contract_apply_operation(new.contract_id,new.id,new.item_id,'adjustment',new.quantity,target,i.name,case when new.kind='issue' then 'Временная выдача' else 'Возврат инвентаря' end,'Каюта / помещение: '||new.destination||case when new.note<>'' then ' · '||new.note else '' end,null,i.unit,new.created_at);
 if r->>'status' is distinct from 'applied' then raise exception 'Конфликт идентификатора операции';end if;
 return new;
end;$$;
create trigger apply_loan_event before insert on public.crewstock_loan_events for each row execute function public.crewstock_apply_loan_event();

alter table public.crewstock_lot_register enable row level security;
revoke all on public.crewstock_lot_register from public,anon,authenticated;
grant select,insert on public.crewstock_lot_register to authenticated;
create policy read_own on public.crewstock_lot_register for select to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy insert_own on public.crewstock_lot_register for insert to authenticated with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create trigger guard_archive before insert or update or delete on public.crewstock_lot_register for each row execute function kambuz_private.guard_contract_write();
alter table public.crewstock_assets enable row level security;
revoke all on public.crewstock_assets from public,anon,authenticated;
grant select,insert on public.crewstock_assets to authenticated;
create policy read_own on public.crewstock_assets for select to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy insert_own on public.crewstock_assets for insert to authenticated with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create trigger guard_archive before insert or update or delete on public.crewstock_assets for each row execute function kambuz_private.guard_contract_write();
alter table public.crewstock_asset_faults enable row level security;
revoke all on public.crewstock_asset_faults from public,anon,authenticated;
grant select,insert on public.crewstock_asset_faults to authenticated;
create policy read_own on public.crewstock_asset_faults for select to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy insert_own on public.crewstock_asset_faults for insert to authenticated with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create trigger guard_archive before insert or update or delete on public.crewstock_asset_faults for each row execute function kambuz_private.guard_contract_write();
alter table public.crewstock_loan_events enable row level security;
revoke all on public.crewstock_loan_events from public,anon,authenticated;
grant select,insert on public.crewstock_loan_events to authenticated;
create policy read_own on public.crewstock_loan_events for select to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy insert_own on public.crewstock_loan_events for insert to authenticated with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create trigger guard_archive before insert or update or delete on public.crewstock_loan_events for each row execute function kambuz_private.guard_contract_write();
grant update(stock_unit,stock_qty,stock_updated_at,lots) on public.crewstock_lot_register to authenticated;
create policy update_own on public.crewstock_lot_register for update to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
grant update(name,model,serial_no,location,condition,notes,manual_ref) on public.crewstock_assets to authenticated;
create policy update_own on public.crewstock_assets for update to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
grant update(status,resolution) on public.crewstock_asset_faults to authenticated;
create policy update_own on public.crewstock_asset_faults for update to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
revoke all on function public.crewstock_validate_lots(),public.crewstock_fault_stamp(),public.crewstock_apply_loan_event() from public,anon,authenticated;
create function public.crewstock_guard_loan_item() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.unit is distinct from old.unit or new.category is distinct from old.category then
  if exists(select 1 from public.crewstock_loan_events e where e.contract_id=old.contract_id and e.item_id=old.id and e.kind='issue' and e.quantity>(select coalesce(sum(r.quantity),0) from public.crewstock_loan_events r where r.contract_id=e.contract_id and r.parent_id=e.id and r.kind='return')) then
   raise exception 'Сначала верни выданный инвентарь: нельзя менять единицу или категорию';
  end if;
 end if;
 return new;
end;$$;
create trigger guard_loan_item_change before update of unit,category on public.kambuz_contract_items for each row execute function public.crewstock_guard_loan_item();
revoke all on function public.crewstock_guard_loan_item() from public,anon,authenticated;
commit;
