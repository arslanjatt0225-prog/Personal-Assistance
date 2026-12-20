# Mera Reminder — Firebase Production Setup & Verification Guide (`personal-assistance-f3959`)

Mera Reminder connects to your existing Firebase project **`personal-assistance-f3959`** (Project Number: `366369209591`).

## 1. Live Console Verification Status

| Check | Status | Details |
|---|---|---|
| Project ID matches `personal-assistance-f3959` | Verified | Client `.env` matches `personal-assistance-f3959`. |
| Email/Password Authentication | Verified (Enabled) | Live probe returned `INVALID_LOGIN_CREDENTIALS` (confirms provider active). |
| Cloud Firestore `(default)` database | Verified (Active) | Unauthenticated reads returned `HTTP 403 PERMISSION_DENIED` on `tasks`, `receivables`, and `users`. |
| Firebase Storage (`personal-assistance-f3959.firebasestorage.app`) | **Action Required** | Live bucket probe returned `HTTP 404`. Enable Storage in Firebase Console (*Storage* → *Get started*). |
| Web Push VAPID Key (`VITE_FIREBASE_VAPID_KEY`) | **Action Required** | Empty in `.env`. Generate a Web Push key pair under *Project Settings* → *Cloud Messaging* → *Web Push certificates*. |
| Security Rules & Indexes Deployment | **Action Required** | Hardened locally in `firestore.rules`, `storage.rules`, and `firestore.indexes.json`; Firebase CLI is not logged in here, so deploy from your authenticated machine. |
| Firebase Admin SDK Credentials | **Action Required** | Server dispatcher (`server/lib/fcmAdminDispatcher.ts`) supports ADC or env cert variables. Not configured in this sandbox. |
| Physical Android Device Push E2E | **Pending Manual QA** | Cannot be run inside a cloud sandbox. Follow the checklist in Section 6 below. |

## 2. Environment Variables (Vite + Express)

- Frontend variables use the `VITE_` prefix (equivalent to `NEXT_PUBLIC_*` in Next.js) and contain only public Firebase web app identifiers.
- Server-only secrets (`CRON_SECRET` and optional `FIREBASE_*` Admin credentials for non-GCP hosts) must stay strictly in server environment variables and never use `VITE_`.
- `.env.example` contains empty placeholders only.

## 3. Hardened Security Safeguards (Local Files Ready to Deploy)

### `firestore.rules`
- **Email verification enforced**: `isVerifiedUser()` (`request.auth != null && request.auth.token.email_verified == true`) is required on all 18 sensitive collections (`tasks`, `dailyTargets`, `habits`, `habitEntries`, `challenges`, `challengeEntries`, `socialMediaPosts`, `receivables`, `payables`, `paymentTransactions`, `income`, `expenses`, `savingsGoals`, `savingsTransactions`, `reminders`, `notificationSettings`, `pushSubscriptions`, `notificationHistory`).
- **Pre-verification onboarding**: Only `users/{userId}` and `userSettings/{userId}` are owner-accessible before email verification so registration, theme settings, and verification-link resend work smoothly. `users/{userId}` locks `email` immutable after creation.
- **Owner isolation & parent checks**: Every collection enforces `userId == request.auth.uid` with immutable ownership and `createdAt`. `habitEntries` verifies parent `habits/{habitId}` ownership; `paymentTransactions` verifies parent `receivables/{recordId}` or `payables/{recordId}` ownership.
- **Financial invariants**: Enforces `paidAmount + remainingAmount <= originalAmount + 0.01`, non-negative balances/amounts, and immutable `originalAmount`.
- **Append-only ledgers & anti-spoofing**: `challengeEntries`, `paymentTransactions`, and `savingsTransactions` disallow client updates. `notificationHistory` blocks clients from writing `status == 'sent'` or `'processing'`.

### `storage.rules`
- Requires `isVerifiedOwner(userId)` (`email_verified == true`) for read/write/delete on profile avatars (`<5MB` images) and attachments (`<10MB` images/PDF).

### `firestore.indexes.json`
- Includes composite index on `notificationHistory` (`status ASC`, `scheduledFor ASC`) for the Admin SDK scheduled push dispatcher query.

### Deploy Rules & Indexes
Run from your authenticated terminal:
```bash
firebase login
firebase use personal-assistance-f3959
firebase deploy --only firestore:rules,firestore:indexes,storage
```

## 4. Server-Side Firebase Admin FCM Dispatcher

- Implemented in `server/lib/fcmAdminDispatcher.ts`:
  - Supports **Application Default Credentials (ADC)** on Cloud Run / GCP with least-privilege IAM roles only: `roles/datastore.user` and `roles/firebasecloudmessaging.admin` (do not grant Owner or Editor).
  - Supports explicit env vars (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) only when deploying outside GCP.
  - Uses Firestore transactions (`scheduled` → `processing`) to prevent duplicate notifications across concurrent cron ticks.
  - Respects user notification toggles and quiet hours (releases deferred items back to `scheduled`).
  - Sends Android (`channelId: 'mera_reminder_alerts'`, sound/vibration defaults) and Web Push (`vibrate`, `silent`, safe click `link`) payloads via `sendEachForMulticast`.
  - Automatically deletes invalid/unregistered FCM tokens from `pushSubscriptions`.
  - Updates `notificationHistory` truthfully with `sent`/`failed`, counts, timestamps, and error messages.
- Protected HTTP endpoint:
  - `POST /api/cron/dispatch-notifications` — verified via constant-time SHA-256 `crypto.timingSafeEqual` check against `Authorization: Bearer <CRON_SECRET>` (`503` if unset, `401` if invalid/missing).
  - `GET /api/notifications/admin-status` — returns non-secret initialization status only.

## 5. Cloudflare Cron Scheduler (Server-Side)

A ready-to-deploy Cloudflare Worker scaffold lives in `workers/fcm-cron/`:
1. Edit `workers/fcm-cron/wrangler.toml` and set `APP_URL` to your deployed HTTPS backend URL.
2. Generate and store the shared secret identically on your backend host and Cloudflare:
   ```bash
   openssl rand -hex 32
   cd workers/fcm-cron
   wrangler secret put CRON_SECRET
   wrangler deploy
   ```
See `workers/fcm-cron/README.md` for full details and Google Cloud Scheduler alternative.

## 6. Physical Android Device E2E Test Checklist (Manual QA)

Before declaring production live, run through each step on a physical Android device over HTTPS:
- [ ] Register a new account and verify unverified users see the **Email Verification Required** gate (and Firestore denies direct access to `tasks`/`receivables`).
- [ ] Click the verification email link, tap **I've Verified — Refresh**, and confirm dashboard & default Islamic habits load.
- [ ] Create/update a task, habit entry, challenge check-in, and financial transaction; reload to confirm Firestore persistence.
- [ ] Grant notification permission in **Notification Settings** and confirm a device token appears in `pushSubscriptions`.
- [ ] Trigger a scheduled reminder and verify `POST /api/cron/dispatch-notifications` moves the `notificationHistory` document from `scheduled` → `sent` with `successCount >= 1`.
- [ ] Test **foreground** toast notification while the app is open.
- [ ] Test **background** push notification while the browser tab is minimized.
- [ ] Test **closed-app** push notification after swiping the PWA/browser closed.
- [ ] Confirm OS notification **sound** and **vibration** respect device and app settings.
- [ ] Tap the notification and verify click navigation opens the expected view.
