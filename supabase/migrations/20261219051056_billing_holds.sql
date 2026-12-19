-- A local subscription stop ends future billing only. Existing debts remain open.
create index monthly_invoices_unpaid on public.monthly_invoices(club,due) where paid_at is null;

create function public.billing_holds(p_club text) returns text[]
language sql stable security invoker set search_path='' as $$
  select array(
    select distinct club from public.monthly_invoices
    where (p_club is null or club=p_club) and paid_at is null
      and due < (statement_timestamp() at time zone 'America/Sao_Paulo')::date
    order by club
  )
$$;
revoke all on function public.billing_holds(text) from public,anon,authenticated;
grant execute on function public.billing_holds(text) to service_role;

-- Keep the club's manual active flag, existing tickets and payment callbacks independent.
create function private.check_booking_billing() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.club=any(public.billing_holds(new.club)) then
    raise exception 'RESERVATIONS_PAUSED';
  end if;
  return new;
end $$;
revoke all on function private.check_booking_billing() from public,anon,authenticated;
create trigger check_booking_billing before insert on public.bookings
for each row when (new.paid_at is null) execute function private.check_booking_billing();
