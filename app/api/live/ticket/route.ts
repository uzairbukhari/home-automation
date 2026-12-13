import { createHmac } from 'node:crypto';
import { env } from '@/lib/env';
import { getOwnerUser, sameOrigin } from '@/lib/owner-auth';

// Owner-only: a two-minute pass to open the bridge's Live stream, plus where the stream and the logger redirect point.
// The bridge checks the same signature with the shared LIVE_PUSH_SECRET. Nothing is stored.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const secret = env.LIVE_PUSH_SECRET;
  if (!secret) return Response.json({ error: 'Live view is not set up on the server' }, { status: 503 });
  const exp = Date.now() + 120_000, mac = createHmac('sha256', secret).update(`live:${exp}`).digest('hex');
  const base = (process.env.LIVE_BRIDGE_URL || 'https://photon-inverter-bridge.fly.dev').replace(/\/$/, '');
  return Response.json({
    url: `${base}/live?ticket=${exp}.${mac}`,
    bridge: process.env.LIVE_BRIDGE_ADDRESS || '169.155.53.239:8899',
  }, { headers: { 'cache-control': 'private, no-store' } });
}
