import { env } from '@/lib/env';
import { saveLiveReading } from '@/lib/live-reading';

// Called by the home bridge (see bridge/ and docs/local-bridge.md) with the x-live-secret header.
export async function POST(request: Request) {
  const secret = env.LIVE_PUSH_SECRET, supplied = request.headers.get('x-live-secret');
  if (!secret || !supplied || supplied !== secret) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null) as { at?: string; qpigs?: string; data?: Record<string, unknown> } | null;
  if (!body?.data || typeof body.data !== 'object') return Response.json({ error: 'Bad reading' }, { status: 400 });
  await saveLiveReading({ at: new Date().toISOString(), qpigs: String(body.qpigs ?? '').slice(0, 500), data: body.data });
  return Response.json({ ok: true });
}
