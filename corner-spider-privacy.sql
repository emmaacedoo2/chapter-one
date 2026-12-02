-- Apply to an existing Corner database. Existing rows and the private bucket are preserved.
begin;

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'couple-media' and public is false) then
    raise exception 'The couple-media bucket must be private before enabling the spider reward';
  end if;
end;
$$;

drop policy if exists "Members read Corner items" on public.corner_items;
create policy "Members read Corner items" on public.corner_items for select to authenticated using (
  exists (select 1 from public.corner_profiles where user_id = (select auth.uid()))
  and (kind not in ('chaos','read','memory','letter','spider') or owner = (select auth.uid()))
);

create or replace function public.corner_media_allowed(path text) returns boolean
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
-- Restrictive policies also constrain any other permissive grants on reward objects.
drop policy if exists "Require personal hunt completion for Corner reward" on storage.objects;
create policy "Require personal hunt completion for Corner reward" on storage.objects
  as restrictive for select to public
  using (bucket_id <> 'couple-media' or name <> 'reward/anniversary.mp4'
    or public.corner_media_allowed(name));

commit;
