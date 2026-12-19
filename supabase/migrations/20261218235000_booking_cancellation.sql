alter table public.bookings
  add column cancelled_at timestamptz,
  add column cancelled_by uuid,
  add column cancellation_reason text;
grant select(cancelled_at,cancelled_by,cancellation_reason) on public.bookings to authenticated;
alter policy manage_paid_bookings on public.bookings using (
  cancelled_at is null and paid_at is not null and exists (
    select 1 from public.staff s where s.user_id=(select auth.uid())
      and (s.role='admin' or s.club_id=bookings.club)
  )
);

create function public.cancel_booking(p_id uuid,p_club text,p_actor uuid,p_revision integer,p_reason text)
returns text language plpgsql security invoker set search_path='' as $$
declare
  b public.bookings%rowtype;
begin
  if not exists(select 1 from public.staff where user_id=p_actor and
    (role='admin' or (role='club_admin' and club_id=p_club))) then return 'denied'; end if;
  if p_reason is null or length(trim(p_reason)) not between 3 and 500 then return 'reason'; end if;
  -- Same lock order as admit_ticket. A scan and a cancellation cannot both succeed.
  select * into b from public.bookings where id=p_id and club=p_club for update;
  if not found or b.cancelled_at is not null or b.revision is distinct from p_revision then return 'changed'; end if;
  if exists(select 1 from public.admission_tickets where booking_id=p_id and checked_at is not null)
    then return 'admitted'; end if;
  update public.bookings set cancelled_at=clock_timestamp(),cancelled_by=p_actor,
    cancellation_reason=trim(p_reason),revision=revision+1 where id=p_id;
  return 'cancelled';
end $$;
revoke all on function public.cancel_booking(uuid,text,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.cancel_booking(uuid,text,uuid,integer,text) to service_role;

create or replace function private.usage_by_day(p_club text, p_skip uuid default null)
returns table(day date, paid bigint, held bigint)
language sql stable security invoker set search_path='' as $$
  select coalesce(visit_date,(details->>'date')::date),
    coalesce(sum((details->'quantities'->>'adult')::integer) filter(where paid_at is not null),0),
    coalesce(sum((details->'quantities'->>'adult')::integer) filter(where paid_at is null),0)
  from public.bookings
  where club=p_club and cancelled_at is null and not needs_review and id is distinct from p_skip
    and (paid_at is not null or expires>extract(epoch from statement_timestamp())*1000)
  group by 1
$$;
create or replace function private.issue_admissions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.cancelled_at is null and new.paid_at is not null and new.txn is not null and not new.needs_review then
    insert into public.admission_tickets(booking_id,ordinal)
    select new.id,n from generate_series(1,(new.details->'quantities'->>'adult')::int) n
    on conflict(booking_id,ordinal) do nothing;
  end if;
  return new;
end $$;
create or replace function public.admit_ticket(p_club text,p_code text,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  b public.bookings%rowtype;
  ticket public.admission_tickets%rowtype;
  visit date;
  stamp timestamptz;
begin
  if not exists(select 1 from public.staff where user_id=p_actor and (role='admin' or club_id=p_club))
     or not exists(select 1 from public.clubs where id=p_club and active) then
    return jsonb_build_object('status','denied');
  end if;
  -- Serialize admissions and date changes on the same reservation.
  select r.* into b from public.bookings r join public.admission_tickets t on r.id=t.booking_id
    where t.code=p_code and r.club=p_club for update of r;
  if not found or b.cancelled_at is not null or b.paid_at is null or b.txn is null or b.needs_review then
    return jsonb_build_object('status','invalid');
  end if;
  select * into ticket from public.admission_tickets where code=p_code for update;
  if ticket.checked_at is not null then
    return jsonb_build_object('status','used','at',ticket.checked_at);
  end if;
  visit:=coalesce(b.visit_date,(b.details->>'date')::date);
  stamp:=clock_timestamp();
  if visit is distinct from (stamp at time zone 'America/Sao_Paulo')::date then
    return jsonb_build_object('status','date','date',visit);
  end if;
  update public.admission_tickets set checked_at=stamp,checked_by=p_actor
    where code=p_code and checked_at is null;
  if not found then return jsonb_build_object('status','used'); end if;
  return jsonb_build_object('status','accepted','at',stamp,'ordinal',ticket.ordinal,
    'total',(b.details->'quantities'->>'adult')::int,'booking',b.id);
end $$;
create or replace function public.gate_summary(p_club text) returns jsonb
language sql stable security invoker set search_path='' as $$
  with today as (
    select b.id,t.ordinal,t.checked_at
    from public.admission_tickets t join public.bookings b on b.id=t.booking_id
    where b.club=p_club and b.cancelled_at is null and b.paid_at is not null and not b.needs_review
    and coalesce(b.visit_date,(b.details->>'date')::date)=(now() at time zone 'America/Sao_Paulo')::date
  )
  select jsonb_build_object('total',count(*),'entered',count(checked_at),'recent',
    coalesce((select jsonb_agg(r order by r.checked_at desc) from (
      select * from today where checked_at is not null order by checked_at desc limit 8
    ) r),'[]'::jsonb)) from today
$$;
