-- Apply after corner-removals.sql. This installs a function only; it changes no coupon data.
begin;

create or replace function public.corner_manage_coupon(
  actor uuid, action text, coupon_id text, redemption_id text default null,
  redeemed_at timestamptz default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  custom boolean;
begin
  if auth.uid() is null or actor is distinct from auth.uid()
    or not exists (select 1 from public.corner_profiles where user_id = auth.uid())
    or coupon_id is null then
    return false;
  end if;

  custom := coupon_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  if not custom and coupon_id !~ '^([0-9]|10|11)$' then return false; end if;

  -- Serialize with redemption and the previous removal function.
  perform pg_advisory_xact_lock(hashtextextended(coupon_id, 0));
  if action = 'delete-coupon' then
    if not custom then return false; end if;
    -- Retain redemption history for removed gift cards.
    delete from public.corner_items
      where kind = 'coupon' and id = coupon_id and owner = actor;
    return found;
  end if;

  if action = 'undo-redemption' then
    if custom and not exists (
      select 1 from public.corner_items where kind = 'coupon' and id = coupon_id
    ) then return false; end if;
    -- The timestamp protects against stale cards after an undo and a new redemption.
    delete from public.corner_items
      where kind = 'redemption' and owner = actor and id = redemption_id
        and payload->>'coupon' = coupon_id and updated_at = redeemed_at;
    return found;
  end if;
  return false;
end;
$$;

revoke all on function public.corner_manage_coupon(uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.corner_manage_coupon(uuid, text, text, text, timestamptz) to authenticated;

commit;

select
  has_function_privilege('authenticated', 'public.corner_manage_coupon(uuid,text,text,text,timestamptz)', 'EXECUTE') as authenticated_can_call,
  not has_function_privilege('anon', 'public.corner_manage_coupon(uuid,text,text,text,timestamptz)', 'EXECUTE') as anonymous_denied,
  not has_table_privilege('authenticated', 'public.corner_items', 'DELETE') as no_direct_delete_grant;
