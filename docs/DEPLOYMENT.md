# Deploying to production

The reference setup is **Vercel** (app and cron) + **managed PostgreSQL** (Neon, Supabase, RDS, Railway…) +
**Mux or Cloudflare Stream** (video) + **Cloudflare R2 or S3** (files) + **Razorpay** + **Resend**.
Any Node.js host that can run `next start` works the same way.

## 1. Database
1. Create a Postgres 14+ database. Use a **pooled** connection string for the app if your provider offers one
   (Neon: the `-pooler` host; Supabase: the transaction pooler on port 6543 with `?pgbouncer=true`).
2. Apply migrations from your machine or CI, using the direct (non-pooled) URL:
   ```bash
   DATABASE_URL="<direct url>" npx prisma migrate deploy
   ```
3. Optional: `npm run db:seed` gives you the categories, plans and demo courses to start from. If you seed,
   **immediately change or deactivate the demo accounts** (Admin → Students), or create your own admin first and deactivate them.
   To create a first admin without the seed, register normally, then run in SQL:
   `UPDATE "User" SET role='ADMIN' WHERE email='you@example.com';`

## 2. Vercel project
1. Import the repository. Framework preset: Next.js. The build command `npm run build` already runs `prisma generate`.
2. Environment variables (Production, and Preview with test keys). See `.env.example`:

| Variable | Value |
|---|---|
| `DATABASE_URL` | pooled connection string |
| `AUTH_SECRET` | `openssl rand -base64 32`, unique per environment |
| `APP_URL` | `https://your-domain.com` (no trailing slash). Enables HSTS and `upgrade-insecure-requests` |
| `AUTH_TRUST_HOST` | `true` |
| `VIDEO_PROVIDER` | `mux` or `cloudflare` (+ their keys) |
| `STORAGE_PROVIDER` | `s3` (+ `S3_*`) |
| `PAYMENT_PROVIDER` | `razorpay` (+ `RAZORPAY_*`). `dev` is refused in production |
| `EMAIL_PROVIDER` | `resend` (+ `RESEND_API_KEY`, `EMAIL_FROM`) |
| `CRON_SECRET` | random string of 16+ characters |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | optional |
| `GST_PERCENT` | `0` for tax-inclusive prices, or e.g. `18` |

> `STORAGE_PROVIDER=local` and `VIDEO_PROVIDER=local` must not be used on Vercel: its filesystem is read-only and
> temporary. Any host without a persistent disk has the same limitation.

3. Deploy, then add your custom domain.

## 3. Webhooks (after the domain is live)
| Service | URL | Notes |
|---|---|---|
| Razorpay | `https://your-domain.com/api/webhooks/razorpay` | events: `payment.captured`, `order.paid`, `payment.failed`, `refund.processed` |
| Mux | `https://your-domain.com/api/webhooks/video/mux` | secret → `MUX_WEBHOOK_SECRET` |
| Cloudflare Stream | `https://your-domain.com/api/webhooks/video/cloudflare` | secret → `CLOUDFLARE_STREAM_WEBHOOK_SECRET` |

All webhooks verify signatures and are recorded in the `WebhookEvent` table, so a retried delivery is processed only once.
A failed processing attempt returns HTTP 500, which makes the provider retry.

## 4. Scheduled job
`vercel.json` schedules `/api/cron/subscriptions` daily. It expires lapsed memberships, sends 3-day renewal reminders and
prunes rate-limit rows. Vercel sends `Authorization: Bearer $CRON_SECRET` automatically once `CRON_SECRET` is set.
On another host, call it daily:
```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-domain.com/api/cron/subscriptions
```
Access checks never depend on this job: an expired period is denied in real time. The job only tidies statuses and sends reminders.

## 5. Go-live checklist
- [ ] Razorpay **live** keys, and a webhook created in live mode (test and live webhooks are separate)
- [ ] One real low-value purchase, then a refund from Admin → Orders: confirm access is granted, then removed
- [ ] Resend domain verified; a password-reset email arrives
- [ ] Upload a video in Admin → Video library and confirm it reaches "Ready" (webhook working)
- [ ] Demo accounts removed or deactivated; your admin uses a strong password
- [ ] Placeholder scripture content replaced or unpublished (the library flags placeholders)
- [ ] Settings → homepage text, contact email and social links updated
- [ ] Legal pages (`/privacy`, `/terms`) reviewed by you. The provided text is a starting template.
- [ ] `https://your-domain.com/sitemap.xml` and `/robots.txt` load; submit the sitemap to Google Search Console

## Security notes
- Security headers (CSP, frame denial, nosniff, referrer and permissions policies, HSTS) are set in `next.config.ts`.
  Allowed third-party origins are derived from your env (storage and CDN URLs). If you add a provider, add its origin there.
- The CSP keeps `'unsafe-inline'` for scripts because Next.js injects inline bootstrap scripts. Moving to nonces requires
  per-request rendering via middleware; it's a possible future hardening.
- Every admin mutation re-checks the user's role on the server and writes to the audit log. Role changes, suspensions
  and "sign out everywhere" take effect within about a minute (session revalidation).
- Uploaded files are type-checked by content (magic bytes), size-limited, and stored under random keys.
- Login, registration, password reset, checkout and uploads are rate-limited in the database (works across serverless instances).

## Scaling notes
- 300+ hours of video is no load on the app: video bytes stream from Mux/Cloudflare/CDN. The database stores metadata only.
- Announcements with "also send by email" are sent in batches inside the request. For lists above a few thousand
  students, raise the function timeout (Vercel Pro `maxDuration`) or move sending to a queue (e.g. Inngest, QStash).
- Analytics are computed live with SQL. If they slow down with very large data, add a materialised daily summary.

## Backups
Enable your database provider's point-in-time recovery. Video lives with the video provider; files in R2/S3
(enable bucket versioning if you want undelete).
