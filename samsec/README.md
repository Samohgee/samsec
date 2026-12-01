# SAMSEC LABS

SAMSEC LABS is a responsive HTML/CSS/JavaScript website with server-side Vercel Functions and a Supabase-backed private administration platform. No npm dependencies are required.

## Local checks

Use Node.js 20 or newer:

```powershell
node --test
```

For static page preview, serve the repository root over HTTP. The API routes require the Supabase environment variables below; without them they return an explicit configuration error. The admin dashboard is at `/admin/`.

## Supabase setup

1. Create a **new, dedicated Supabase project**. Do not apply this initial migration to a populated project or one that already uses these table, bucket, or policy names.
2. In the Supabase Dashboard, open **Project Settings → API** and copy the Project URL, anon/public key, and service-role key directly into the secure Vercel configuration process. Do not paste the service-role key into chat, source files, browser code, or a public environment-variable slot.
3. Review [`supabase/migrations/202612010001_samsec_platform.sql`](./supabase/migrations/202612010001_samsec_platform.sql). Apply it **once** to the new project's SQL Editor, or use Supabase CLI migration commands after linking the intended project. It creates the tables, indexes, RLS policies, trigger/RPC functions, and two storage buckets inside a transaction. It is an initial, non-repeatable migration. It has no `DELETE`, `TRUNCATE`, or table-data overwrite operation. It inserts the default settings row only if absent, leaves existing storage buckets untouched, and aborts if a bucket with either required name has incompatible settings.
4. In **Authentication → Settings**, disable public sign-ups. Set the site's URL to the production origin. No registration page or route is provided by this application.
5. In **Authentication → Users**, invite/create the founder's account. Assign `app_metadata.role = "super_admin"` using the dashboard's trusted app-metadata editor if available; otherwise call Supabase Auth Admin API `PUT /auth/v1/admin/users/{user_id}` from a trusted environment with the service-role key and body `{"app_metadata":{"role":"super_admin"}}`. Never set this in user-editable metadata or browser code. Sign out and sign in again after the role change so the token contains the updated claim.
6. Confirm the new database objects and RLS flags with these **read-only** SQL Editor queries:

   ```sql
   select tablename, rowsecurity
   from pg_tables
   where schemaname = 'public'
     and tablename in ('projects', 'project_updates', 'service_enquiries',
                       'testimonials', 'site_settings', 'api_rate_limits')
   order by tablename;

   select schemaname, tablename, rowsecurity
   from pg_tables
   where schemaname = 'storage' and tablename = 'objects';

   select tablename, policyname, roles, cmd, qual, with_check
   from pg_policies
   where schemaname = 'public'
   order by tablename, policyname;

   select policyname, roles, cmd, qual, with_check
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
   order by policyname;

   select id, name, public, file_size_limit, allowed_mime_types
   from storage.buckets
   where id in ('portfolio-public', 'enquiry-private')
   order by id;
   ```
7. Review that anonymous/public reads are limited to published, unarchived projects; due published updates; verified and permission-confirmed testimonials; and the default public settings row. Enquiries and internal notes have no anon policy. The rate-limit table has RLS enabled and no client grants; its only access is through the service-role-only RPC. Private storage has no anon policy; portfolio storage is intentionally public-read. Administrator policies require the verified `app_metadata.role` claim.
8. Keep exactly the founder account in the `super_admin` role initially. Role assignment and RLS behavior have not been tested against a live Supabase project in this checkout.

## Vercel environment variables

Set these as server-side environment variables in the Vercel project. Never expose the service-role key to browser code or commit secrets.

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase project URL (HTTPS) |
| `SUPABASE_ANON_KEY` | Yes | Supabase anon/public key for Auth and RLS-scoped requests |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only access for controlled enquiry writes, rate limiting, and storage operations |
| `APP_ORIGIN` | Yes | Exact site origin, including scheme and host, with no path (must match the browser `Origin`) |
| `RATE_LIMIT_SECRET` | Yes | Random secret of at least 32 characters used to hash client addresses for rate limiting |
| `RESEND_API_KEY` | Optional | Resend API key for transactional email |
| `EMAIL_FROM` | Optional | Verified sender address used by Resend |
| `ADMIN_NOTIFICATION_EMAIL` | Optional | Recipient for new-enquiry notifications |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ORIGIN`, and `RATE_LIMIT_SECRET` are the complete required set used by this application. `NODE_ENV` is supplied by the runtime and only permits local HTTP URLs outside production. There are no other application environment variables.

The Supabase URL and anon key are public/low-privilege values in Supabase's model, but this site proxies Supabase calls through Vercel; keep both in Vercel server environment variables rather than embedding them in the browser. The service-role key, rate-limit secret, and Resend key are secrets and must remain server-only. `APP_ORIGIN`, `EMAIL_FROM`, and `ADMIN_NOTIFICATION_EMAIL` are not credentials, but are still server-side settings in this implementation.

Generate `RATE_LIMIT_SECRET` locally (for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`) and enter it directly in Vercel; do not send it in chat or commit it.

