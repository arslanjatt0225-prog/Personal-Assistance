import 'dotenv/config';
import { createApp } from './app.ts';
import { connectMongoDB, disconnectMongoDB } from './config/database.ts';
import { dispatchDueNotifications } from './services/notificationService.ts';

const PORT = Number(process.env.PORT || 5000);

async function start() {
  await connectMongoDB();
  const app = createApp();

  // Periodic server-side Web Push reminder dispatcher
  const timer = setInterval(() => {
    dispatchDueNotifications().catch((err) => {
      console.error('[Scheduler Error]', err);
    });
  }, 60_000);
  timer.unref?.();

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Mera Reminder Backend] Listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async () => {
    clearInterval(timer);
    server.close();
    await disconnectMongoDB();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((err) => {
  console.error('[Mera Reminder Backend] Fatal startup error:', err);
  process.exit(1);
});
