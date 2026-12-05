-- Run after shared-features.sql. No existing rows are migrated or deleted.
begin;

-- Find the original two checks by their definitions, since PostgreSQL named them automatically.
do $checks$
declare
  scope_check text;
  payload_check text;
begin
  select conname into strict scope_check from pg_constraint
    where conrelid = 'public.chapter_feature_rows'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%00000000-0000-0000-0000-000000000000%';
  select conname into strict payload_check from pg_constraint
    where conrelid = 'public.chapter_feature_rows'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%music-round%';
  execute format('alter table public.chapter_feature_rows drop constraint %I, drop constraint %I',
      scope_check, payload_check);
end;
$checks$;

alter table public.chapter_feature_rows
  add constraint chapter_feature_scope check (
    (scope = '00000000-0000-0000-0000-000000000000'::uuid) =
      (kind in ('bucket', 'movie-watchlist', 'movie-watched', 'songs-playlist', 'song-memory',
        'date-favorite', 'date-completed'))
  ),
  add constraint chapter_feature_payload check (case kind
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
    when 'date-favorite' then id ~ '^[0-9]{1,20}$' and jsonb_typeof(payload) = 'boolean'
    when 'date-completed' then id ~ '^[0-9]{1,20}$' and jsonb_typeof(payload) = 'boolean'
    when 'arcade-progress' then case
      when id in ('chapterOneArcadeSnakeBest', 'chapterOneArcadeBrickBreakerBest',
        'chapterOneArcadeFireWaterBest', 'chapterOne.arcade.jumpHeart.best',
        'chapterOne.arcade.basketball.best', 'chapterOne.arcade.runner.best')
      then case when jsonb_typeof(payload) = 'number' then (payload #>> '{}')::numeric >= 0 else false end
      when id in ('chapterOne.loveSurfers.v1', 'chapterOne.loveCity.v1') then jsonb_typeof(payload) = 'object'
      else false end
    when 'spanish-progress' then id = 'chapterOne_spanishWithEmma_v1' and jsonb_typeof(payload) = 'object'
      and jsonb_typeof(payload->'xp') = 'number' and jsonb_typeof(payload->'lessons') = 'object'
    when 'crossword-progress' then id = 'chapter-one.crossword.personal.v2' and jsonb_typeof(payload) = 'object'
    else false end is true);

create or replace function public.chapter_save_feature(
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
  destination := case when feature in ('bucket', 'movie-watchlist', 'movie-watched', 'songs-playlist', 'song-memory', 'date-favorite', 'date-completed')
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

-- Prove sharing and account isolation against the installed policies, with only temporary probes.
savepoint before_progress_probes;

do $verify$
declare
  emma uuid;
  dom uuid;
  probe text := '99' || lpad((floor(random() * 1000000000000000))::bigint::text, 15, '0');
  crossword_id text := 'chapter-one.crossword.personal.v2';
  result jsonb;
begin
  select user_id into strict emma from public.corner_profiles where display_name = 'Emma';
  select user_id into strict dom from public.corner_profiles where display_name = 'Dom';
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', emma::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', emma, 'role', 'authenticated')::text, true);
  result := public.chapter_save_feature(emma, 'date-favorite', probe, 'true', null);
  if result->>'version' is distinct from '1' then raise exception 'Shared Date Ideas write failed'; end if;
  if not exists (select 1 from public.chapter_feature_rows where kind = 'crossword-progress' and id = crossword_id) then
    result := public.chapter_save_feature(emma, 'crossword-progress', crossword_id, '{}', null);
    if result->>'scope' is distinct from emma::text then raise exception 'Personal progress write failed'; end if;
  end if;
  perform set_config('request.jwt.claim.sub', dom::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', dom, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.chapter_feature_rows where kind = 'date-favorite' and id = probe)
    or exists (select 1 from public.chapter_feature_rows where kind = 'crossword-progress' and scope = emma) then
    raise exception 'Shared/personal boundary failed';
  end if;
  result := public.chapter_save_feature(dom, 'date-favorite', probe, 'false', 1);
  if result->>'version' is distinct from '2' then raise exception 'Partner could not clear the shared favorite'; end if;
  result := public.chapter_save_feature(dom, 'date-favorite', probe, 'true', 1);
  if result->>'id' is not null then raise exception 'Stale shared change was accepted'; end if;
  begin
    perform public.chapter_save_feature(emma, 'crossword-progress', crossword_id, '{}', null);
    raise exception 'Wrong actor was accepted';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$verify$;
rollback to savepoint before_progress_probes;

select 'PASS — shared Date Ideas, owner-only progress, version checks, actor checks' as progress_sync_verification;
commit;