Run `npm run check:config` in a shell where the variables are set. It reports only missing/invalid variable **names**, never values. If using a local `.env.local` file, use Node 20.6+'s `node --env-file=.env.local scripts/check-config.js`; `.env.local` is ignored by Git. A successful check confirms presence and basic format only; it does not connect to Supabase or Resend.

Email is treated as configured only when all three email variables are present. Until then, enquiry records can still be saved, and the API reports that notifications are not configured. Configure the sender domain with Resend before enabling email in production.

Set variables separately for every Vercel environment you use (Production, Preview, and Development). Set `APP_ORIGIN` to the exact origin for that deployment. For local development, use a local HTTP origin only with a non-production `NODE_ENV`.

## Vercel deployment

1. Import the repository into Vercel. Set the Root Directory to the repository root and Framework Preset to **Other**. There is no build step or dependency installation; leave Build Command and Output Directory unset so Vercel serves the static root and detects `/api` functions.
2. In **Settings → Environment Variables**, add all five required variables above to Production. Add them separately to Preview/Development only if those deployments use a stable, known origin. `APP_ORIGIN` must exactly match each browser origin; random Preview deployment URLs will not match a fixed value. Use a stable Preview alias or test production after a Preview build.
3. Keep `SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_SECRET`, and `RESEND_API_KEY` as server-only variables; do not prefix any variable with `NEXT_PUBLIC_`, `VITE_`, or another public-client prefix. The current client code does not need Supabase credentials.
4. Set `APP_ORIGIN` to the canonical deployment origin (scheme + host, no path). Confirm Vercel's `NODE_ENV` is `production` for Production. The Supabase URL and production origin must use HTTPS.
5. If email is desired, verify the sender domain with Resend, then set all three optional email variables. Otherwise leave all three unset; partial configuration is reported by the configuration check and admin status.
6. Deploy a Preview after configuring its stable origin, then check `npm run check:config`, `npm test`, `/api/public-content`, `/admin/`, project/media access, and a test enquiry. Do not use a real customer enquiry as a setup test.
7. Add the production domain in Vercel, set the matching `APP_ORIGIN`, and set the same production URL in Supabase Auth settings. Promote/deploy to Production, then repeat the checks. The founder must sign in with the provisioned account.
8. If Supabase Storage uses a custom hostname rather than the standard `*.supabase.co` domain, add that exact host to the `img-src` directive in `vercel.json`.

`vercel.json` sets security headers and a content security policy. The public website uses same-origin API requests; published images load from Supabase Storage. `robots.txt` and `sitemap.xml` currently use `https://project-olj5o.vercel.app/`. Update those files and the canonical/Open Graph URLs in `index.html` when the production domain changes.

## Implemented platform behavior

- Public content is loaded from published portfolio projects, published progress updates, verified/published testimonials, and editable site settings.
- The enquiry form validates required data, includes a honeypot and rate limiting, stores enquiries through a server-side function, generates a reference number, and supports private PDF/image attachments.
- The admin dashboard supports founder login/logout, project and gallery management, update publishing and scheduling, private enquiry review/status/quotation fields, testimonial permission/verification checks, media management, and site settings.
- Public project images and private enquiry attachments use separate Supabase Storage buckets. Private attachment links are short-lived and only issued after administrator authorization.
- Database tables use Row Level Security. Service-role credentials are read only by server functions; there is no public registration route.
- Administrator notifications and acknowledgement/quotation email actions use Resend only when configured. The interface does not claim delivery when configuration is absent or the provider reports failure.
- No sample projects, testimonials, reviews, or business statistics are seeded.

## Verification and current limitations

The local Node test suite covers input validation, testimonial publishing safeguards, upload type/signature/size checks, anonymous admin read/write rejection, secure session-cookie attributes, the names-only configuration report, and explicit handling of missing Supabase configuration. JavaScript syntax and Vercel/package JSON checks pass. The public page was also checked in a browser at mobile width using mocked API responses; this confirms UI wiring only, not a live database or email workflow. The migration and RLS policies were reviewed from source and the read-only post-apply checks are documented, but no SQL was run against a database.

No Supabase, Vercel, or Resend credentials are present in this checkout. Consequently, the migration has not been applied to a live project, no founder account has been provisioned, and real login, database CRUD, storage, email delivery, production deployment, and the end-to-end workflow still require the account configuration above. Do not treat those external workflows as verified until run against the configured services.
