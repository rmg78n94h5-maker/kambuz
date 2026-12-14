begin;
create table public.crewstock_work_events (
 id uuid primary key,
 contract_id uuid not null references public.kambuz_contracts(id),
 kind text not null check(kind in ('task','done','retire','temperature','note')),
 task_id uuid,
 work_date date not null check(work_date between '1900-01-01' and '2200-01-01'),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=10000),
 recorded_at timestamptz not null,
 received_at timestamptz not null default now(),
 unique(contract_id,id),
 foreign key(contract_id,task_id) references public.crewstock_work_events(contract_id,id),
 check((kind in ('done','retire'))=(task_id is not null))
);
create index crewstock_work_contract_idx on public.crewstock_work_events(contract_id,id);
create index crewstock_work_task_idx on public.crewstock_work_events(contract_id,task_id);
alter table public.crewstock_work_events enable row level security;
revoke all on public.crewstock_work_events from public,anon,authenticated;
grant select,insert on public.crewstock_work_events to authenticated;
create policy work_read on public.crewstock_work_events for select to authenticated using(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid())));
create policy work_insert on public.crewstock_work_events for insert to authenticated with check(exists(select 1 from public.kambuz_contracts c where c.id=contract_id and c.owner_id=(select auth.uid()) and c.status='active'));
create trigger guard_archive before insert or update or delete on public.crewstock_work_events for each row execute function kambuz_private.guard_contract_write();
create function public.crewstock_validate_work_event() returns trigger language plpgsql security invoker set search_path='' as $$
declare p jsonb:=new.payload;t public.crewstock_work_events%rowtype;v numeric;lo numeric;hi numeric;n int;
begin
 if new.kind='task' then
  n:=(p->>'interval_days')::int;
  if length(btrim(coalesce(p->>'title',''))) not between 1 and 200 or length(btrim(coalesce(p->>'place',''))) not between 1 and 120 or coalesce(p->>'category','') not in ('daily','general','sanitation','linen','other') or n is null or n<1 or n>365 then raise exception 'Проверь задачу и периодичность';end if;
 elsif new.kind in ('done','retire') then
  select * into t from public.crewstock_work_events where contract_id=new.contract_id and id=new.task_id and kind='task';
  if not found or new.work_date<t.work_date then raise exception 'Исходная задача не найдена или неверная дата';end if;
  if length(coalesce(p->>'note',''))>2000 then raise exception 'Слишком длинное примечание';end if;
  if new.kind='retire' and length(btrim(coalesce(p->>'note','')))=0 then raise exception 'Укажи причину отключения задачи';end if;
 elsif new.kind='temperature' then
  v:=(p->>'value')::numeric;lo:=(p->>'min')::numeric;hi:=(p->>'max')::numeric;
  if length(btrim(coalesce(p->>'place',''))) not between 1 and 120 or v is null or not(v between -100 and 100) or lo is null or hi is null or not(lo between -100 and 100 and hi between -100 and 100 and lo<=hi) or length(coalesce(p->>'action',''))>2000 or coalesce(p->>'measured_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Проверь температуру и установленные пределы';end if;
  if (v<lo or v>hi) and length(btrim(coalesce(p->>'action','')))=0 then raise exception 'Укажи корректирующее действие при отклонении';end if;
 elsif new.kind='note' then
  if length(btrim(coalesce(p->>'note',''))) not between 1 and 2000 then raise exception 'Укажи текст передачи дел';end if;
 end if;
 new.received_at:=now();
 return new;
end;$$;
create trigger validate_work_event before insert on public.crewstock_work_events for each row execute function public.crewstock_validate_work_event();
revoke all on function public.crewstock_validate_work_event() from public,anon,authenticated;
commit;