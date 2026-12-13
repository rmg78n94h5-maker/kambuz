begin;
alter table public.kambuz_contracts add column closed_at timestamptz;
grant update(status) on public.kambuz_contracts to authenticated;
create policy contracts_owner_close on public.kambuz_contracts for update to authenticated using(owner_id=(select auth.uid()) and status='active') with check(owner_id=(select auth.uid()) and status='archived');
create function public.kambuz_contract_close_stamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status<>'active' or new.status<>'archived' then raise exception 'Contract cannot be reopened';end if;
 new.closed_at:=now();
 return new;
end;$$;
revoke all on function public.kambuz_contract_close_stamp() from public,anon,authenticated;
create trigger contract_close_stamp before update of status on public.kambuz_contracts for each row execute function public.kambuz_contract_close_stamp();
create schema if not exists kambuz_private;
revoke all on schema kambuz_private from public,anon,authenticated;
create function kambuz_private.guard_contract_write() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid; st text; own uuid;
begin
 if TG_OP='DELETE' then cid:=old.contract_id;else cid:=new.contract_id;end if;
 if TG_OP='UPDATE' and new.contract_id is distinct from old.contract_id then raise exception 'Contract scope is immutable';end if;
 select status,owner_id into st,own from public.kambuz_contracts where id=cid for share;
 if not found or st<>'active' then raise exception 'Contract is archived or missing';end if;
 if auth.uid() is not null and auth.uid()<>own then raise exception 'Contract access denied';end if;
 if TG_OP='DELETE' then return old;end if;return new;
end;$$;
revoke all on function kambuz_private.guard_contract_write() from public,anon,authenticated;
create trigger guard_archive_write before insert or update or delete on public.kambuz_contract_items for each row execute function kambuz_private.guard_contract_write();
create trigger guard_archive_write before insert or update or delete on public.kambuz_contract_operations for each row execute function kambuz_private.guard_contract_write();
create trigger guard_archive_write before insert or update or delete on public.kambuz_contract_item_prices for each row execute function kambuz_private.guard_contract_write();
create trigger guard_archive_write before insert or update or delete on public.kambuz_contract_item_merges for each row execute function kambuz_private.guard_contract_write();
create trigger guard_archive_write before insert or update or delete on public.kambuz_contract_operation_deletions for each row execute function kambuz_private.guard_contract_write();
commit;