import type { Request, Response, NextFunction } from 'express';
import type { IDataAdapter } from '../repositories/interfaces.ts';
import type { PublicUser } from '../types.ts';
import { hashToken } from '../lib/security.ts';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  sessionTokenHash?: string;
}

export function toPublicUser(user: {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  phone?: string;
  bio?: string;
  createdAt: string;
  updatedAt: string;
}): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    phone: user.phone,
    bio: user.bio,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function createAuthMiddleware(db: IDataAdapter) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({ success: false, error: 'Authentication required. Please sign in.' });
        return;
      }

      const rawToken = header.slice('Bearer '.length).trim();
      if (!rawToken) {
        res.status(401).json({ success: false, error: 'Invalid authentication token.' });
        return;
      }

      const tokenHash = hashToken(rawToken);
      const session = await db.users.findSessionByTokenHash(tokenHash);
      if (!session || session.expiresAt <= new Date().toISOString()) {
        if (session) await db.users.deleteSessionByTokenHash(tokenHash);
        res.status(401).json({ success: false, error: 'Session expired. Please sign in again.' });
        return;
      }

      const user = await db.users.findById(session.userId);
      if (!user) {
        res.status(401).json({ success: false, error: 'User account not found.' });
        return;
      }

      req.user = toPublicUser(user);
      req.sessionTokenHash = tokenHash;
      next();
    } catch (err) {
      next(err);
    }
  };
}
