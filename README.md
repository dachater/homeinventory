# Home Inventory

Chater's home inventory app: a replacement for UnderMyRoof that runs in the browser on any device.
Data lives in [Supabase](https://supabase.com); the web app is hosted on [Vercel](https://vercel.com).

## Features

- **Nested locations** (house → room → shelf → box) with item counts, plus an "(unspecified)" bucket
- **Archive old locations** (e.g. a previous home): they and their items are hidden from everyday views
  and search, kept in an "Archived" section, and can be restored at any time
- **Items** with description, category, tags, quantity, value and currency per item, purchase date and store,
  brand, model, serial number, barcode and notes
- **Photos, receipts and file attachments** per item (photos are shrunk before upload to save storage)
- **Browse by location, category or tag**, and search across every field: either everywhere, or only
  within the location, tag, category or box size you're viewing (the search box above the item list)
- **Box totals** (Boxes tab): counts boxes by their size tags, meaning any tag ending in "box", such as
  "Small box". Shows the overall total, totals per size and per location, and can filter by another tag
  (e.g. "Moving to Aster Hill"). Also flags items named like a box ("01 Carton") that have no size tag yet
- **Bulk changes**: select several items, then change their location and category, add or remove tags, or
  delete them, all in one go. The form appears on the right, or under **Change…** on a phone. Tap **Select**, or
  Ctrl-click (⌘-click) to add items and Shift-click to select a range; on a phone, press and hold an item.
  **Ctrl/⌘+A** selects everything in the list and **Esc** finishes
- **Household sharing**: invite family members with a code; everyone sees the same inventory
- **CSV import** with column matching (for your UnderMyRoof export) and **CSV export** for backups
- Works on phone, tablet and desktop; can be added to the home screen

## How it fits together

```
Browser (Next.js app on Vercel) ──► Supabase
                                     ├─ Auth (email + password)
                                     ├─ Postgres (tables in supabase/migrations)
                                     └─ Storage bucket "item-files" (private)
```

The app talks to Supabase directly from the browser. Security is enforced in the database with row level
security: a signed-in user can only read or change rows, and files, belonging to a household they are a
member of. The publishable key in the browser is safe to expose; never put the secret / service-role key in
the app.

## One-time setup

### 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and create a new project. Pick a region near you
   (e.g. Singapore `ap-southeast-1`).
2. Apply the database schema, either way works:
   - **Dashboard:** open *SQL Editor*, and paste and run each file in `supabase/migrations/` in
     date order (oldest first).
   - **CLI:** `npx supabase login`, `npx supabase link --project-ref <your-project-ref>`, then
     `npx supabase db push`.
3. In *Authentication → URL Configuration*, set **Site URL** to your Vercel address (e.g.
   `https://homeinventory.vercel.app`) and add it under **Redirect URLs** too. Confirmation and
   password-reset emails link there.
4. In *Project Settings → API Keys*, copy the **Project URL** and the **publishable** key
   (older projects call it the `anon` key).

### 2. Deploy to Vercel

1. In Vercel choose *Add New → Project* and import the `dachater/homeinventory` GitHub repo.
   The Next.js preset is detected automatically.
2. Under *Environment Variables* add:
   - `NEXT_PUBLIC_SUPABASE_URL`: the Project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the publishable (or anon) key
3. Deploy. Every push to `main` redeploys automatically.

### 3. First use

1. Open the site, choose **Create an account**, and confirm your email.
2. Create your inventory (e.g. "Chater's Items & Storage") and choose a default currency.
3. To share it, open **Settings → Members → Create invite code** and send the code. The other person
   creates an account, picks **Join someone else's**, and enters the code.

## Importing from UnderMyRoof

1. In UnderMyRoof, export your items to CSV.
2. In this app open **Settings → Import / export** and choose the file. UnderMyRoof's columns are matched
   automatically; check the preview, then **Import**.
   - Nested locations are created from paths like `Taioma Close → Under Bed → Box 3`.
   - Placeholders such as `(unspecified)` and `(uncategorized)` are treated as blank.
   - Prices like `MYR 673.00 (NZ$ 237.76)` import as RM 673.00. "Make" becomes Brand, and a condition
     other than `(unspecified)` is added to the notes. Collections are not imported.
   - Categories such as `Clothes → Dave` stay as a single category with that name.
   - Photos can't come across in a CSV; add them to items afterwards. Empty locations aren't in the export.

Running the import twice creates duplicate items, so import into an empty inventory or check first.

## Security

- **Data access:** row level security in the database limits every table and file to members of the household.
  Helper functions can't be called by signed-out visitors, and a household always keeps at least one owner.
- **Uploads:** only photos, PDFs, Office or OpenDocument files, text, ZIP and MP4/MOV video, up to 20 MB each.
  HTML and SVG files, which could run scripts, are refused.
- **Browser protections:** the site sends a Content Security Policy and related headers (see `next.config.ts`).
  These stop it being framed by other sites, and limit scripts and connections to the app itself and Supabase.
- **Keep-alive:** free Supabase projects pause after a week without enough activity. Two schedules write a
  heartbeat to the database (`public.heartbeat()`):
  - Vercel's daily cron, which calls `/api/keepalive`
  - the `Supabase keep-alive` GitHub Actions workflow, twice a day

  Set a `CRON_SECRET` environment variable in Vercel (any long random string) so only Vercel's cron can call
  `/api/keepalive`. GitHub turns off scheduled workflows in public repositories after 60 days without any commits;
  re-enable it under *Actions* if that happens.
- **Recommended Supabase settings** (Dashboard → Authentication):
  - **Sign In / Providers:** turn off "Allow new users to sign up" once your household has joined. To add
    someone later, use *Users → Add user*.
  - **Email provider:** set "Minimum password length" to 8 or more.
- **Lost phone or computer:** *Settings → Account → Sign out everywhere*.

## Local development

Needs Node 20+ and, for a local database, Docker.

```bash
npm install
npx supabase start            # local Supabase with the migration applied
cp .env.example .env.local    # then fill in the URL and publishable key that `supabase start` prints
npm run dev                   # http://localhost:3000
```

Without Docker, point `.env.local` at a hosted Supabase project instead.

To change the database, add a new file in `supabase/migrations/` and run `npx supabase db push`
(or paste it into the SQL Editor).

## Project layout

| Path | What's there |
| --- | --- |
| `supabase/migrations/` | Tables, triggers, row level security, storage bucket and policies |
| `src/components/Inventory.tsx` | Main three-pane screen and data loading |
| `src/components/Sidebar.tsx` | Location tree, categories, tags, search |
| `src/components/ItemList.tsx` | Item list, sorting and bulk actions |
| `src/components/ItemDetail.tsx` | Item details, photos, receipts and files |
| `src/components/Settings.tsx` | Inventory, members and invites, categories and tags, import/export, account |
| `src/lib/data.ts` | Supabase queries and file uploads |
| `src/lib/csv.ts` | CSV import and export |
