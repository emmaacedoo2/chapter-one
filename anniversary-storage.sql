begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anniversary-365', 'anniversary-365', false, 6000000, array['image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.anniversary_photo_allowed(path text)
returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.corner_profiles where user_id = (select auth.uid())
  ) and case
    when path ~ '^day-[0-9]{3}\.webp$'
      then substring(path from 5 for 3)::integer between 1 and public.corner_day()
    else false
  end;
$$;

drop policy if exists "Members read unlocked anniversary photos" on storage.objects;
create policy "Members read unlocked anniversary photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'anniversary-365' and public.anniversary_photo_allowed(name));

-- The restrictive policy also gates reads granted by other permissive policies.
drop policy if exists "Require anniversary membership and date" on storage.objects;
create policy "Require anniversary membership and date" on storage.objects
  as restrictive for select to public
  using (bucket_id <> 'anniversary-365' or public.anniversary_photo_allowed(name));

-- This bucket is written only by the local administrative import.
drop policy if exists "Block client anniversary writes" on storage.objects;
create policy "Block client anniversary writes" on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'anniversary-365' or public.anniversary_photo_allowed(name))
  with check (bucket_id <> 'anniversary-365');

drop policy if exists "Block client anniversary deletes" on storage.objects;
create policy "Block client anniversary deletes" on storage.objects
  as restrictive for delete to anon, authenticated
  using (bucket_id <> 'anniversary-365');

commit;
