-- Run in the Supabase SQL Editor after corner-schema.sql is installed.
begin;

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  event_date date not null check (event_date between date '0001-01-01' and date '9999-12-31'),
  all_day boolean not null default true,
  starts_at time(0),
  ends_at time(0),
  location text not null default '' check (char_length(location) <= 300),
  notes text not null default '' check (char_length(notes) <= 4000),
  owner_label text not null default 'together' check (owner_label in ('emma','dom','together')),
  category text not null default 'date' check (category in ('anniversary','birthday','trip','holiday','date')),
  repeats_yearly boolean not null default false,
  version bigint not null default 1,
  check (not all_day or (starts_at is null and ends_at is null)),
  check (ends_at is null or (starts_at is not null and ends_at > starts_at))
);

-- Receipts retain only fingerprints so reimporting an old backup cannot restore deleted events.
create table public.calendar_import_receipts (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$')
);

alter table public.calendar_events enable row level security;
alter table public.calendar_import_receipts enable row level security;

revoke all on public.calendar_events, public.calendar_import_receipts from public, anon, authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert (id, title, event_date, all_day, starts_at, ends_at, location, notes, owner_label, category, repeats_yearly),
      update (title, event_date, all_day, starts_at, ends_at, location, notes, owner_label, category, repeats_yearly)
  on public.calendar_events to authenticated;
grant select, insert on public.calendar_import_receipts to authenticated;

create policy "Calendar members manage events" on public.calendar_events
  for all to authenticated
  using (exists (select 1 from public.corner_profiles where user_id = (select auth.uid())))
  with check (exists (select 1 from public.corner_profiles where user_id = (select auth.uid())));

create policy "Calendar members read import receipts" on public.calendar_import_receipts
  for select to authenticated
  using (exists (select 1 from public.corner_profiles where user_id = (select auth.uid())));
create policy "Calendar members record imports" on public.calendar_import_receipts
  for insert to authenticated
  with check (exists (select 1 from public.corner_profiles where user_id = (select auth.uid())));

create function public.calendar_event_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
revoke all on function public.calendar_event_version() from public, anon, authenticated;

create trigger calendar_event_version before update on public.calendar_events
for each row execute function public.calendar_event_version();

create policy "Calendar members subscribe" on realtime.messages
  for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'chapter-one-calendar'
    and exists (select 1 from public.corner_profiles where user_id = (select auth.uid())));

create policy "Calendar broadcasts require membership" on realtime.messages
  as restrictive for select to authenticated
  using ((select realtime.topic()) is distinct from 'chapter-one-calendar'
    or exists (select 1 from public.corner_profiles where user_id = (select auth.uid())));

create policy "Calendar broadcasts exclude anonymous users" on realtime.messages
  as restrictive for select to anon
  using ((select realtime.topic()) is distinct from 'chapter-one-calendar');

-- A changed row broadcasts a refresh signal only. Event data is always read via calendar_events RLS.
create function public.calendar_notify_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'refresh', 'chapter-one-calendar', true);
  return null;
end;
$$;
revoke all on function public.calendar_notify_change() from public, anon, authenticated;

create trigger calendar_notify_change after insert or update or delete on public.calendar_events
for each row execute function public.calendar_notify_change();

create function public.calendar_import_events(events jsonb) returns integer
language plpgsql set search_path = '' as $$
declare
  added integer;
begin
  if not exists (select 1 from public.corner_profiles where user_id = (select auth.uid())) then
    raise insufficient_privilege using message = 'Calendar membership required';
  end if;
  if jsonb_typeof(events) is distinct from 'array' or jsonb_array_length(events) > 500 then
    raise invalid_parameter_value using message = 'Provide up to 500 events per import';
  end if;

  with candidates as (
    select distinct *, encode(sha256(convert_to(to_jsonb(event)::text, 'UTF8')), 'hex') as fingerprint
    from jsonb_to_recordset(events) as event(
      title text, event_date date, all_day boolean, starts_at time(0), ends_at time(0),
      location text, notes text, owner_label text, category text, repeats_yearly boolean
    )
  ), receipts as (
    insert into public.calendar_import_receipts (fingerprint)
    select fingerprint from candidates order by fingerprint
    on conflict do nothing returning fingerprint
  )
  insert into public.calendar_events
    (title, event_date, all_day, starts_at, ends_at, location, notes, owner_label, category, repeats_yearly)
  select title, event_date, all_day, starts_at, ends_at, location, notes, owner_label, category, repeats_yearly
  from candidates join receipts using (fingerprint);

  get diagnostics added = row_count;
  return added;
end;
$$;
revoke all on function public.calendar_import_events(jsonb) from public, anon, authenticated;
grant execute on function public.calendar_import_events(jsonb) to authenticated;

commit;
