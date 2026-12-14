begin;
create table public.crewstock_impa_links(
 contract_id uuid not null references public.kambuz_contracts(id),
 item_id uuid not null,
 code text not null check(code ~ '^[0-9]{6}$'),
 stock_unit text not null check(length(btrim(stock_unit)) between 1 and 80),
 order_unit text not null check(length(btrim(order_unit)) between 1 and 80),
 stock_per_order numeric not null check(stock_per_order>0 and stock_per_order<=1000000),
 updated_at timestamptz not null default now(),
 primary key(contract_id,item_id),
 foreign key(contract_id,item_id) references public.kambuz_contract_items(contract_id,id) on delete cascade
);
alter table public.crewstock_impa_links enable row level security;
revoke all on public.crewstock_impa_links from public,anon,authenticated;
grant select,insert,update,delete on public.crewstock_impa_links to authenticated;
create policy impa_link_read on public.crewstock_impa_links for select to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy impa_link_write on public.crewstock_impa_links for all to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active')) with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active') and exists(select 1 from public.kambuz_contract_items i where i.contract_id=crewstock_impa_links.contract_id and i.id=crewstock_impa_links.item_id and i.unit=crewstock_impa_links.stock_unit and i.category in ('Химия','Хозтовары','Посуда','Инвентарь')));
create trigger guard_impa_archive before insert or update or delete on public.crewstock_impa_links for each row execute function kambuz_private.guard_contract_write();
commit;