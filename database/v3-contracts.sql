-- Additive contract storage. Original tables and old clients remain untouched.
begin;
create table public.v3_contracts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id),
 name text not null check(length(btrim(name)) between 1 and 100),
 imo text check(imo is null or imo ~ '^[0-9]{7}$'),
 start_date date not null,
 end_date date,
 crew integer not null check(crew between 1 and 1000),
 currency text not null default 'RUB' check(currency='RUB'),
 daily_budget numeric check(daily_budget is null or daily_budget>=0),
 status text not null default 'active' check(status in ('active','archived')),
 created_at timestamptz not null default now(),
 check(end_date is null or end_date>=start_date)
);
alter table public.v3_contracts enable row level security;
revoke all on public.v3_contracts from public, anon, authenticated;
grant select,insert,update on public.v3_contracts to authenticated;
create policy v3_contract_read on public.v3_contracts for select to authenticated using(owner_id=(select auth.uid()));
create policy v3_contract_create on public.v3_contracts for insert to authenticated with check(owner_id=(select auth.uid()) and status='active' and exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin'));
create policy v3_contract_update on public.v3_contracts for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create table public.v3_items (like public.items including defaults including constraints, contract_id uuid not null references public.v3_contracts(id), primary key(id), unique(contract_id,id));
alter table public.v3_items enable row level security;
revoke all on public.v3_items from public, anon, authenticated;
grant select,insert,update,delete on public.v3_items to authenticated;
create policy v3_items_read on public.v3_items for select to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy v3_items_write on public.v3_items for all to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create table public.v3_operations (like public.operations including defaults including constraints, contract_id uuid not null references public.v3_contracts(id), primary key(id), unique(contract_id,id));
alter table public.v3_operations enable row level security;
revoke all on public.v3_operations from public, anon, authenticated;
grant select,insert,update,delete on public.v3_operations to authenticated;
create policy v3_operations_read on public.v3_operations for select to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy v3_operations_write on public.v3_operations for all to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create table public.v3_item_prices (like public.item_prices including defaults including constraints, contract_id uuid not null references public.v3_contracts(id), primary key(id), unique(contract_id,id));
alter table public.v3_item_prices enable row level security;
revoke all on public.v3_item_prices from public, anon, authenticated;
grant select,insert,update,delete on public.v3_item_prices to authenticated;
create policy v3_item_prices_read on public.v3_item_prices for select to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy v3_item_prices_write on public.v3_item_prices for all to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create table public.v3_item_merges (like public.item_merges including defaults including constraints, contract_id uuid not null references public.v3_contracts(id), primary key(id), unique(contract_id,id));
alter table public.v3_item_merges enable row level security;
revoke all on public.v3_item_merges from public, anon, authenticated;
grant select,insert,update,delete on public.v3_item_merges to authenticated;
create policy v3_item_merges_read on public.v3_item_merges for select to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy v3_item_merges_write on public.v3_item_merges for all to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create table public.v3_operation_deletions (like public.operation_deletions including defaults including constraints, contract_id uuid not null references public.v3_contracts(id), primary key(operation_id), unique(contract_id,operation_id));
alter table public.v3_operation_deletions enable row level security;
revoke all on public.v3_operation_deletions from public, anon, authenticated;
grant select,insert,update,delete on public.v3_operation_deletions to authenticated;
create policy v3_operation_deletions_read on public.v3_operation_deletions for select to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy v3_operation_deletions_write on public.v3_operation_deletions for all to authenticated using(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.v3_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
alter table public.v3_operations add foreign key(contract_id,item_id) references public.v3_items(contract_id,id) on delete restrict;
alter table public.v3_item_prices add foreign key(contract_id,item_id) references public.v3_items(contract_id,id) on delete restrict;
create unique index v3_barcode_unique on public.v3_items(contract_id,barcode) where barcode is not null;
create unique index v3_price_line_unique on public.v3_item_prices(contract_id,source_ref,source_line);
create index v3_ops_date on public.v3_operations(contract_id,created_at desc);
create index v3_ops_item on public.v3_operations(contract_id,item_id);
create index v3_prices_item on public.v3_item_prices(contract_id,item_id,effective_at desc);
create trigger v3_normalize_barcode before insert or update of barcode on public.v3_items for each row execute function public.kambuz_normalize_item_barcode();
-- Contract IDs cannot be moved even between contracts of the same owner.
create function public.v3_no_contract_move() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.contract_id is distinct from old.contract_id then raise exception 'Contract is immutable'; end if;
 return new;
end;$$;
revoke all on function public.v3_no_contract_move() from public, anon, authenticated;
create trigger v3_no_move before update on public.v3_items for each row execute function public.v3_no_contract_move();
create trigger v3_no_move before update on public.v3_operations for each row execute function public.v3_no_contract_move();
create trigger v3_no_move before update on public.v3_item_prices for each row execute function public.v3_no_contract_move();
create trigger v3_no_move before update on public.v3_item_merges for each row execute function public.v3_no_contract_move();
create trigger v3_no_move before update on public.v3_operation_deletions for each row execute function public.v3_no_contract_move();
create function public.v3_apply_operation(p_contract_id uuid,p_operation_id uuid,p_item_id uuid,p_type text,p_quantity numeric,p_target_qty numeric default null,p_item_name text default null,p_reason text default null,p_comment text default null,p_user_name text default null,p_unit text default null,p_created_at timestamptz default now()) returns jsonb language plpgsql security invoker set search_path='' as $$
declare prev numeric; nxt numeric; opqty numeric; price numeric; source text; old public.v3_operations%rowtype; item public.v3_items%rowtype;
begin
 if not exists(select 1 from public.v3_contracts c where c.id=p_contract_id and c.owner_id=auth.uid() and c.status='active') then raise exception 'Contract not writable'; end if;
 select * into item from public.v3_items where contract_id=p_contract_id and id=p_item_id for update;
 if not found then raise exception 'Item not found in contract'; end if;
 select * into old from public.v3_operations where contract_id=p_contract_id and id=p_operation_id;
 if found then
   if old.item_id<>p_item_id or old.type<>p_type then raise exception 'Operation ID conflict'; end if;
   return jsonb_build_object('status','already_applied','operation_id',old.id,'previous_qty',old.previous_qty,'new_qty',old.new_qty,'unit_price_rub',old.unit_price_rub,'cost_total_rub',old.cost_total_rub);
 end if;
 if exists(select 1 from public.v3_operation_deletions where contract_id=p_contract_id and operation_id=p_operation_id) then return jsonb_build_object('status','already_deleted','operation_id',p_operation_id); end if;
 prev:=item.qty;
 if p_type='adjustment' then
   if p_target_qty is null or p_target_qty<0 then raise exception 'Invalid target quantity'; end if;
   nxt:=p_target_qty; opqty:=abs(nxt-prev);
 elsif p_type in ('receipt','consumption','writeoff') then
   if p_quantity is null or p_quantity<=0 then raise exception 'Invalid quantity'; end if;
   opqty:=p_quantity; nxt:=case when p_type='receipt' then prev+opqty else prev-opqty end;
 else raise exception 'Invalid operation type'; end if;
 if nxt<0 then raise exception 'Insufficient stock'; end if;
 if p_type in ('consumption','writeoff') then
   select accounting_unit_price_rub,source_ref into price,source from public.v3_item_prices where contract_id=p_contract_id and item_id=p_item_id and effective_at<=coalesce(p_created_at,now()) order by effective_at desc,source_line desc limit 1;
   if price is null and item.price_rub is not null and item.price_updated_at<=coalesce(p_created_at,now()) then price:=item.price_rub; source:='manual'; end if;
 end if;
 insert into public.v3_operations(contract_id,id,item_id,item_name,type,quantity,reason,comment,user_name,unit,previous_qty,new_qty,created_at,unit_price_rub,cost_total_rub,price_source)
 values(p_contract_id,p_operation_id,p_item_id,item.name,p_type,opqty,p_reason,p_comment,p_user_name,item.unit,prev,nxt,coalesce(p_created_at,now()),price,case when price is not null then round(price*opqty,2) end,source);
 update public.v3_items set qty=nxt,updated_at=now() where contract_id=p_contract_id and id=p_item_id;
 return jsonb_build_object('status','applied','operation_id',p_operation_id,'previous_qty',prev,'new_qty',nxt,'unit_price_rub',price,'cost_total_rub',case when price is not null then round(price*opqty,2) end);
end;$$;
revoke all on function public.v3_apply_operation(uuid,uuid,uuid,text,numeric,numeric,text,text,text,text,text,timestamptz) from public,anon;
grant execute on function public.v3_apply_operation(uuid,uuid,uuid,text,numeric,numeric,text,text,text,text,text,timestamptz) to authenticated;
create function public.v3_delete_consumption_operation(p_contract_id uuid,p_operation_id uuid,p_deleted_by text default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare op public.v3_operations%rowtype; next_qty numeric;
begin
 if not exists(select 1 from public.v3_contracts c where c.id=p_contract_id and c.owner_id=auth.uid() and c.status='active') then raise exception 'Contract not writable'; end if;
 select * into op from public.v3_operations where contract_id=p_contract_id and id=p_operation_id for update;
 if not found then return jsonb_build_object('status','already_deleted'); end if;
 if op.type not in ('consumption','writeoff') then raise exception 'Invalid operation type'; end if;
 insert into public.v3_operation_deletions(contract_id,operation_id,item_id,item_name,operation_type,quantity,unit,previous_qty,new_qty,unit_price_rub,cost_total_rub,original_created_at,deleted_by)
 values(p_contract_id,op.id,op.item_id,op.item_name,op.type,op.quantity,op.unit,op.previous_qty,op.new_qty,op.unit_price_rub,op.cost_total_rub,op.created_at,p_deleted_by);
 update public.v3_items set qty=qty+op.quantity,updated_at=now() where contract_id=p_contract_id and id=op.item_id returning qty into next_qty;
 delete from public.v3_operations where contract_id=p_contract_id and id=p_operation_id;
 return jsonb_build_object('status','deleted','operation_id',p_operation_id,'item_id',op.item_id,'returned_qty',op.quantity,'new_qty',next_qty);
end;$$;
revoke all on function public.v3_delete_consumption_operation(uuid,uuid,text) from public,anon;
grant execute on function public.v3_delete_consumption_operation(uuid,uuid,text) to authenticated;
-- Merging is deliberately disabled in v3 until price history reconciliation is tested.
commit;
