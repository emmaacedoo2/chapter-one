-- Apply after the Travels setup. Replace the two UUIDs before executing.
begin;

create table public.corner_profiles (
  user_id uuid primary key references public.travel_members(user_id) on delete cascade,
  display_name text unique not null check (display_name in ('Dom', 'Emma'))
);
insert into public.corner_profiles values
  ('REPLACE_WITH_DOM_UUID', 'Dom'), ('REPLACE_WITH_EMMA_UUID', 'Emma');
alter table public.corner_profiles enable row level security;
revoke all on public.corner_profiles from anon, authenticated;
grant select on public.corner_profiles to authenticated;
create policy "Read own Corner profile" on public.corner_profiles for select to authenticated
  using (user_id = (select auth.uid()));

create function public.corner_day() returns integer language sql stable set search_path = '' as $$
  select greatest(0, least(365,
    (current_timestamp at time zone 'America/New_York')::date - date '2026-12-08' + 1));
$$;

create table public.corner_items (
  kind text not null check (kind in ('mood','note','checkin','read','memory','letter','spider','coupon','redemption','chaos')),
  id text not null check (id ~ '^[a-zA-Z0-9_-]{1,100}$'),
  owner uuid not null references public.corner_profiles(user_id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 8000),
  updated_at timestamptz not null default now(),
  primary key (kind, owner, id)
);
create unique index corner_single_redemption on public.corner_items (id)
  where kind = 'redemption' and payload->>'reusable' = 'false';
alter table public.corner_items enable row level security;
revoke all on public.corner_items from anon, authenticated;
grant select, insert, update on public.corner_items to authenticated;

create policy "Members read Corner items" on public.corner_items for select to authenticated using (
  exists (select 1 from public.corner_profiles where user_id = (select auth.uid()))
  and (kind not in ('chaos','read','memory','letter','spider') or owner = (select auth.uid()))
);

create function public.corner_item_valid(item_kind text, item_id text, data jsonb) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(case item_kind
    when 'mood' then item_id = 'mood' and data->>'author' = (
      select display_name from public.corner_profiles where user_id = (select auth.uid())
    ) and data->>'mood' in ('Happy','Loved','Missing you','Tired','Sad','Stressed','Excited')
      and length(data->>'note') <= 200
    when 'note' then length(data->>'text') between 1 and 1000 and data->>'author' = (
      select display_name from public.corner_profiles where user_id = (select auth.uid()))
    when 'checkin' then item_id = 'checkin' and length(data->>'text') between 1 and 300 and data->>'author' = (
      select display_name from public.corner_profiles where user_id = (select auth.uid()))
    when 'read' then data = '{}'::jsonb
    when 'memory' then case when item_id ~ '^[0-9]{1,3}$' then item_id::int between 1 and public.corner_day() else false end
    when 'letter' then item_id ~ '^[1-8]$'
    when 'spider' then item_id in ('story','songs','dates','movies','calendar','travels','arcade','corner')
    when 'coupon' then item_id ~ '^[0-9a-f-]{36}$' and length(data->>'title') between 1 and 100
      and length(data->>'description') between 1 and 300 and jsonb_typeof(data->'reusable') = 'boolean'
    when 'chaos' then case when jsonb_typeof(data->'answers') = 'array' then item_id = 'round'
      and jsonb_array_length(data->'answers') = 44 and not exists (
        select 1 from jsonb_array_elements(data->'answers') a where a not in ('-1'::jsonb,'0'::jsonb,'1'::jsonb)
      ) else false end
    else false end, false);
$$;
create policy "Write own Corner items" on public.corner_items for insert to authenticated with check (
  owner = (select auth.uid()) and public.corner_item_valid(kind, id, payload)
);
create policy "Update own Corner items" on public.corner_items for update to authenticated using (
  owner = (select auth.uid()) and kind <> 'redemption'
) with check (owner = (select auth.uid()) and public.corner_item_valid(kind, id, payload));

create function public.corner_redeem_coupon(coupon_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  repeatable boolean := false;
begin
  if not exists (select 1 from public.corner_profiles where user_id = member_id) then return false; end if;
  if coupon_id !~ '^([0-9]|10|11)$' then
    select (payload->>'reusable')::boolean into repeatable from public.corner_items
      where kind = 'coupon' and id = coupon_id and owner <> member_id;
    if not found then return false; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(coupon_id, 0));
  if repeatable and exists (select 1 from public.corner_items
    where kind = 'redemption' and owner = member_id and payload->>'coupon' = coupon_id
      and updated_at > now() - interval '3 seconds') then return false; end if;
  insert into public.corner_items(kind, id, owner, payload)
    values ('redemption', case when repeatable then gen_random_uuid()::text else coupon_id end,
      member_id, jsonb_build_object('coupon', coupon_id, 'reusable', repeatable))
    on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.corner_redeem_coupon(text) from public;
grant execute on function public.corner_redeem_coupon(text) to authenticated;

create function public.corner_compare_chaos() returns jsonb
language sql stable security definer set search_path = '' as $$
  with rounds as (
    select payload->'answers' as answers from public.corner_items
      where kind = 'chaos' and exists (select 1 from public.corner_profiles where user_id = auth.uid())
  ), paired as (
    select a.value as a, b.value as b
    from jsonb_array_elements((select answers from rounds limit 1)) with ordinality a(value, n)
    join jsonb_array_elements((select answers from rounds offset 1 limit 1)) with ordinality b(value, n) using (n)
    where a.value <> '-1'::jsonb and b.value <> '-1'::jsonb
  )
  select case when (select count(*) from rounds) = 2 then
    jsonb_build_object('matches', count(*) filter (where a = b), 'compared', count(*)) end from paired;
$$;
revoke all on function public.corner_compare_chaos() from public;
grant execute on function public.corner_compare_chaos() to authenticated;

create table public.corner_content (
  kind text not null,
  slot integer not null,
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 100000),
  primary key (kind, slot),
  check ((kind = 'memory' and slot between 1 and 365) or (kind = 'letter' and slot between 1 and 8))
);
alter table public.corner_content enable row level security;
revoke all on public.corner_content from anon, authenticated;
grant select on public.corner_content to authenticated;
create policy "Members read available private content" on public.corner_content for select to authenticated using (
  exists (select 1 from public.corner_profiles where user_id = (select auth.uid()))
  and (kind = 'letter' or slot <= public.corner_day())
);

create function public.corner_media_allowed(path text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.corner_profiles where user_id = (select auth.uid()))
    and case
      when path = 'reward/anniversary.mp4' then
        (select count(distinct id) from public.corner_items where kind = 'spider'
          and owner = (select auth.uid())
          and id in ('story','songs','dates','movies','calendar','travels','arcade','corner')) = 8
      when path ~ '^memories/day-[0-9]{3}\.(webp|jpg|jpeg|png|avif)$' then
        substring(path from '[0-9]{3}')::int between 1 and public.corner_day()
      when path ~ '^letters/letter-0[1-8]\.(webp|jpg|jpeg|png|avif|mp4)$' then true
      else false
    end;
$$;
create policy "Members read authorized Corner media" on storage.objects for select to authenticated
  using (bucket_id = 'couple-media' and public.corner_media_allowed(name));

create policy "Require personal hunt completion for Corner reward" on storage.objects
  as restrictive for select to public
  using (bucket_id <> 'couple-media' or name <> 'reward/anniversary.mp4'
    or public.corner_media_allowed(name));

commit;
