import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/validation.ts';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
    return;
  }

  if (err && typeof err === 'object') {
    const e = err as { name?: string; code?: number; message?: string };
    if (e.code === 11000) {
      res.status(409).json({ success: false, error: 'A duplicate record already exists for this entry.', code: 'DUPLICATE_KEY' });
      return;
    }
    if (e.name === 'ValidationError' || e.name === 'CastError') {
      res.status(400).json({ success: false, error: e.message || 'Invalid input data.', code: 'VALIDATION_ERROR' });
      return;
    }
  }

  console.error('[Mera Reminder API Error]', err);
  res.status(500).json({ success: false, error: 'An unexpected server error occurred.' });
}
