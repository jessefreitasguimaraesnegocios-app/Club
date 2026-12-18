create table public.clubs (
  id text primary key default gen_random_uuid()::text check (id ~ '^[a-z0-9-]{1,64}$'),
  name text not null check (length(trim(name)) between 1 and 140),
  description text not null default '',
  location text not null default '',
  contact text not null default '',
  hours text not null default '',
  "imageUrl" text not null default '',
  "videoUrl" text,
  amenities text[] not null default '{}',
  active boolean not null default true,
  prices jsonb not null check (
    jsonb_typeof(prices) = 'object' and
    prices ?& array['adult','childSmall','childLarge','car','moto'] and
    (prices->>'adult')::numeric > 0
  )
);
create table public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','club_admin')),
  club_id text references public.clubs(id),
  check ((role='admin') = (club_id is null))
);
create index staff_club_idx on public.staff(club_id);
create table public.receivers (
  club text primary key references public.clubs(id),
  handle text not null check (handle ~ '^[a-zA-Z0-9_-]{1,100}$')
);
create table public.bookings (
  id uuid primary key,
  club text not null references public.clubs(id),
  details jsonb not null,
  amount integer not null check (amount > 0),
  expires bigint not null,
  handle text not null,
  receipt_hash text,
  url text,
  txn text unique,
  paid_at bigint,
  created_at timestamptz not null default now(),
  check ((txn is null) = (paid_at is null))
);
create index bookings_club_paid_idx on public.bookings(club, paid_at desc);
alter table public.clubs enable row level security;
alter table public.staff enable row level security;
alter table public.receivers enable row level security;
alter table public.bookings enable row level security;
revoke all on public.clubs, public.staff, public.receivers, public.bookings from public, anon, authenticated;
grant select on public.clubs to anon, authenticated;
grant select on public.staff to authenticated;
grant select (id,club,details,amount,expires,paid_at,created_at) on public.bookings to authenticated;
grant all on public.clubs, public.staff, public.receivers, public.bookings to service_role;
create policy active_clubs on public.clubs for select to anon,authenticated using (active);
create policy own_membership on public.staff for select to authenticated using (user_id=(select auth.uid()));
create policy managed_bookings on public.bookings for select to authenticated using (
  exists(select 1 from public.staff s where s.user_id=(select auth.uid()) and (s.role='admin' or s.club_id=bookings.club))
);
-- All mutations pass through the backend. Never trust editable user metadata.
