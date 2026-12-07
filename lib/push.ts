import { database } from '@/lib/jobs';
import { env } from '@/lib/env';

// Optional Firebase Cloud Messaging push. Switched on by FCM_SERVICE_ACCOUNT (the service-account JSON as one env var);
// without it nothing here sends, and the app keeps polling the alert feed.
type ServiceAccount = { client_email: string; private_key: string; project_id: string };

export function serviceAccount(raw = env.FCM_SERVICE_ACCOUNT): ServiceAccount | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed.client_email && parsed.private_key && parsed.project_id ? parsed : null;
  } catch {
    return null;
  }
}

export function fcmMessage(token: string, alert: { id?: number; title: string; body: string; url: string }) {
  return { message: { token, data: { id: String(alert.id ?? 0), title: alert.title, body: alert.body, url: alert.url }, android: { priority: 'HIGH' } } };
}

async function ensurePushTables() {
  const db = database();
  await db.prepare('CREATE TABLE IF NOT EXISTS push_tokens(token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS push_state(k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
}

export async function registerPushToken(userId: string, token: string, now = new Date()) {
  await ensurePushTables();
  await database().prepare('INSERT OR REPLACE INTO push_tokens(token,user_id,created_at) VALUES (?,?,?)').bind(token, userId, now.toISOString()).run();
}

export async function removePushToken(token: string) {
  await ensurePushTables();
  await database().prepare('DELETE FROM push_tokens WHERE token=?').bind(token).run();
}

const b64url = (data: ArrayBuffer | string) =>
  Buffer.from(typeof data === 'string' ? data : new Uint8Array(data)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let cached: { token: string; until: number } | null = null;

async function accessToken(account: ServiceAccount, now = Date.now()): Promise<string> {
  if (cached && cached.until > now + 60_000) return cached.token;
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 3600 }));
  const der = Buffer.from(account.private_key.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, ''), 'base64');
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${b64url(signature)}` }),
  });
  if (!response.ok) throw new Error(`Google sign-in for push failed (${response.status})`);
  const json = (await response.json()) as { access_token: string; expires_in: number };
  cached = { token: json.access_token, until: now + json.expires_in * 1000 };
  return json.access_token;
}

/** Sends alerts created since the last run to the owner's phones. Returns how many messages were sent. */
export async function sendPendingPush(): Promise<number> {
  const account = serviceAccount();
  if (!account) return 0;
  await ensurePushTables();
  const db = database();
  const state = await db.prepare("SELECT v FROM push_state WHERE k='cursor'").first<{ v: string }>();
  if (!state) {
    // First run: start from now so history is not replayed to the phone.
    const latest = (await db.prepare('SELECT MAX(id) latest FROM app_alerts').first<{ latest: number | null }>().catch(() => null))?.latest ?? 0;
    await db.prepare("INSERT OR REPLACE INTO push_state(k,v) VALUES ('cursor',?)").bind(String(latest)).run();
    return 0;
  }
  const cursor = Number(state.v) || 0;
  const alerts = await db.prepare('SELECT id,user_id AS userId,title,body,url FROM app_alerts WHERE id>? ORDER BY id LIMIT 20').bind(cursor).all<{ id: number; userId: string; title: string; body: string; url: string }>();
  if (!alerts.results.length) return 0;
  const bearer = await accessToken(account);
  let sent = 0;
  for (const alert of alerts.results) {
    const tokens = await db.prepare('SELECT token FROM push_tokens WHERE user_id=?').bind(alert.userId).all<{ token: string }>();
    for (const { token } of tokens.results) {
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
        body: JSON.stringify(fcmMessage(token, alert)),
      });
      if (response.ok) sent++;
      else if (response.status === 404 || response.status === 400) await removePushToken(token);
    }
  }
  await db.prepare("INSERT OR REPLACE INTO push_state(k,v) VALUES ('cursor',?)").bind(String(alerts.results[alerts.results.length - 1].id)).run();
  return sent;
}
