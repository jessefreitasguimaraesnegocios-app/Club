create table public.admission_tickets (
  booking_id uuid not null references public.bookings(id),
  ordinal smallint not null check(ordinal between 1 and 99),
  code text not null unique default upper(left(replace(gen_random_uuid()::text,'-',''),24)),
  checked_at timestamptz,
  checked_by uuid,
  primary key(booking_id,ordinal),
  check((checked_at is null)=(checked_by is null))
);
create index admission_checked_idx on public.admission_tickets(checked_at) where checked_at is not null;
alter table public.admission_tickets enable row level security;
revoke all on public.admission_tickets from public,anon,authenticated;
grant select,insert,update on public.admission_tickets to service_role;
create policy ticket_backend on public.admission_tickets for all to service_role using (true) with check(true);

create function private.issue_admissions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.paid_at is not null and new.txn is not null and not new.needs_review then
    insert into public.admission_tickets(booking_id,ordinal)
    select new.id,n from generate_series(1,(new.details->'quantities'->>'adult')::int) n
    on conflict(booking_id,ordinal) do nothing;
  end if;
  return new;
end $$;
revoke execute on function private.issue_admissions() from public,anon,authenticated;
create trigger issue_admissions after insert or update of paid_at,visit_date on public.bookings
for each row execute function private.issue_admissions();

insert into public.admission_tickets(booking_id,ordinal)
select b.id,n from public.bookings b cross join lateral
  generate_series(1,(b.details->'quantities'->>'adult')::int) n
where b.paid_at is not null and b.txn is not null and not b.needs_review
on conflict(booking_id,ordinal) do nothing;

create function private.guard_admitted_visit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if coalesce(old.visit_date,(old.details->>'date')::date) is distinct from
     coalesce(new.visit_date,(new.details->>'date')::date) and exists (
     select 1 from public.admission_tickets where booking_id=old.id and checked_at is not null
  ) then raise exception 'ALREADY_ADMITTED'; end if;
  return new;
end $$;
revoke execute on function private.guard_admitted_visit() from public,anon,authenticated;
create trigger check_admitted_visit before update of visit_date on public.bookings
for each row execute function private.guard_admitted_visit();

create function public.admit_ticket(p_club text,p_code text,p_actor uuid) returns jsonb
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
  if not found or b.paid_at is null or b.txn is null or b.needs_review then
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
revoke all on function public.admit_ticket(text,text,uuid) from public,anon,authenticated;
grant execute on function public.admit_ticket(text,text,uuid) to service_role;

create function public.gate_summary(p_club text) returns jsonb
language sql stable security invoker set search_path='' as $$
  with today as (
    select b.id,t.ordinal,t.checked_at
    from public.admission_tickets t join public.bookings b on b.id=t.booking_id
    where b.club=p_club and b.paid_at is not null and not b.needs_review
    and coalesce(b.visit_date,(b.details->>'date')::date)=(now() at time zone 'America/Sao_Paulo')::date
  )
  select jsonb_build_object('total',count(*),'entered',count(checked_at),'recent',
    coalesce((select jsonb_agg(r order by r.checked_at desc) from (
      select * from today where checked_at is not null order by checked_at desc limit 8
    ) r),'[]'::jsonb)) from today
$$;
revoke all on function public.gate_summary(text) from public,anon,authenticated;
grant execute on function public.gate_summary(text) to service_role;
