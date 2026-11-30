import { getOwnerUser, sameOrigin } from '@/lib/owner-auth';
import { gridModeStatus, InverterSettingError, startGridMode, stopGridMode } from '@/lib/inverter-settings';

export const maxDuration = 60;
const headers = { 'cache-control': 'private, no-store' };

export async function GET() {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  try { return Response.json(await gridModeStatus(), { headers }); } catch { return Response.json({ error: 'Unavailable' }, { status: 502, headers }); }
}

// "Run home on grid": {action:'start', minutes: 30|60|120|null} or {action:'stop'}.
export async function POST(request: Request) {
  const user = await getOwnerUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  if (!sameOrigin(request)) return Response.json({ error: 'Forbidden' }, { status: 403, headers });
  const body = await request.json().catch(() => null) as { action?: unknown; minutes?: unknown } | null;
  try {
    if (body?.action === 'start' && (body.minutes === null || typeof body.minutes === 'number')) return Response.json(await startGridMode(user.userId, body.minutes), { headers });
    if (body?.action === 'stop') return Response.json(await stopGridMode(), { headers });
    return Response.json({ error: 'Invalid request' }, { status: 400, headers });
  } catch (error) {
    return error instanceof InverterSettingError ? Response.json({ error: error.message, code: error.code }, { status: error.status, headers }) : Response.json({ error: 'The inverter could not be reached. Try again in a minute.' }, { status: 502, headers });
  }
}
