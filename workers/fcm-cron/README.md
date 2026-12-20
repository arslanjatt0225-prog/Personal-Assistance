# Mera Reminder — Cloudflare Cron FCM Trigger

This Cloudflare Worker runs every minute (`* * * * *`) and invokes your server-side Firebase Admin dispatcher at `POST /api/cron/dispatch-notifications` without relying on frontend browser timers.

## Deployment Steps

1. Install Wrangler:
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. Update `APP_URL` in `wrangler.toml` to your live HTTPS backend URL (for example, your Cloud Run service URL).
3. Generate a strong random secret and configure it identically on **both** your backend host (`CRON_SECRET`) and Cloudflare:
   ```bash
   openssl rand -hex 32
   wrangler secret put CRON_SECRET
   ```
4. Deploy the cron worker:
   ```bash
   cd workers/fcm-cron
   wrangler deploy
   ```
5. Verify in Cloudflare Dashboard → *Workers & Pages* → `mera-reminder-fcm-cron` → *Logs* that each minute tick returns HTTP `200`.

## Alternative: Google Cloud Scheduler

If your backend runs on Cloud Run, you can also create a Cloud Scheduler HTTP job every minute pointing at `https://<your-cloud-run-url>/api/cron/dispatch-notifications` with method `POST` and header `Authorization: Bearer <CRON_SECRET>`.
