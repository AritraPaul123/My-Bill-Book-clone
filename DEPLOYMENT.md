# Deployment, Custom Domain, SSL & Observability Guide

## 1. Deploy to Vercel (Mumbai `bom1` Region)
1. Push this repository to GitHub (`.env.local` is gitignored — never commit secrets).
2. Import the repo in **Vercel → Add New Project**.
   - `vercel.json` automatically deploys to **`bom1` (Mumbai, India)** for minimal Indian GST/POS latency and registers the daily backup cron (`/api/cron/backup` at `02:00 UTC` / `07:30 IST`).
3. Add the required variables from `.env.example` under **Vercel → Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (e.g. `https://billing.yourdomain.in`)
   - `CRON_SECRET` (`openssl rand -hex 32`)
   - Optional: `ERROR_WEBHOOK_URL` (Slack/Discord), `GSP_CLIENT_ID/SECRET`, `RAZORPAYX_*`.

## 2. Custom Domain & Automatic SSL / HSTS
1. Go to **Vercel → Project → Settings → Domains → Add Domain** (e.g. `billing.yourdomain.in` or apex `yourdomain.in`).
2. Add the DNS record at your registrar (Cloudflare, GoDaddy, Namecheap, Route 53):
   - **Subdomain (`billing.yourdomain.in`)**: `CNAME` → `cname.vercel-dns.com`
   - **Apex (`yourdomain.in`)**: `A` → `76.76.21.21`
   - *(If using Cloudflare DNS, keep Proxy **DNS Only (grey cloud)** during initial certificate issuance, or set SSL/TLS mode to **Full (Strict)** so there are no redirect loops.)*
3. Vercel automatically provisions and auto-renews a **Let's Encrypt TLS 1.3 SSL certificate** within ~60 seconds.
4. `next.config.ts` enforces **`Strict-Transport-Security` (HSTS 2-year + preload)**, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, and removes `X-Powered-By`.

## 3. Supabase Auth Redirect URLs (Required for Custom Domain)
In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL**: `https://billing.yourdomain.in`
- **Additional Redirect URLs**:
  - `https://billing.yourdomain.in/auth/callback`
  - `http://localhost:3000/auth/callback`

## 4. Database Migrations & Observability
1. Ensure migrations `001` through `019_observability_logs_schema.sql` have been executed in **Supabase SQL Editor**.
2. Point any free uptime monitor (**UptimeRobot** or **BetterStack**) to:
   - `GET https://billing.yourdomain.in/api/health`
   - Returns HTTP `200` (`{ status: "ok", database: { status: "connected", latencyMs } }`) when healthy, or `503` if required env vars or PostgreSQL fail.
3. Inspect live startup env validation, DB latency, SSL status, and captured server/client errors anytime in **`/settings` → Data Safety & Backups → System Health & Logs**.
