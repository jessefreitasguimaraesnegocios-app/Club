create table public.billing_contacts (
  club text primary key references public.clubs(id),
  email text check(length(email) between 3 and 254),
  whatsapp text check(whatsapp ~ '^[1-9][0-9]{9,14}$'),
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);
create table public.billing_notices (
  id uuid primary key default gen_random_uuid(),
  club text not null references public.clubs(id),
  subscription uuid not null references public.club_subscriptions(id),
  due date not null,
  offset_days integer not null check(offset_days in (-3,0,1,7)),
  channel text not null check(channel in ('email','whatsapp')),
  state text not null default 'processing' check(state in ('processing','accepted','failed','uncertain','skipped')),
  provider_id text,
  created_at timestamptz not null default now(),
  unique(subscription,due,channel,offset_days)
);
create index notices_history on public.billing_notices(club,created_at desc);
alter table public.billing_contacts enable row level security;
revoke all on public.billing_contacts from public,anon,authenticated;
grant select,insert,update on public.billing_contacts to service_role;
create policy notice_backend on public.billing_contacts for all to service_role using(true) with check(true);
alter table public.billing_notices enable row level security;
revoke all on public.billing_notices from public,anon,authenticated;
grant select,insert,update on public.billing_notices to service_role;
create policy notice_backend on public.billing_notices for all to service_role using(true) with check(true);

-- Derive the advance reminder from the original anchor, even for short months.
create function public.reminder_candidates(p_date date)
returns table(subscription uuid,club text,due date,offset_days integer,channel text,destination text,club_name text,plan_name text,cents integer)
language sql stable security invoker set search_path='' as $$
  with cycles as (
    select i.subscription,i.club,i.due,i.name,i.cents
    from public.monthly_invoices i where i.paid_at is null and p_date-i.due in (0,1,7)
    union all
    select s.id,s.club,p_date+3,p.name,p.cents
    from public.club_subscriptions s join public.monthly_plans p on p.id=s.plan
    where s.starts<=p_date+3 and (s.starts+make_interval(months=>
      (extract(year from p_date+3)::int-extract(year from s.starts)::int)*12+
      extract(month from p_date+3)::int-extract(month from s.starts)::int))::date=p_date+3
      and not exists(select 1 from public.monthly_invoices i where i.subscription=s.id and i.due=p_date+3 and i.paid_at is not null)
  )
  select c.subscription,c.club,c.due,p_date-c.due,d.channel,d.destination,b.name,c.name,c.cents
  from cycles c join public.club_subscriptions s on s.id=c.subscription and s.stopped_at is null
  join public.clubs b on b.id=c.club and b.active
  join public.billing_contacts a on a.club=c.club
  cross join lateral (values ('email',a.email),('whatsapp',a.whatsapp)) d(channel,destination)
  where d.destination is not null
$$;

create function public.claim_reminders(p_channels text[])
returns table(id uuid,channel text)
language sql volatile security invoker set search_path='' as $$
  insert into public.billing_notices(subscription,club,due,offset_days,channel)
  select c.subscription,c.club,c.due,c.offset_days,c.channel
  from public.reminder_candidates((now() at time zone 'America/Sao_Paulo')::date) c
  where c.channel=any(p_channels) and not exists (
    select 1 from public.billing_notices n where n.subscription=c.subscription and n.due=c.due
      and n.offset_days=c.offset_days and n.channel=c.channel)
  order by c.subscription,c.channel limit 20
  on conflict do nothing returning id,channel
$$;

create function public.notice_payload(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select to_jsonb(c) from public.billing_notices n
    join public.reminder_candidates((now() at time zone 'America/Sao_Paulo')::date) c
    using(subscription,club,due,offset_days,channel)
  where n.id=p_id and n.state='processing'
$$;
revoke all on function public.reminder_candidates(date),public.claim_reminders(text[]),public.notice_payload(uuid) from public,anon,authenticated;
grant execute on function public.reminder_candidates(date),public.claim_reminders(text[]),public.notice_payload(uuid) to service_role;

-- The scheduler uses a private bearer shared with the production function.
create extension if not exists pg_net with schema extensions;
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'club_billing_cron')
where not exists(select 1 from vault.secrets where name='club_billing_cron');

create function private.dispatch_billing_notices() returns void
language plpgsql security invoker set search_path='' as $$
declare
  local_time timestamp:=now() at time zone 'America/Sao_Paulo';
  token text;
begin
  if extract(hour from local_time)<>9 then return; end if;
  perform public.issue_monthly_invoices();
  if not exists (
    select 1 from public.reminder_candidates(local_time::date) c
    where not exists (select 1 from public.billing_notices n where n.subscription=c.subscription
      and n.due=c.due and n.channel=c.channel and n.offset_days=c.offset_days)
  ) then return; end if;
  select decrypted_secret into strict token from vault.decrypted_secrets where name='club_billing_cron';
  perform net.http_post(url:='https://club-pi.vercel.app/api/billing-notices',
    headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json'),
    body:='{}'::jsonb,timeout_milliseconds:=55000);
end $$;
revoke all on function private.dispatch_billing_notices() from public,anon,authenticated,service_role;
-- First batch at 09:00, additional batches only while unclaimed reminders remain.
select cron.schedule('club-billing-notices','0-14 12 * * *','select private.dispatch_billing_notices()');
