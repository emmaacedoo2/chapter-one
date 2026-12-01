# Chapter One preview, private content and shared storage

Serve the repository with VS Code Live Server from **our-travels.html**, or run `python -m http.server 8000` from the repository and open `http://localhost:8000/our-travels.html`. In a Codespace, open the forwarded port from the Ports panel. Use the same preview address on subsequent visits to keep access to that origin’s browser data.

## Local preview

Map edits and wishlist edits use the existing `chapter_one_travels_v1` browser storage key. Existing valid coordinates, edits, and deletions are retained. The list remains available if the atlas fails to load. The map uses Leaflet and [Natural Earth boundaries via World Atlas](https://github.com/topojson/world-atlas/blob/master/README.md). [Photon](https://github.com/komoot/photon) receives the location text entered in the search box. Keep personal details in the notes field.

## Set up the shared journal

Travels and Our Little Corner use the same optional Supabase Free project, two distinct accounts, and one private media bucket. Until configured, the site uses browser-local storage.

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

## Our Little Corner

Open `our-little-corner.html` on the same preview origin. Earlier crossword entries, Spanish XP, local check-ins, coupon redemptions, and memory reveals keep their original browser keys. Browser profiles identify who is writing in local mode. The shared profile is assigned from the signed-in account.

### Import privately on one device

1. Optimize the memory images before import. Name them `day-001.webp` through `day-365.webp` and select them together in **Import private content on this device**. JPG, PNG, and AVIF also work. You can import in batches and replace a slot later using the same day number.
2. For optional captions, select a `captions.json` file alongside the photos. Use a plain JSON object keyed by day number, with the exact message as the value. For example, `{"1":"<your exact caption>"}`. Omit empty slots.
3. For the eight exact letters, create `letters.json` with the same format, keyed by letter number from 1 to 8 in the order shown in the activity. Preserve paragraphs using JSON newline escapes. Include optional `letter-01.webp` and/or `letter-01.mp4`, through slot 08. The browser renders imported text as text.
4. Import the vertical video as `reward.mp4`. Use a 9:16 MP4 encoded with H.264 and AAC for broad iPhone compatibility. The video appears after the hunt. Missing media displays an empty state.

These files are stored in IndexedDB on that browser and origin. The local date and hunt rules govern the interface. Anyone with access to the browser can inspect its stored files or alter the device clock. Keep an offline copy of the originals and the JSON files outside the Git repository.

### Enable authenticated sharing and private media

1. Complete the Travels setup first, including the private `couple-media` bucket. Copy [corner-schema.sql](corner-schema.sql) into Supabase SQL Editor, replace the two UUID placeholders with the same Dom and Emma account IDs, then run it once. Leave the administrator credentials in the dashboard. Both pages read the public project URL and publishable key from the existing Travels configuration.
2. Sign in at the bottom of the Corner page in each browser. The shared workspace uses separate data from the preserved local workspace. Locally found spiders are copied when the same browser opens the Corner while signed in. Other local check-ins, coupons, and activity history stay in the original browser unless manually transferred.
3. Upload the optimized photos as a batch to **Storage → couple-media → memories** and letter attachments to **couple-media → letters**. Use `memories/day-001.webp` and `letters/letter-01.webp` or `letters/letter-01.mp4`, retaining the three-digit and two-digit numbering respectively. Use **couple-media → reward** for `anniversary.mp4`.
4. Add content metadata in **Table Editor → corner_content**. Columns are `kind` (`memory` or `letter`), `slot` (day or letter number), and `body` (JSON). For bulk import, use a spreadsheet exported as CSV with those three headers, one row per occupied slot, and import it into the table. Build it on your own device and keep it outside the repository. A memory body has `photo` and optional `text` keys. A letter body has `text` and optional `photo` and `video` keys. Use the full private object path such as `memories/day-001.webp` for each attachment. Do not paste signed URLs into the table.
5. Test each account on a different browser or device. Verify that an anonymous visitor and an authenticated nonmember cannot read any Corner data. With a member account, try reading future memory metadata and requesting a signed URL for its image, and request the reward before completing the hunt. Both must be denied. Then test the unlocked items, check-ins, read receipts, coupon redemption, and Chaos comparison after both submit. Browser checks and test fixtures do not exercise your deployed policies.

The database uses New York calendar dates for shared memory access. The reward requires eight distinct recorded finds on the server and is restricted to the two accounts. The hunt is a game on public pages, so a signed-in member can simulate discoveries. Media links expire after five minutes and can be opened by anyone who receives them during that window. The app never uploads camera photos, and the external Photo Booth has its own privacy rules.

### Batch import the eight private letters

1. After applying the Corner schema, open **SQL Editor** in your Supabase project. Copy the block below into the editor. Replace the entire JSON object between the two `$letters$` delimiters with your private `letters.json` object. Use keys 1 through 8 in the order shown in Open When. In JSON, use `\n\n` for paragraph breaks and `\"` for quotation marks inside a string.
2. Run the block once. It validates all eight slots before writing. Running it again replaces the text and retains any existing photo or video attachment paths. Open the envelopes while signed in to verify the text. Keep the source JSON outside the public repository and avoid sharing the private query.

```sql
do $import$
declare
  letters jsonb := $letters$
  {
    "1": "", "2": "", "3": "", "4": "",
    "5": "", "6": "", "7": "", "8": ""
  }
  $letters$::jsonb;
begin
  if jsonb_typeof(letters) <> 'object' then
    raise exception 'Expected a JSON object with keys 1 through 8.';
  end if;

  if (select count(*) from jsonb_each(letters)) <> 8 or exists (
    select 1 from jsonb_each(letters) as letter(slot, contents)
    where slot !~ '^[1-8]$' or jsonb_typeof(contents) <> 'string'
      or btrim(contents #>> '{}') = ''
  ) then
    raise exception 'Provide exact, nonempty text for all eight letter slots.';
  end if;

  insert into public.corner_content as existing (kind, slot, body)
  select 'letter', slot::integer, jsonb_build_object('text', contents)
  from jsonb_each(letters) as letter(slot, contents)
  on conflict (kind, slot) do update
    set body = existing.body || excluded.body;
end;
$import$;
```
