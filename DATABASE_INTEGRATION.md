# Mera Reminder — Production Architecture & Deployment Guide

Mera Reminder is a full-stack personal productivity, Islamic habits, and finance application built with:
- **Frontend:** Vite + React + TypeScript + Tailwind CSS + Framer Motion (ready for **Netlify**)
- **Backend:** Node.js + Express + TypeScript + Mongoose (ready for **Render**)
- **Database:** **MongoDB Atlas** (18 domain collections + `users`, `authSessions`, and `passwordResetTokens`)
- **Authentication:** Email/password signup & login, salted `scrypt` password hashing, HTTP-only session cookies, Remember Me, Logout, Change Password, and Forgot/Reset Password with strict per-user data isolation.
- **Push Notifications:** Standard Web Push (`web-push` + VAPID keys + `public/sw-push.js`)

---

## 1. Push to GitHub
Use the **GitHub** button in AI Studio to push/sync this repository. Your local `.env` file is gitignored so no secrets or database credentials are committed.

---

## 2. Deploy Backend on Render
1. Open [Render](https://render.com) → **New → Blueprint** and select your GitHub repository (`render.yaml` is pre-configured).
2. Fill in the prompted environment variables:
   - `MONGODB_URI`: your MongoDB Atlas `mongodb+srv://...` connection string (pointing to `mera_reminder`)
   - `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`: generated via `npx web-push generate-vapid-keys` (optional, for Web Push)
   - `RESEND_API_KEY`: optional, for sending password reset emails in production
   - `CORS_ORIGIN`, `APP_URL`, `OWNER_EMAIL`, `OWNER_DISPLAY_NAME`, `VAPID_SUBJECT`, and auto-generated `CRON_SECRET` are already pre-filled in `render.yaml`.
3. Wait for the service health check (`/api/health`) to report `connected: true`, then copy your Render URL (e.g. `https://mera-reminder-api.onrender.com`).

---

## 3. Deploy Frontend on Netlify
1. In Netlify for `https://mera-reminder-765fa2.netlify.app/`, open **Site configuration → Environment variables**.
2. Add:
   ```env
   VITE_API_BASE_URL=https://<your-render-service>.onrender.com
   ```
   *(Never add `MONGODB_URI` or any backend secrets to Netlify `VITE_*` variables.)*
3. Trigger a redeploy. `netlify.toml` already configures the SPA redirect (`/* → /index.html 200`) so `/login`, `/signup`, `/forgot-password`, and `/reset-password` work cleanly on page refresh.

---

## 4. First Sign-In & Existing Data
- Sign up or log in with `arslanjatt0225@gmail.com` (`OWNER_EMAIL`) to automatically attach any pre-existing single-owner (`ownerKey: 'owner'`) records.
- Every other registered user gets their own completely isolated private workspace.

---

## 5. Optional Web Push Setup
Generate VAPID keys once locally if you haven't already:
```bash
npx web-push generate-vapid-keys
```
Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on Render, then enable notifications inside **Notification Settings**.
Optionally ping `POST /api/cron/dispatch-notifications` with header `x-cron-secret: <CRON_SECRET>` every minute if using a sleeping free-tier host.
