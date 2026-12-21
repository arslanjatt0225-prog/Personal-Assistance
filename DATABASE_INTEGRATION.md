# Mera Reminder — Direct Single-Owner Architecture & Deployment Guide

Mera Reminder is a personal productivity, Islamic habits, and finance dashboard that opens **directly on the Dashboard** (no Login, Signup, or Forgot Password screens):
- **Frontend:** Vite + React + TypeScript + Tailwind CSS + Framer Motion (deployed to **Netlify**: `https://merareminder.netlify.app/`)
- **Backend:** Node.js + Express + TypeScript + Mongoose (deploy to **Render** using `render.yaml`)
- **Database:** **MongoDB Atlas** (all 18 domain collections + existing records preserved intact)
- **Single-Owner Security:** In production (`NODE_ENV=production`), private APIs fail closed unless `OWNER_ACCESS_KEY` is configured on the backend. Pair each personal device **once** via `https://merareminder.netlify.app/#owner=<OWNER_ACCESS_KEY>` (sets an HTTP-only signed cookie for 180 days and immediately strips the hash from the address bar — no Login screen afterward).

## 1. Deploy Backend on Render
1. Open [Render](https://render.com) → **New → Blueprint** and select this GitHub repo.
2. Provide `MONGODB_URI` (your existing Atlas connection string for `mera_reminder`).
   - `OWNER_ACCESS_KEY` and `CRON_SECRET` auto-generate securely via `render.yaml`.
   - `CORS_ORIGIN`, `OWNER_DISPLAY_NAME`, `OWNER_EMAIL`, and `VAPID_SUBJECT` are pre-filled.
3. Verify `https://<your-render-service>.onrender.com/api/health` returns `"connected": true`.

## 2. Connect Netlify (`https://merareminder.netlify.app/`)
1. Netlify → **Site configuration → Environment variables** → add:
   ```env
   VITE_API_BASE_URL=https://<your-render-service>.onrender.com
   ```
2. Trigger **Deploys → Clear cache and deploy site**.
3. Open `https://merareminder.netlify.app/#owner=<OWNER_ACCESS_KEY>` **once** on each personal device (the key is stored in an HTTP-only signed cookie for 180 days; every subsequent visit and PWA launch opens directly on your Dashboard).
