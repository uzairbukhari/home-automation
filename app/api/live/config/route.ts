import { env } from '@/lib/env';
import { readLiveInterval } from '@/lib/live-reading';

// The bridge asks for the fast-readings interval with the same x-live-secret header it pushes with.
export async function GET(request: Request) {
  const secret = env.LIVE_PUSH_SECRET, supplied = request.headers.get('x-live-secret');
  if (!secret || !supplied || supplied !== secret) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return Response.json({ intervalSec: await readLiveInterval() }, { headers: { 'cache-control': 'no-store' } });
}
