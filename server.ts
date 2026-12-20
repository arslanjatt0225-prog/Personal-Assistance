import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './server/app.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function start() {
  const { app, db, scheduler } = createApp();

  // Periodic server-side notification scheduler check (safe non-blocking tick)
  const schedulerInterval = setInterval(() => {
    scheduler.processDueNotifications().catch((err) => {
      console.error('[Scheduler Error]', err);
    });
  }, 60_000);
  schedulerInterval.unref?.();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, '..', 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Mera Reminder] Server listening on http://localhost:${PORT} (adapter: ${db.name})`);
  });
}

start().catch((err) => {
  console.error('[Mera Reminder] Failed to start server:', err);
  process.exit(1);
});
