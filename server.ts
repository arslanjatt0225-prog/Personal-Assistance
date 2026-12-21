import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './backend/src/app.ts';
import { connectMongoDB, disconnectMongoDB, getDatabaseStatus } from './backend/src/config/database.ts';
import { dispatchDueNotifications } from './backend/src/services/notificationService.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function start() {
  await connectMongoDB();
  const app = createApp();

  // Periodic backend Web Push reminder dispatcher (safe no-op while MongoDB/VAPID unconfigured)
  const schedulerInterval = setInterval(() => {
    dispatchDueNotifications().catch((err) => {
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

  const server = app.listen(PORT, '0.0.0.0', () => {
    const dbStatus = getDatabaseStatus();
    console.log(`[Mera Reminder] Server listening on http://localhost:${PORT} (mongodb: ${dbStatus.status})`);
  });

  const shutdown = async () => {
    clearInterval(schedulerInterval);
    server.close();
    await disconnectMongoDB();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((err) => {
  console.error('[Mera Reminder] Failed to start server:', err);
  process.exit(1);
});
