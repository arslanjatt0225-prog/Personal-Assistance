export interface Env {
  APP_URL: string;
  CRON_SECRET: string;
}

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

async function triggerDispatch(env: Env): Promise<Response> {
  const baseUrl = (env.APP_URL || '').replace(/\/+$/, '');
  if (!baseUrl || !baseUrl.startsWith('https://')) {
    throw new Error('APP_URL must be configured as an https:// origin.');
  }
  if (!env.CRON_SECRET) {
    throw new Error('CRON_SECRET secret is not set on the Cloudflare Worker.');
  }

  return fetch(`${baseUrl}/api/cron/dispatch-notifications`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.CRON_SECRET}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trigger: 'cloudflare-cron', sentAt: new Date().toISOString() }),
  });
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      triggerDispatch(env).then(async (res) => {
        const text = await res.text();
        if (!res.ok) {
          console.error(`[mera-reminder-cron] Dispatch returned HTTP ${res.status}: ${text}`);
        } else {
          console.log(`[mera-reminder-cron] Dispatch ok: ${text}`);
        }
      })
    );
  },

  async fetch(): Promise<Response> {
    return new Response('Mera Reminder FCM Cron Worker. Triggered by Cloudflare Cron schedule.', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  },
};
