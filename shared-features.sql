-- Run once in Supabase SQL Editor before deploying the three updated pages.
begin;

create table public.chapter_feature_rows (
  kind text not null,
  id text not null check (length(id) between 1 and 512),
  scope uuid not null,
  payload jsonb not null check (octet_length(payload::text) <= 500000),
  version integer not null default 1,
  primary key (kind, scope, id),
  check (
    (scope = '00000000-0000-0000-0000-000000000000'::uuid) =
    (kind in ('bucket', 'movie-watchlist', 'movie-watched', 'songs-playlist', 'song-memory'))
  ),
  check (case kind
    when 'bucket' then jsonb_typeof(payload) = 'object' and
      (payload = '{"deleted":true}'::jsonb or
       (jsonb_typeof(payload->'completed') = 'boolean' and length(payload->>'title') between 1 and 200
        and length(payload->>'category') between 1 and 150 and length(payload->>'identity') between 1 and 300))
    when 'movie-watchlist' then jsonb_typeof(payload) = 'boolean'
    when 'movie-watched' then jsonb_typeof(payload) = 'boolean'
    when 'movie-rating' then payload in ('0','1','2','3','4','5')
    when 'movie-review' then jsonb_typeof(payload) = 'string' and length(payload #>> '{}') <= 280
    when 'songs-playlist' then id = 'playlist' and jsonb_typeof(payload) = 'string'
      and (payload #>> '{}') ~ '^https://open\.spotify\.com/playlist/[a-zA-Z0-9]{22}$'
    when 'song-memory' then jsonb_typeof(payload) = 'object' and length(payload->>'title') > 0
      and length(payload->>'artist') > 0 and length(payload->>'message') > 0
    when 'music-battle' then id = 'legacy' and jsonb_typeof(payload) = 'object'
    when 'music-round' then jsonb_typeof(payload) = 'object' and jsonb_typeof(payload->'scores') = 'array'
      and payload->>'winner' in ('solo','tie','dom','emma') and jsonb_typeof(payload->'best') = 'array'
      and jsonb_typeof(payload->'date') = 'string'
    else false end is true)
);

create unique index chapter_bucket_title on public.chapter_feature_rows ((payload->>'identity'))
  where kind = 'bucket' and payload ? 'identity';
create unique index chapter_song_track on public.chapter_feature_rows ((payload->>'spotifyTrackId'))
  where kind = 'song-memory' and coalesce(payload->>'spotifyTrackId', '') <> '';

alter table public.chapter_feature_rows enable row level security;
revoke all on public.chapter_feature_rows from public, anon, authenticated;
grant select on public.chapter_feature_rows to authenticated;

create policy "Couple members read shared and own feature rows" on public.chapter_feature_rows
  for select to authenticated using (
    exists (select 1 from public.corner_profiles where user_id = (select auth.uid()))
    and (scope = '00000000-0000-0000-0000-000000000000'::uuid or scope = (select auth.uid()))
  );

create function public.chapter_save_feature(
  actor uuid, feature text, item_id text, value jsonb, expected integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  destination uuid;
  result public.chapter_feature_rows;
begin
  if auth.uid() is null or actor is distinct from auth.uid() or not exists (
    select 1 from public.corner_profiles where user_id = auth.uid()
  ) then
    raise exception 'Chapter One membership required' using errcode = '42501';
  end if;
  destination := case when feature in ('bucket', 'movie-watchlist', 'movie-watched', 'songs-playlist', 'song-memory')
    then '00000000-0000-0000-0000-000000000000'::uuid else auth.uid() end;
  if expected is null then
    insert into public.chapter_feature_rows (kind, id, scope, payload)
    values (feature, item_id, destination, value)
    on conflict do nothing returning * into result;
  else
    update public.chapter_feature_rows
    set payload = value, version = version + 1
    where kind = feature and id = item_id and scope = destination and version = expected
    returning * into result;
  end if;
  return to_jsonb(result);
exception when unique_violation then
  return null;
end;
$$;

revoke all on function public.chapter_save_feature(uuid, text, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.chapter_save_feature(uuid, text, text, jsonb, integer) to authenticated;

-- Read-only verification. Expect RLS=true, authenticated_read=true, anonymous_read=false,
-- direct_client_write=false and authenticated_rpc=true.
select c.relrowsecurity as rls,
  has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_read,
  has_table_privilege('anon', c.oid, 'SELECT') as anonymous_read,
  has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE') as direct_client_write,
  has_function_privilege('authenticated', 'public.chapter_save_feature(uuid,text,text,jsonb,integer)', 'EXECUTE') as authenticated_rpc
from pg_class c where c.oid = 'public.chapter_feature_rows'::regclass;

select policyname, roles, cmd, qual
from pg_policies where schemaname = 'public' and tablename = 'chapter_feature_rows';

select count(*) as couple_profiles from public.corner_profiles;

-- Verify the two memberships before committing the schema. Only probe writes roll back.
savepoint before_probes;

do $verify$
declare
  emma uuid;
  dom uuid;
  outsider uuid := gen_random_uuid();
  probe text := 'verification-' || gen_random_uuid();
  result jsonb;
begin
  select user_id into strict emma from public.corner_profiles where display_name = 'Emma';
  select user_id into strict dom from public.corner_profiles where display_name = 'Dom';
  if emma = dom then raise exception 'Expected two distinct couple members'; end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', emma::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', emma, 'role', 'authenticated')::text, true);
  result := public.chapter_save_feature(emma, 'movie-watchlist', probe, 'true', null);
  if (result->>'version') is distinct from '1' then raise exception 'Emma could not create a shared item'; end if;
  result := public.chapter_save_feature(emma, 'movie-review', probe, '"Emma test review"', null);
  if (result->>'scope') is distinct from emma::text then raise exception 'Emma review did not stay personal'; end if;

  perform set_config('request.jwt.claim.sub', dom::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', dom, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.chapter_feature_rows where id = probe and kind = 'movie-watchlist')
    or exists (select 1 from public.chapter_feature_rows where id = probe and kind = 'movie-review') then
    raise exception 'Partner read boundaries failed';
  end if;
  result := public.chapter_save_feature(dom, 'movie-watchlist', probe, 'false', 1);
  if (result->>'version') is distinct from '2' then raise exception 'Dom could not edit the shared item'; end if;
  result := public.chapter_save_feature(dom, 'movie-watchlist', probe, 'true', 1);
  if result->>'id' is not null then raise exception 'Stale version overwrote a shared item'; end if;
  result := public.chapter_save_feature(dom, 'movie-watchlist', probe, 'true', null);
  if result->>'id' is not null then raise exception 'Repeated import overwrote a shared item'; end if;
  begin
    perform public.chapter_save_feature(emma, 'movie-review', probe, '"wrong actor"', 1);
    raise exception 'Account impersonation was accepted';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', outsider::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.chapter_feature_rows where id = probe) then
    raise exception 'Nonmember read a private application row';
  end if;
  begin
    perform public.chapter_save_feature(outsider, 'movie-watchlist', probe, 'true', null);
    raise exception 'Nonmember write was accepted';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$verify$;

rollback to savepoint before_probes;

select 'PASS — shared access, personal isolation, stale writes, duplicate imports, actor checks, nonmember denial' as feature_sync_verification;

commit;
