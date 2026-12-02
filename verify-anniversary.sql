-- Run this entire file in the Supabase SQL Editor with no text selected.
-- Results are collected in a temporary table and the transaction is rolled back.

begin;

create temp table anniversary_check (
  identity text,
  allowed integer,
  mismatches integer,
  result text
);

do $anniversary_verification$
declare
  actor record;
  allowed_count integer;
  mismatch_count integer;
  outcome text;
  ny_today date := (now() at time zone 'America/New_York')::date;
begin
  for actor in
    select display_name::text as label, user_id as uid,
           'authenticated'::text as db_role, true as is_member
    from public.corner_profiles
    union all
    select 'Authenticated nonmember', gen_random_uuid(), 'authenticated', false
    union all
    select 'Anonymous', null::uuid, 'anon', false
  loop
    perform set_config('request.jwt.claim.sub', coalesce(actor.uid::text, ''), true);
    perform set_config('request.jwt.claims',
      json_build_object('sub', actor.uid, 'role', actor.db_role)::text, true);
    execute format('set local role %I', actor.db_role);

    outcome := 'Evaluated';
    begin
      select count(*) filter (where visible),
             count(*) filter (where visible is distinct from expected)
        into allowed_count, mismatch_count
      from (
        select exists (
                 select 1 from storage.objects
                 where bucket_id = 'anniversary-365'
                   and name = 'day-' || lpad(day::text, 3, '0') || '.webp'
               ) as visible,
               actor.is_member and date '2026-12-08' + (day - 1) <= ny_today as expected
        from generate_series(1, 365) as days(day)
      ) as checks;
    exception when insufficient_privilege then
      if actor.db_role <> 'anon' then
        raise;
      end if;
      allowed_count := 0;
      mismatch_count := 0;
      outcome := 'Denied by database permissions';
    end;

    reset role;
    insert into anniversary_check
    values (actor.label, allowed_count, mismatch_count, outcome);
  end loop;
end;
$anniversary_verification$;

select c.identity, c.allowed, c.mismatches, c.result,
       (select count(distinct o.name)
        from storage.objects as o
        join generate_series(1, 365) as days(day)
          on o.name = 'day-' || lpad(days.day::text, 3, '0') || '.webp'
        where o.bucket_id = 'anniversary-365') as uploaded_slots,
       b.public as bucket_public,
       'storage.objects'::regclass::oid in (
         select oid from pg_class where relrowsecurity
       ) as storage_rls,
       exists (
         select 1 from pg_policies
         where schemaname = 'storage' and tablename = 'objects'
           and policyname = 'Require anniversary membership and date'
           and permissive = 'RESTRICTIVE' and cmd = 'SELECT'
           and roles = array['public']::name[]
           and qual like '%anniversary_photo_allowed(name)%'
       ) as restrictive_read_gate
from anniversary_check as c
cross join storage.buckets as b
where b.id = 'anniversary-365'
order by c.identity;

rollback;
