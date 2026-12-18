alter table public.bookings
  add column visit_date date,
  add column internal_note text not null default '' check (char_length(internal_note)<=1000),
  add column revision integer not null default 0,
  add column changes jsonb not null default '[]'::jsonb;

grant select (visit_date,internal_note,revision,changes) on public.bookings to authenticated;
grant update (visit_date,internal_note) on public.bookings to authenticated;

create policy manage_paid_bookings on public.bookings for update to authenticated
using (paid_at is not null and exists (
  select 1 from public.staff s where s.user_id=(select auth.uid())
  and (s.role='admin' or s.club_id=bookings.club)
))
with check (paid_at is not null and exists (
  select 1 from public.staff s where s.user_id=(select auth.uid())
  and (s.role='admin' or s.club_id=bookings.club)
));

create function public.track_booking_edit() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  previous_date date := coalesce(old.visit_date,(old.details->>'date')::date);
  new_date date := coalesce(new.visit_date,(old.details->>'date')::date);
begin
  if new_date is distinct from previous_date and new_date < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A nova visita deve ser hoje ou depois.';
  end if;
  new.revision := old.revision+1;
  new.changes := old.changes || jsonb_build_array(jsonb_build_object(
    'at',now(),'by',auth.uid(),'from',previous_date,'to',new_date,
    'noteChanged',old.internal_note is distinct from new.internal_note
  ));
  return new;
end $$;
revoke execute on function public.track_booking_edit() from public, anon, authenticated;
create trigger booking_edit_history before update of visit_date,internal_note on public.bookings
for each row execute function public.track_booking_edit();
