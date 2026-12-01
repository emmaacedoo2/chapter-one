# Travels preview and shared storage

Serve the repository with VS Code Live Server from **our-travels.html**, or run `python -m http.server 8000` from the repository and open `http://localhost:8000/our-travels.html`. In a Codespace, open the forwarded port from the Ports panel. Use the same preview address on subsequent visits to keep access to that origin’s browser data.

## Local preview

Map edits and wishlist edits use the existing `chapter_one_travels_v1` browser storage key. Existing valid coordinates, edits, and deletions are retained. The list remains available if the atlas fails to load. The map uses Leaflet and [Natural Earth boundaries via World Atlas](https://github.com/topojson/world-atlas/blob/master/README.md). [Photon](https://github.com/komoot/photon) receives the location text entered in the search box. Keep personal details in the notes field.

## Set up the shared journal

Little Corner currently has local storage and a future Firebase proposal. Travels uses Supabase as an optional free backend with separate accounts, a database allowlist, and a private media bucket. Little Corner can reuse the same accounts and private bucket in its own phase.

1. Create a project on the [Supabase Free plan](https://supabase.com/pricing). In **Authentication → Sign In / Providers**, enable Email and disable **Allow new users to sign up**. In **Authentication → Users**, use **Add user → Create new user** to create Emma and Dom separately. Auto-confirm their emails when creating the accounts and give them distinct passwords privately. Copy each user’s UUID.
2. Open **SQL Editor → New query**. Replace the two placeholders in the following SQL with those UUIDs and run the full query once in the new project. The only authenticated accounts given access are the two members.

```sql
begin;

create table public.travel_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.travel_members enable row level security;
revoke all on public.travel_members from anon, authenticated;
grant select on public.travel_members to authenticated;
create policy "Read own membership" on public.travel_members
  for select to authenticated using (user_id = (select auth.uid()));

insert into public.travel_members (user_id)
values ('REPLACE_WITH_EMMA_UUID'), ('REPLACE_WITH_DOM_UUID');

create table public.travel_entries (
  collection text not null check (collection in ('places', 'destinations')),
  id text not null check (id ~ '^[a-zA-Z0-9_-]{1,120}$'),
  record jsonb,
  deleted boolean not null default false,
  primary key (collection, id),
  check (
    (deleted and record is null) or
    (not deleted and record is not null and jsonb_typeof(record) = 'object'
      and coalesce(record->>'id', '') = id and octet_length(record::text) <= 16000)
  )
);
alter table public.travel_entries enable row level security;
revoke all on public.travel_entries from anon, authenticated;
grant select, insert, update on public.travel_entries to authenticated;
create policy "Members manage journal records" on public.travel_entries
  for all to authenticated
  using (exists (select 1 from public.travel_members where user_id = (select auth.uid())))
  with check (exists (select 1 from public.travel_members where user_id = (select auth.uid())));

insert into storage.buckets (id, name, public)
values ('couple-media', 'couple-media', false);

create policy "Members read private travel photos" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'couple-media'
    and (storage.foldername(name))[1] = 'travels'
    and exists (select 1 from public.travel_members where user_id = (select auth.uid()))
  );

commit;
```

3. In the project’s **Connect** dialog or **Settings → API Keys**, copy the project URL and **publishable** key into `TravelBackend` in `our-travels-storage.js`. Keep passwords, secret keys, legacy `service_role` keys, and database credentials out of the repository. The publishable key is intended for browser use.
4. Reload Travels, sign in at the bottom of the page, and test the two accounts in different browsers or on different devices. Add, edit, and remove a test record. The other active tab checks for changes every 12 seconds and when it regains visibility. Different records save independently. If both people edit the same record simultaneously, the server keeps the last write.
5. For a private photo, upload an optimized WebP, JPG, PNG, or AVIF in the dashboard under **Storage → couple-media → travels**. Use letters, numbers, underscores, and hyphens in filenames, then enter a path such as `travels/madrid.webp` in the signed-in editor. The page requests a two-minute signed URL through the authenticated session. Test a signed-out browser and an authenticated test account outside the allowlist against both the database and the private bucket before relying on them. A signed URL can be opened by anyone who receives it until it expires.
6. If you want to copy existing browser edits, sign in from the browser and origin that holds them, then choose **Import changes from this browser**. This preserves the original local copy and skips cloud records with the same ID, including deletions. Importing does not propagate old local deletions of starter places. Review overlapping places added independently on different devices and reconcile them using the editor.

## Media budget

The free plan offers 1 GB of storage and a 50 MB maximum per upload. At 400 KB each, 365 optimized photos use about 146 MB. Eight text letters would add little storage. Keep a future anniversary video under the per-file limit, and account for video views in the bandwidth budget. Free projects may pause after inactivity. Store future letters, photos and videos in protected storage or protected database rows, outside public GitHub assets. Existing public assets stay where they are. [Free plan](https://supabase.com/pricing) · [Upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits)
