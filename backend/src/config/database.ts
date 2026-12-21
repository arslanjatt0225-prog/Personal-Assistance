import mongoose from 'mongoose';

export type DbConnectionState = 'connected' | 'connecting' | 'disconnected' | 'unconfigured' | 'error';

export interface DatabaseStatus {
  configured: boolean;
  connected: boolean;
  status: DbConnectionState;
  databaseName: string | null;
  error?: string;
}

let lastError: string | undefined;
let connectPromise: Promise<boolean> | null = null;
let listenersAttached = false;

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Failed to connect to MongoDB Atlas.');
  // Never leak connection strings, credentials, or URIs in logs or /api/health
  return raw
    .replace(/mongodb(\+srv)?:\/\/\S+/gi, 'mongodb://[redacted]')
    .slice(0, 220);
}

function attachConnectionListeners(): void {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    lastError = undefined;
    console.log(`[MongoDB] Connected to database "${mongoose.connection.name || 'default'}"`);
  });

  mongoose.connection.on('reconnected', () => {
    lastError = undefined;
    console.log(`[MongoDB] Reconnected to database "${mongoose.connection.name || 'default'}"`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Connection lost / disconnected.');
  });

  mongoose.connection.on('error', (err) => {
    lastError = sanitizeErrorMessage(err);
    console.error('[MongoDB] Runtime error:', lastError);
  });
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim());
}

export function isMongoConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export function getDatabaseStatus(): DatabaseStatus {
  if (!isMongoConfigured()) {
    return {
      configured: false,
      connected: false,
      status: 'unconfigured',
      databaseName: null,
      error: 'MONGODB_URI is not configured in server environment variables.',
    };
  }

  const rs = mongoose.connection.readyState;
  if (rs === 1) {
    return {
      configured: true,
      connected: true,
      status: 'connected',
      databaseName: mongoose.connection.name || null,
    };
  }
  if (rs === 2) {
    return {
      configured: true,
      connected: false,
      status: 'connecting',
      databaseName: null,
    };
  }
  return {
    configured: true,
    connected: false,
    status: lastError ? 'error' : 'disconnected',
    databaseName: null,
    error: lastError,
  };
}

export async function connectMongoDB(): Promise<boolean> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    lastError = undefined;
    console.warn('[MongoDB] MONGODB_URI is not set. API routes will return 503 until MongoDB Atlas is configured.');
    return false;
  }

  attachConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return true;
  }
  if (connectPromise) {
    return connectPromise;
  }

  mongoose.set('strictQuery', true);
  // Note: Do not enable global sanitizeFilter here — it wraps trusted server-side
  // query operators ($lte/$gte/$ne/$or) in $eq, causing CastError on Date/String ranges.
  // All external inputs are strictly validated via Zod, regex escaping, and ObjectId checks.

  connectPromise = (async () => {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 10_000,
        socketTimeoutMS: 45_000,
        maxPoolSize: 10,
      });
      lastError = undefined;
      return true;
    } catch (err) {
      lastError = sanitizeErrorMessage(err);
      console.error('[MongoDB] Connection error:', lastError);
      return false;
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

export async function disconnectMongoDB(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export async function supportsTransactions(): Promise<boolean> {
  if (!isMongoConnected()) return false;
  try {
    const db = mongoose.connection.db;
    if (!db) return false;
    const hello = await db.admin().command({ hello: 1 });
    return Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    return false;
  }
}
