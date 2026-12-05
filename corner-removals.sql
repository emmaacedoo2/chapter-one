-- Run this script once in the existing project's Supabase SQL Editor.
-- It installs functions and grants only. Existing Corner records are untouched.
begin;

create or replace function public.corner_remove_item(
  actor uuid, action text, item_id text, item_owner uuid
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or actor is distinct from auth.uid()
    or not exists (select 1 from public.corner_profiles where user_id = auth.uid())
    or item_id is null
    or item_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  if action = 'delete-coupon' then
    if item_owner is distinct from actor then return false; end if;
    perform pg_advisory_xact_lock(hashtextextended(item_id, 0));
    delete from public.corner_items
      where kind = 'coupon' and id = item_id and owner = actor
      and not exists (select 1 from public.corner_items
        where kind = 'redemption' and payload->>'coupon' = item_id);
    return found;
  end if;

  if action = 'delete-gesture' and item_owner = actor then
    -- Keep the underlying note intact, including legacy notes stored without a gesture flag.
    update public.corner_items set payload = payload || '{"gestureRemoved":true}'::jsonb, updated_at = now()
      where kind = 'note' and id = item_id and owner = actor
      and payload->>'text' in ('Send a hug ♡','Send a kiss ♡','I miss you ♡','I need a hug ♡')
      and (not (payload ? 'gesture') or payload->'gesture' = 'true'::jsonb);
    return found;
  end if;

  if action = 'dismiss-gesture' and item_owner <> actor and exists (
    select 1 from public.corner_items where kind = 'note' and id = item_id and owner = item_owner
      and not (payload @> '{"gestureRemoved":true}'::jsonb)
      and payload->>'text' in ('Send a hug ♡','Send a kiss ♡','I miss you ♡','I need a hug ♡')
      and (not (payload ? 'gesture') or payload->'gesture' = 'true'::jsonb)
  ) then
    -- Existing read receipts are already private to their owner.
    insert into public.corner_items (kind, id, owner, payload)
      values ('read', 'gesture-dismissed-' || item_owner::text || '-' || item_id, actor, '{}'::jsonb)
      on conflict do nothing;
    return true;
  end if;
  return false;
end;
$$;

revoke all on function public.corner_remove_item(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.corner_remove_item(uuid, text, text, uuid) to authenticated;

-- Take the same lock before reading the coupon so deletion and redemption cannot race.
create or replace function public.corner_redeem_coupon(coupon_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := auth.uid();
  repeatable boolean := false;
begin
  if not exists (select 1 from public.corner_profiles where user_id = member_id) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(coupon_id, 0));
  if coupon_id !~ '^([0-9]|10|11)$' then
    select (payload->>'reusable')::boolean into repeatable from public.corner_items
      where kind = 'coupon' and id = coupon_id and owner <> member_id;
    if not found then return false; end if;
  end if;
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

commit;

select
  has_function_privilege('authenticated', 'public.corner_remove_item(uuid,text,text,uuid)', 'EXECUTE') as members_can_call,
  not has_function_privilege('anon', 'public.corner_remove_item(uuid,text,text,uuid)', 'EXECUTE') as anonymous_denied,
  not has_table_privilege('authenticated', 'public.corner_items', 'DELETE') as no_direct_delete_grant;
