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
      console.log(`[MongoDB] Connected to database "${mongoose.connection.name || 'default'}"`);
      return true;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Failed to connect to MongoDB Atlas.';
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
