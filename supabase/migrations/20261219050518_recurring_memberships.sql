alter table public.monthly_plans alter column handle drop not null,
  add column signup_url text check(signup_url ~ '^https://([a-z0-9-]+\.)*infinitepay\.(io|com\.br)/.+'),
  add column linked_by uuid;
alter table public.monthly_invoices alter column handle drop not null,
  add column confirmed_by uuid,
  add column confirmed_at timestamptz,
  add column received_cents integer check(received_cents>0);
insert into public.monthly_plans(name,cents,created_by)
select 'Reserve Prime',59999,user_id from public.staff where role='admin' order by user_id limit 1;

create or replace function public.manage_subscription(p_actor uuid,p_club text,p_plan uuid,p_start date,p_stop uuid)
returns text language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.staff where user_id=p_actor and role='admin') then return 'denied'; end if;
  perform 1 from public.clubs where id=p_club and (active or p_stop is not null) for update;
  if not found then return 'inactive'; end if;
  if p_stop is not null then
    update public.club_subscriptions set stopped_at=now(),stopped_by=p_actor
      where id=p_stop and club=p_club and stopped_at is null;
    if not found then return 'changed'; end if;
    return 'ok';
  end if;
  if p_start is null or p_start<(now() at time zone 'America/Sao_Paulo')::date or
    exists(select 1 from public.monthly_invoices where club=p_club and covered_until>=p_start)
    then return 'overlap'; end if;
  if not exists(select 1 from public.monthly_plans where id=p_plan and not archived and signup_url is not null) then return 'changed'; end if;
  insert into public.club_subscriptions(club,plan,starts,created_by) values(p_club,p_plan,p_start,p_actor)
    on conflict do nothing;
  if not found then return 'changed'; end if;
  return 'ok';
end $$;


create function public.confirm_membership(p_actor uuid,p_club text,p_id uuid,p_ref text,p_day date,p_amount integer)
returns text language plpgsql security invoker set search_path='' as $$
declare bill public.monthly_invoices%rowtype;
begin
  if not exists(select 1 from public.staff where user_id=p_actor and role='admin') then return 'denied'; end if;
  select * into bill from public.monthly_invoices where club=p_club and id=p_id for update;
  if not found or bill.paid_at is not null then return 'changed'; end if;
  if p_ref is null or trim(p_ref) !~ '^[A-Za-z0-9_.:/-]{4,120}$' or p_day is null
    or p_day>(now() at time zone 'America/Sao_Paulo')::date or p_day<bill.due-31
    or p_amount is null or p_amount<1 or p_amount>bill.cents then return 'invalid'; end if;
  if p_amount<>bill.cents and exists(select 1 from public.monthly_invoices
    where subscription=bill.subscription and due<bill.due) then return 'invalid'; end if;
  update public.monthly_invoices set txn=upper(trim(p_ref)),paid_at=(p_day+time '12:00') at time zone 'America/Sao_Paulo',
    received_cents=p_amount,confirmed_by=p_actor,confirmed_at=clock_timestamp() where id=p_id;
  return 'ok';
exception when unique_violation then return 'duplicate';
end $$;
revoke all on function public.confirm_membership(uuid,text,uuid,text,date,integer) from public,anon,authenticated;
grant execute on function public.confirm_membership(uuid,text,uuid,text,date,integer) to service_role;
