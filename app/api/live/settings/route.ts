import { getOwnerUser, sameOrigin } from '@/lib/owner-auth';
import { LIVE_INTERVALS, readLiveInterval, saveLiveInterval } from '@/lib/live-reading';

// Owner-only (web or app login): how often the bridge reads the inverter while a phone is home. 0 = off.
export async function GET() {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return Response.json({ intervalSec: await readLiveInterval(), choices: LIVE_INTERVALS, bridge: process.env.LIVE_BRIDGE_ADDRESS || '169.155.53.239:8899' }, { headers: { 'cache-control': 'private, no-store' } });
}
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null) as { intervalSec?: unknown } | null;
  const seconds = Number(body?.intervalSec);
  if (!(LIVE_INTERVALS as readonly number[]).includes(seconds)) return Response.json({ error: 'Choose off, 10, 30 or 60 seconds' }, { status: 400 });
  await saveLiveInterval(seconds);
  return Response.json({ intervalSec: seconds });
}
