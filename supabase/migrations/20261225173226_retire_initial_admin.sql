update public.pn_auth set aktif=false, pin_hash='', salt='', updated_at=now()
where role='ADMIN' and aktif and updated_at=(select updated_at from public.pn_config where key='gas_bridge_url')
  and (select count(*) from public.pn_auth)=1 and not exists (select 1 from public.pn_sessions)
  and not exists (select 1 from public.sisfo_snapshot);
update public.pn_config set value='' where key='gas_bridge_url' and updated_at=(select updated_at from public.pn_config where key='gas_bridge_url') and not exists (select 1 from public.sisfo_snapshot);
