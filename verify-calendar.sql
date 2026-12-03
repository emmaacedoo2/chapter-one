-- After calendar-schema.sql, run this whole script in Supabase SQL Editor.
-- All test mutations and their broadcasts are rolled back.
begin;

do $calendar_test$
declare
  emma uuid;
  dom uuid;
  test_event uuid;
  changed integer;
  import_title text := 'Calendar verification ' || gen_random_uuid()::text;
  input jsonb := jsonb_build_array(jsonb_build_object(
    'title', import_title, 'event_date', '2099-01-06', 'all_day', true, 'location', '',
    'notes', '', 'owner_label', 'together', 'category', 'date', 'repeats_yearly', false
  ));
begin
  select user_id into strict emma from public.corner_profiles where display_name = 'Emma';
  select user_id into strict dom from public.corner_profiles where display_name = 'Dom';

  perform set_config('request.jwt.claim.sub', emma::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', emma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.calendar_events (title, event_date, all_day, starts_at, ends_at, owner_label)
  values ('Calendar verification', '2099-01-06', false, '10:00', '11:00', 'emma')
  returning id into test_event;

  if public.calendar_import_events(input) <> 1 then raise exception 'Import failed'; end if;
  if public.calendar_import_events(input) <> 0 then raise exception 'Import did not deduplicate'; end if;

  perform set_config('request.jwt.claim.sub', dom::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', dom, 'role', 'authenticated')::text, true);
  update public.calendar_events set title = 'Calendar verification edited by Dom'
    where id = test_event and version = 1;
  get diagnostics changed = row_count;
  if changed <> 1 or not exists (select 1 from public.calendar_events where id = test_event and version = 2) then
    raise exception 'Dom could not read and edit Emma’s event';
  end if;
  update public.calendar_events set title = 'Stale edit' where id = test_event and version = 1;
  if found then raise exception 'Stale edit was accepted'; end if;

  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', current_setting('request.jwt.claim.sub'), 'role', 'authenticated')::text, true);
  if exists (select 1 from public.calendar_events where id = test_event) then
    raise exception 'Nonmember could read an event';
  end if;
  update public.calendar_events set title = 'Unauthorized update' where id = test_event;
  if found then raise exception 'Nonmember could update'; end if;
  delete from public.calendar_events where id = test_event;
  if found then raise exception 'Nonmember could delete'; end if;
  begin
    insert into public.calendar_events (title, event_date) values ('Unauthorized insert', '2099-01-06');
    raise exception 'Nonmember could insert';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.calendar_import_events(input);
    raise exception 'Nonmember could import';
  exception when insufficient_privilege then null;
  end;

  reset role;
  set local role anon;
  if has_table_privilege('public.calendar_events', 'SELECT, DELETE') or
     has_any_column_privilege('public.calendar_events', 'SELECT, INSERT, UPDATE') or
     has_function_privilege('public.calendar_import_events(jsonb)', 'EXECUTE') then
    raise exception 'Anonymous calendar grants were found';
  end if;
  reset role;

  perform set_config('request.jwt.claim.sub', dom::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', dom, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.calendar_events where id = test_event and version = 2;
  if not found then raise exception 'Dom could not delete Emma’s event'; end if;

  delete from public.calendar_events where title = import_title and event_date = '2099-01-06';
  if public.calendar_import_events(input) <> 0 then raise exception 'Import resurrected a deleted plan'; end if;
  reset role;
end;
$calendar_test$;

select 'PASS — member CRUD, stale edits, anonymous grants, simulated nonmember and import deduplication' as result;
rollback;
