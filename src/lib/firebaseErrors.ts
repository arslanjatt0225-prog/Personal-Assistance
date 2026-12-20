import type { User } from 'firebase/auth';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  currentUser?: User | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatReadableFirebaseError(error: unknown): string {
  if (!error) return 'An unexpected error occurred.';
  const raw = error instanceof Error ? error.message : String(error);

  // Try parsing structured FirestoreErrorInfo JSON first
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      return formatReadableFirebaseError(new Error(parsed.error));
    }
  } catch {
    // Plain error message
  }

  if (raw.includes('auth/email-already-in-use')) return 'An account with this email already exists.';
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Invalid email or password.';
  }
  if (raw.includes('auth/weak-password')) return 'Password should be at least 6 characters (8+ recommended).';
  if (raw.includes('auth/invalid-email')) return 'Please enter a valid email address.';
  if (raw.includes('auth/too-many-requests')) return 'Too many attempts. Please wait a moment and try again.';
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Permission denied by Firestore Security Rules. Verify you are signed in and rules are deployed.';
  }
  if (raw.includes('failed-precondition') && raw.toLowerCase().includes('index')) {
    return 'A Firestore composite index is required for this query. Deploy firestore.indexes.json in Firebase Console.';
  }
  if (raw.includes('unavailable') || raw.includes('offline')) {
    return 'Unable to reach Firestore right now. Check your internet connection and Firebase configuration.';
  }
  if (raw.includes('Quota exceeded')) {
    return 'Firestore daily quota exceeded. Quota resets at midnight Pacific time.';
  }
  return raw;
}
