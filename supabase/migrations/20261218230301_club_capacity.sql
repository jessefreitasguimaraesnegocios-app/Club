-- Null means no limit. A zero override closes the day to new reservations.
alter table public.clubs add column daily_capacity integer check (daily_capacity between 1 and 1000000);
alter table public.bookings add column needs_review boolean not null default false;
grant select(needs_review) on public.bookings to authenticated;

create table public.capacity_days (
  club text references public.clubs(id) not null,
  day date not null,
  slots integer not null check (slots between 0 and 1000000),
  primary key(club,day)
);
alter table public.capacity_days enable row level security;
revoke all on public.capacity_days from public,anon,authenticated;
grant all on public.capacity_days to service_role;
create policy capacity_backend on public.capacity_days for all to service_role using(true) with check(true);

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to service_role;
create function private.usage_by_day(p_club text, p_skip uuid default null)
returns table(day date, paid bigint, held bigint)
language sql stable security invoker set search_path='' as $$
  select coalesce(visit_date,(details->>'date')::date),
    coalesce(sum((details->'quantities'->>'adult')::integer) filter(where paid_at is not null),0),
    coalesce(sum((details->'quantities'->>'adult')::integer) filter(where paid_at is null),0)
  from public.bookings
  where club=p_club and not needs_review and id is distinct from p_skip
    and (paid_at is not null or expires>extract(epoch from statement_timestamp())*1000)
  group by 1
$$;
revoke all on function private.usage_by_day(text,uuid) from public,anon,authenticated;
grant execute on function private.usage_by_day(text,uuid) to service_role;

create function public.club_calendar(p_club text,p_start date,p_end date)
returns table(day date,base integer,override_slots integer,paid bigint,held bigint)
language sql stable security invoker set search_path='' as $$
  select p_start+i,c.daily_capacity,d.slots,coalesce(u.paid,0),coalesce(u.held,0)
  from public.clubs c
  cross join generate_series(0,least(p_end-p_start,365)) i
  left join public.capacity_days d on d.club=c.id and d.day=p_start+i
  left join private.usage_by_day(p_club) u on u.day=p_start+i
  where c.id=p_club and c.active order by 1
$$;

create function public.configure_capacity(p_club text,p_slots integer,p_start date,p_end date)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('club-capacity:'||p_club,0));
  if not exists(select 1 from public.clubs where id=p_club and active)
     or p_slots<0 or p_slots>1000000 then raise exception 'INVALID_CAPACITY'; end if;
  if p_start is null and p_end is null then
    if p_slots=0 then raise exception 'INVALID_CAPACITY'; end if;
    if exists (
      select 1 from private.usage_by_day(p_club) u
      where u.day >= (now() at time zone 'America/Sao_Paulo')::date
        and u.held+u.paid>p_slots
        and not exists(select 1 from public.capacity_days d where d.club=p_club and d.day=u.day)
    ) then raise exception 'CAPACITY_IN_USE'; end if;
    update public.clubs set daily_capacity=p_slots where id=p_club;
    return;
  end if;
  if p_start is null or p_end is null or p_end<p_start or p_end-p_start>365
     or p_start<(now() at time zone 'America/Sao_Paulo')::date then raise exception 'INVALID_RANGE'; end if;
  if p_slots is distinct from 0 and exists (
    select 1 from private.usage_by_day(p_club) u
    where u.day between p_start and p_end and u.held+u.paid >
      coalesce(p_slots,(select daily_capacity from public.clubs where id=p_club))
  ) then raise exception 'CAPACITY_IN_USE'; end if;
  if p_slots is null then
    delete from public.capacity_days where club=p_club and day between p_start and p_end;
  else
    insert into public.capacity_days(club,day,slots)
    select p_club,p_start+i,p_slots from generate_series(0,p_end-p_start) i
    on conflict(club,day) do update set slots=excluded.slots;
  end if;
end $$;
revoke execute on function public.club_calendar(text,date,date),public.configure_capacity(text,integer,date,date) from public,anon,authenticated;
grant execute on function public.club_calendar(text,date,date),public.configure_capacity(text,integer,date,date) to service_role;

-- The trigger also runs on direct RLS-authorized rescheduling. It sees all
-- holds, never returns other guests' data and serializes decisions per club.
create function private.enforce_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  target date := coalesce(new.visit_date,(new.details->>'date')::date);
  qty integer := (new.details->'quantities'->>'adult')::integer;
  limit_count integer;
  taken bigint;
  confirmation boolean := false;
begin
  if tg_op='UPDATE' then
    confirmation := old.paid_at is null and new.paid_at is not null;
    if not confirmation and target=coalesce(old.visit_date,(old.details->>'date')::date) then return new; end if;

  end if;
  if qty is null or qty<1 then raise exception 'INVALID_QUANTITY'; end if;
  perform pg_advisory_xact_lock(hashtextextended('club-capacity:'||new.club,0));
  if confirmation and old.expires>extract(epoch from clock_timestamp())*1000 then return new; end if;
  select coalesce(d.slots,c.daily_capacity) into limit_count
    from public.clubs c left join public.capacity_days d on d.club=c.id and d.day=target
    where c.id=new.club and c.active;
  if not found then limit_count:=0; end if;
  select paid+held into taken from private.usage_by_day(new.club,new.id) where day=target;
  if target<(now() at time zone 'America/Sao_Paulo')::date or coalesce(taken,0)+qty>limit_count then
    if confirmation or new.paid_at is not null and tg_op='INSERT' then
      new.needs_review:=true;
      return new;
    end if;
    if limit_count=0 then raise exception 'DAY_BLOCKED'; end if;
    raise exception 'DAY_FULL';
  end if;
  new.needs_review:=false;
  return new;
end $$;
revoke execute on function private.enforce_capacity() from public,anon,authenticated;
create trigger enforce_capacity before insert or update of visit_date,paid_at on public.bookings
for each row execute function private.enforce_capacity();
