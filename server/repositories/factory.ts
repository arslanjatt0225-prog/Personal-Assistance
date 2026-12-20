import type { IDataAdapter } from './interfaces.ts';
import { TemporaryMemoryDataAdapter } from './memoryAdapter.ts';

/**
 * Factory resolving the configured database adapter.
 *
 * The owner will select the permanent database separately.
 * Register the selected adapter here (e.g. 'postgres', 'mongodb', 'firestore')
 * without modifying any service, controller, or frontend module.
 */
export function createDataAdapter(explicitAdapter?: string): IDataAdapter {
  const adapterKey = (explicitAdapter || process.env.DATA_ADAPTER || 'memory').toLowerCase().trim();

  if (adapterKey === 'memory') {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_TEMP_MEMORY_ADAPTER !== 'true') {
      console.warn(
        '[Mera Reminder] WARNING: Running with TEMPORARY_IN_MEMORY_DEV_ADAPTER. ' +
          'No permanent database is connected yet; data will reset on restart. ' +
          'Set DATA_ADAPTER to your chosen database adapter before production launch.'
      );
    }
    return new TemporaryMemoryDataAdapter();
  }

  if (adapterKey === 'firestore') {
    console.info(
      '[Mera Reminder] Client app is connected to Firebase Cloud Firestore (personal-assistance-f3959). ' +
        'Server-side /api routes are running on the lightweight dev fallback until Firebase Admin credentials are provided.'
    );
    return new TemporaryMemoryDataAdapter();
  }

  throw new Error(
    `Database adapter "${adapterKey}" is not wired yet. ` +
      `Implement IDataAdapter for "${adapterKey}" in server/repositories/ and register it in factory.ts.`
  );
}
