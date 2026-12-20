# Mera Reminder — Database Integration & Production Readiness Guide

## Current Status
- **Active Development Adapter**: `TEMPORARY_IN_MEMORY_DEV_ADAPTER` (`server/repositories/memoryAdapter.ts`).
- Data is stored in server RAM for development and resets on server restart.
- No `localStorage`, `sessionStorage`, or JSON file database is used.
- No permanent database (PostgreSQL, MongoDB, Firestore, etc.) has been selected or provisioned yet.

## How to Connect the Selected Database
1. Implement `IDataAdapter` from `server/repositories/interfaces.ts` for your chosen engine (e.g., `server/repositories/postgresAdapter.ts` or `server/repositories/mongoAdapter.ts`).
2. Apply all unique constraints, indexes, atomic transaction rules, and user-isolation rules documented in `server/repositories/databaseContract.ts`.
3. Register the new adapter inside `createDataAdapter()` in `server/repositories/factory.ts`.
4. Set `DATA_ADAPTER=<your-adapter>` and `DATABASE_URL=<connection-string>` in environment secrets.
5. No changes are required in any REST controller, service, business logic helper, or React component.

## Push Notifications (FCM / Web Push)
- Configure `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` on the server to enable live delivery in `server/lib/notifications.ts` (`FCMNotificationProvider`).
- The service worker push handler lives at `public/sw-push.js`.
- Closed-app notification sounds and vibration follow the user's device OS settings.

## Running Automated Tests
```bash
npm test
```
