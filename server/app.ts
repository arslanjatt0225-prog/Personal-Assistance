import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createDataAdapter } from './repositories/factory.ts';
import type { IDataAdapter } from './repositories/interfaces.ts';
import { NotificationScheduler } from './lib/notifications.ts';
import { createApiRouter } from './routes/createApiRouter.ts';
import { AppError } from './lib/validation.ts';

export function createApp(customAdapter?: IDataAdapter) {
  const db = customAdapter || createDataAdapter();
  const scheduler = new NotificationScheduler(db);
  const app = express();

  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createApiRouter(db, scheduler));

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
      return;
    }
    if (err instanceof Error && err.message === 'DUPLICATE_EMAIL') {
      res.status(409).json({ success: false, error: 'An account with this email already exists.', code: 'EMAIL_EXISTS' });
      return;
    }
    if (err instanceof Error && err.message === 'DUPLICATE_CHECKIN') {
      res.status(409).json({ success: false, error: 'Duplicate check-in prevented for this date.', code: 'DUPLICATE_CHECKIN' });
      return;
    }
    console.error('[Mera Reminder API Error]', err);
    res.status(500).json({ success: false, error: 'An unexpected server error occurred.' });
  });

  return { app, db, scheduler };
}
