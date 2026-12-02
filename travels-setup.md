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

### Bulk import 365 anniversary photos on Windows

#### Where to resume

Python and Pillow are installed on Windows. The local `prepare` command found exactly 365 JPEG/PNG files and 103 MOV files. It processed at least 100 photos, then stopped with this error:

```text
Could not prepare IMG_0200.JPEG: Expected a single JPEG or PNG image in IMG_0200.JPEG.
```

PowerShell was closed after the error. The gallery changes, importer, and SQL are saved in the Codespace with pending changes. All 59 site tests passed, and the importer passed checks with synthetic images and simulated Storage. The live Supabase project has yet to be tested. At this checkpoint, the SQL has not been run, no photos have been uploaded, and nothing has been committed or pushed.

1. Reopen PowerShell from the `Chapter-One-365` folder. Check the actual format and frame count of `IMG_0200.JPEG` to find out why Pillow rejected it. Once the issue is resolved, run the prepare command below and check for `Prepared 365 photos`.
2. In PowerShell opened from `Chapter-One-365`, verify the count and date range, then open the CSV to review each assignment.

   ```powershell
   $days = Import-Csv ".\365-import-ready\days.csv"
   $days.Count
   $days | Select-Object -First 1 -Property date, source, object
   $days | Select-Object -Last 1 -Property date, source, object
   Invoke-Item ".\365-import-ready\days.csv"
   ```

   Expect 365 rows, starting with `2026-12-08` and ending with `2027-12-07`. Keep the originals and the prepared folder outside Git.
3. When ready to proceed beyond local preparation, follow steps 3 and 4 below to apply the SQL, verify the private bucket, upload and verify all 365 files, and remove the temporary key.
4. When ready to publish the website changes, review the pending files before committing and pushing. Then follow step 5 below to verify member access, future locks, and revisiting a revealed photo on the deployed site.

#### Full Windows instructions

1. Keep `Chapter-One-365` and its `Fotos en iCloud` subfolder outside every Git checkout. Download [anniversary-import.py](anniversary-import.py) to your Windows Downloads folder. In PowerShell, check for Python 3.10+ with `py --version`. If needed, get [Python for Windows](https://www.python.org/downloads/windows/) and install the free Pillow package with `py -m pip install --user Pillow` if `py -m pip show Pillow` finds nothing.
2. Adjust the folder path below and run both lines in PowerShell.

   ```powershell
   $photos = "$env:USERPROFILE\Downloads\Chapter-One-365"
   py "$env:USERPROFILE\Downloads\anniversary-import.py" prepare "$photos"
   ```

   Open `365-import-ready\days.csv` to review the assignment. The script sorts by relative filename in natural numeric order, so `IMG_2` comes before `IMG_10`. Day 1 is December 8, 2026, and day 365 is December 7, 2027. It skips MOV files, checks that all 365 JPEG/PNG files decode, and creates WebPs up to 2,400 pixels on the long edge. It applies orientation, preserves transparency, and leaves GPS, EXIF, XMP, and original filenames out of the uploaded copies. If the order needs changing, rename copies in a separate local source folder and prepare again before uploading.
3. In the existing Supabase project, run [anniversary-storage.sql](anniversary-storage.sql) in **SQL Editor** after the Corner schema is installed. Under **Storage**, verify `anniversary-365` is private. Check that your remaining free storage covers the size printed in step 2. [Supabase storage pricing](https://supabase.com/docs/guides/storage/pricing)
4. In **Settings → API Keys**, create a temporary secret key. Replace the example URL with your project URL and run the command below in the same PowerShell window. Paste the key only at the hidden prompt. Re-run the same command after an interruption to verify and skip identical uploads. Delete the temporary key in Supabase after success. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

   ```powershell
   py "$env:USERPROFILE\Downloads\anniversary-import.py" upload "$photos" --url "https://YOUR-PROJECT.supabase.co"
   ```

5. After the site changes are deployed, sign in as a Corner member. The gallery uses the imported photo for each available day and keeps existing captions and reveal history. Before December 8 at midnight New York time, the server denies all 365 photos. On December 8, check that Day 1 loads while Day 2 stays locked. On December 9, check that Day 1 still opens from the gallery after revealing it. The bucket must also deny signed URL requests from signed-out visitors and signed-in nonmembers.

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
