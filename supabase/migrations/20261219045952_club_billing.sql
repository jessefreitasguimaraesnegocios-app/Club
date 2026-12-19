create table public.monthly_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(trim(name)) between 2 and 80),
  cents integer not null check(cents between 1 and 100000000),
  handle text not null check(handle ~ '^[a-zA-Z0-9_-]{1,100}$'),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  archived boolean not null default false
);
create table public.club_subscriptions (
  id uuid primary key default gen_random_uuid(),
  club text not null references public.clubs(id),
  plan uuid not null references public.monthly_plans(id),
  starts date not null,
  created_by uuid not null,
  stopped_by uuid,
  stopped_at timestamptz
);
create unique index one_active_subscription on public.club_subscriptions(club) where stopped_at is null;
create index subscription_plan on public.club_subscriptions(plan);
create table public.monthly_invoices (
  id uuid primary key default gen_random_uuid(),
  subscription uuid not null references public.club_subscriptions(id),
  club text not null references public.clubs(id),
  name text not null,
  cents integer not null check(cents>0),
  handle text not null,
  due date not null,
  covered_until date not null,
  url text,
  txn text unique,
  paid_at timestamptz,
  check ((txn is null)=(paid_at is null)),
  unique(subscription,due),
  unique(club,due)
);
alter table public.monthly_plans enable row level security;
revoke all on public.monthly_plans from public,anon,authenticated;
grant select,insert,update on public.monthly_plans to service_role;
create policy billing_backend on public.monthly_plans for all to service_role using(true) with check(true);
alter table public.club_subscriptions enable row level security;
revoke all on public.club_subscriptions from public,anon,authenticated;
grant select,insert,update on public.club_subscriptions to service_role;
create policy billing_backend on public.club_subscriptions for all to service_role using(true) with check(true);
alter table public.monthly_invoices enable row level security;
revoke all on public.monthly_invoices from public,anon,authenticated;
grant select,insert,update on public.monthly_invoices to service_role;
create policy billing_backend on public.monthly_invoices for all to service_role using(true) with check(true);

-- Always calculate each month from the original day, including starts on the 29th–31st.
create function public.issue_monthly_invoices() returns void
language plpgsql security invoker set search_path='' as $$
declare today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into public.monthly_invoices(subscription,club,name,cents,handle,due,covered_until)
  select s.id,s.club,p.name,p.cents,p.handle,(s.starts+make_interval(months=>n))::date,
    (s.starts+make_interval(months=>n+1))::date-1
  from (select * from public.club_subscriptions where stopped_at is null and starts<=today for update) s
  join public.monthly_plans p on p.id=s.plan
  join public.clubs c on c.id=s.club and c.active
  cross join lateral generate_series(0,(today-s.starts)/28) n
  where (s.starts+make_interval(months=>n))::date<=today
  on conflict(subscription,due) do nothing;
end $$;
revoke all on function public.issue_monthly_invoices() from public,anon,authenticated;
grant execute on function public.issue_monthly_invoices() to service_role;

create function public.manage_subscription(p_actor uuid,p_club text,p_plan uuid,p_start date,p_stop uuid)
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
  if not exists(select 1 from public.monthly_plans where id=p_plan and not archived) then return 'changed'; end if;
  insert into public.club_subscriptions(club,plan,starts,created_by) values(p_club,p_plan,p_start,p_actor)
    on conflict do nothing;
  if not found then return 'changed'; end if;
  return 'ok';
end $$;
revoke all on function public.manage_subscription(uuid,text,uuid,date,uuid) from public,anon,authenticated;
grant execute on function public.manage_subscription(uuid,text,uuid,date,uuid) to service_role;

-- Daily at 00:05 São Paulo. The panel also catches up after downtime.
create extension if not exists pg_cron;
select cron.schedule('club-monthly-invoices','5 3 * * *','select public.issue_monthly_invoices()');
