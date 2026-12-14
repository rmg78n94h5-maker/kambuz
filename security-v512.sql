begin;
revoke all on public.items from public,anon;
revoke truncate,trigger,references on public.items from authenticated;
create policy legacy_admin_only on public.items as restrictive for all to authenticated using (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin')) with check (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin'));
revoke all on public.operations from public,anon;
revoke truncate,trigger,references on public.operations from authenticated;
create policy legacy_admin_only on public.operations as restrictive for all to authenticated using (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin')) with check (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin'));
revoke all on public.item_prices from public,anon;
revoke truncate,trigger,references on public.item_prices from authenticated;
create policy legacy_admin_only on public.item_prices as restrictive for all to authenticated using (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin')) with check (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin'));
revoke all on public.item_merges from public,anon;
revoke truncate,trigger,references on public.item_merges from authenticated;
create policy legacy_admin_only on public.item_merges as restrictive for all to authenticated using (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin')) with check (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin'));
revoke all on public.operation_deletions from public,anon;
revoke truncate,trigger,references on public.operation_deletions from authenticated;
create policy legacy_admin_only on public.operation_deletions as restrictive for all to authenticated using (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin')) with check (exists(select 1 from public.crew_members m where m.user_id=(select auth.uid()) and m.role='admin'));
revoke all on public.crew_members from public,anon;
revoke insert,update,delete,truncate,trigger,references on public.crew_members from authenticated;
create policy crew_self_only on public.crew_members as restrictive for select to authenticated using(user_id=(select auth.uid()));
revoke execute on function public.handle_new_crew_user(),public.kambuz_normalize_item_barcode() from public,anon,authenticated;
alter function public.kambuz_normalize_item_barcode() set search_path='';
CREATE OR REPLACE FUNCTION public.kambuz_apply_operation(p_operation_id uuid, p_item_id uuid, p_type text, p_quantity numeric, p_target_qty numeric DEFAULT NULL::numeric, p_item_name text DEFAULT NULL::text, p_reason text DEFAULT NULL::text, p_comment text DEFAULT NULL::text, p_user_name text DEFAULT NULL::text, p_unit text DEFAULT NULL::text, p_created_at timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_previous numeric;v_next numeric;v_existing public.operations%rowtype;v_price numeric;v_source text;v_opqty numeric;
begin
 if auth.uid() is null or not exists(select 1 from public.crew_members where user_id=auth.uid() and role='admin') then raise exception 'Старый склад доступен администратору' using errcode='42501';end if;
 select * into v_existing from public.operations where id=p_operation_id;
 if found then return jsonb_build_object('status','already_applied','operation_id',v_existing.id,'previous_qty',v_existing.previous_qty,'new_qty',v_existing.new_qty);end if;
 select qty into v_previous from public.items where id=p_item_id for update;if not found then raise exception 'Товар не найден';end if;
 if p_type='receipt' then v_next:=v_previous+coalesce(p_quantity,0);
 elsif p_type='adjustment' then if p_target_qty is null then raise exception 'Для корректировки не указано фактическое количество';end if;v_next:=p_target_qty;
 elsif p_type in ('consumption','writeoff') then v_next:=v_previous-coalesce(p_quantity,0);
 else raise exception 'Неизвестный тип операции: %',p_type;end if;
 v_opqty:=case when p_type='adjustment' then abs(v_next-v_previous) else coalesce(p_quantity,0) end;
 if p_type in ('consumption','writeoff') then select accounting_unit_price_rub,source_ref into v_price,v_source from public.item_prices where item_id=p_item_id and effective_at<=coalesce(p_created_at,now()) order by effective_at desc,source_line desc limit 1;end if;
 insert into public.operations(id,item_id,item_name,type,quantity,reason,comment,user_name,unit,previous_qty,new_qty,created_at,unit_price_rub,cost_total_rub,price_source)
 values(p_operation_id,p_item_id,p_item_name,p_type,v_opqty,p_reason,p_comment,p_user_name,p_unit,v_previous,v_next,coalesce(p_created_at,now()),v_price,case when v_price is null then null else round(v_opqty*v_price,2) end,v_source);
 update public.items set qty=v_next,updated_at=now() where id=p_item_id;
 return jsonb_build_object('status','applied','operation_id',p_operation_id,'previous_qty',v_previous,'new_qty',v_next,'unit_price_rub',v_price,'cost_total_rub',case when v_price is null then null else round(v_opqty*v_price,2) end);
end;$function$;
CREATE OR REPLACE FUNCTION public.kambuz_create_contract(p_name text, p_imo text, p_start_date date, p_crew_count integer, p_daily_budget_rub numeric, p_copy boolean DEFAULT true, p_source_contract_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); c public.kambuz_contracts%rowtype; n integer:=0;
begin
  if u is null or not exists(select 1 from public.crew_members where user_id=u) then raise exception 'Требуется доступ к Камбузу'; end if;
  if p_source_contract_id is not null and not exists(select 1 from public.kambuz_contracts where id=p_source_contract_id and owner_id=u) then raise exception 'Контракт-источник недоступен'; end if;
  insert into public.kambuz_contracts(owner_id,name,imo,start_date,crew_count,daily_budget_rub)
  values(u,btrim(p_name),nullif(btrim(p_imo),''),p_start_date,p_crew_count,p_daily_budget_rub) returning * into c;
  if p_copy and p_source_contract_id is null then if auth.uid() is null or not exists(select 1 from public.crew_members where user_id=auth.uid() and role='admin') then raise exception 'Старый склад доступен администратору' using errcode='42501';end if; end if;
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
end $function$;
CREATE OR REPLACE FUNCTION public.kambuz_delete_consumption_operation(p_operation_id uuid, p_deleted_by text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_op public.operations%rowtype;
  v_current numeric;
  v_delta numeric;
  v_next numeric;
begin
 if auth.uid() is null or not exists(select 1 from public.crew_members where user_id=auth.uid() and role='admin') then raise exception 'Старый склад доступен администратору' using errcode='42501';end if;
  select * into v_op
  from public.operations
  where id = p_operation_id
  for update;

  if not found then
    return jsonb_build_object(
      'status','already_deleted',
      'operation_id',p_operation_id
    );
  end if;

  if v_op.type not in ('consumption','writeoff') then
    raise exception 'Удалять можно только расход или списание';
  end if;

  select qty into v_current
  from public.items
  where id = v_op.item_id
  for update;

  if not found then
    raise exception 'Товар для операции не найден';
  end if;

  v_delta := case
    when v_op.previous_qty is not null and v_op.new_qty is not null
      then abs(v_op.new_qty - v_op.previous_qty)
    else coalesce(v_op.quantity,0)
  end;

  insert into public.operation_deletions(
    operation_id,item_id,item_name,operation_type,quantity,unit,
    previous_qty,new_qty,unit_price_rub,cost_total_rub,
    original_created_at,deleted_by
  ) values (
    v_op.id,v_op.item_id,v_op.item_name,v_op.type,v_op.quantity,v_op.unit,
    v_op.previous_qty,v_op.new_qty,v_op.unit_price_rub,v_op.cost_total_rub,
    v_op.created_at,p_deleted_by
  )
  on conflict (operation_id) do nothing;

  v_next := coalesce(v_current,0) + v_delta;

  update public.items
  set qty = v_next,
      updated_at = now()
  where id = v_op.item_id;

  delete from public.operations where id = v_op.id;

  return jsonb_build_object(
    'status','deleted',
    'operation_id',v_op.id,
    'item_id',v_op.item_id,
    'returned_qty',v_delta,
    'new_qty',v_next
  );
end;
$function$;
CREATE OR REPLACE FUNCTION public.kambuz_merge_items(p_target_id uuid, p_source_id uuid, p_user_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_target public.items%rowtype;
  v_source public.items%rowtype;
  v_source_barcode text;
  v_qty_after numeric;
  v_target_unit text;
  v_source_unit text;
begin
 if auth.uid() is null or not exists(select 1 from public.crew_members where user_id=auth.uid() and role='admin') then raise exception 'Старый склад доступен администратору' using errcode='42501';end if;
  if p_target_id is null or p_source_id is null or p_target_id = p_source_id then
    raise exception 'Нужно выбрать две разные карточки';
  end if;

  select * into v_target from public.items where id = p_target_id for update;
  if not found then raise exception 'Основная карточка не найдена'; end if;

  select * into v_source from public.items where id = p_source_id for update;
  if not found then raise exception 'Дублирующая карточка не найдена'; end if;

  v_target_unit := regexp_replace(lower(trim(coalesce(v_target.unit, ''))), '\.$', '');
  v_source_unit := regexp_replace(lower(trim(coalesce(v_source.unit, ''))), '\.$', '');
  if v_target_unit <> v_source_unit then
    raise exception 'Единицы учета различаются: % и %', v_target.unit, v_source.unit;
  end if;

  v_source_barcode := nullif(trim(v_source.barcode), '');
  if nullif(trim(v_target.barcode), '') is null and v_source_barcode is not null then
    update public.items set barcode = null where id = p_source_id;
  end if;

  update public.operations
  set item_id = p_target_id
  where item_id = p_source_id;

  v_qty_after := coalesce(v_target.qty, 0) + coalesce(v_source.qty, 0);

  update public.items
  set qty = v_qty_after,
      min_qty = greatest(coalesce(v_target.min_qty, 0), coalesce(v_source.min_qty, 0)),
      brand = coalesce(nullif(trim(v_target.brand), ''), nullif(trim(v_source.brand), '')),
      barcode = coalesce(nullif(trim(v_target.barcode), ''), v_source_barcode),
      subcategory = coalesce(nullif(trim(v_target.subcategory), ''), nullif(trim(v_source.subcategory), '')),
      volume = case when coalesce(v_target.volume, 0) > 0 then v_target.volume else v_source.volume end,
      package_unit = coalesce(nullif(trim(v_target.package_unit), ''), nullif(trim(v_source.package_unit), '')),
      location = coalesce(nullif(trim(v_target.location), ''), nullif(trim(v_source.location), '')),
      notes = coalesce(nullif(trim(v_target.notes), ''), nullif(trim(v_source.notes), '')),
      updated_at = now()
  where id = p_target_id;

  insert into public.item_merges (
    target_item_id, source_item_id, target_name, source_name,
    target_qty_before, source_qty_before, qty_after, user_name
  ) values (
    p_target_id, p_source_id, v_target.name, v_source.name,
    coalesce(v_target.qty, 0), coalesce(v_source.qty, 0), v_qty_after, p_user_name
  );

  delete from public.items where id = p_source_id;

  return jsonb_build_object(
    'status', 'merged',
    'target_id', p_target_id,
    'source_id', p_source_id,
    'target_name', v_target.name,
    'source_name', v_source.name,
    'target_qty_before', coalesce(v_target.qty, 0),
    'source_qty_before', coalesce(v_source.qty, 0),
    'qty_after', v_qty_after
  );
end;
$function$;
commit;
