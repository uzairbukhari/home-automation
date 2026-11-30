import { getOwnerUser, sameOrigin } from '@/lib/owner-auth';
import { changeInverterSetting, gridModeStatus, InverterSettingError, maxCurrent, readInverterSettings, recentInverterChanges, writesEnabled } from '@/lib/inverter-settings';

export const maxDuration = 60;
const headers = { 'cache-control': 'private, no-store' };
const fail = (error: unknown) => error instanceof InverterSettingError
  ? Response.json({ error: error.message, code: error.code }, { status: error.status, headers })
  : Response.json({ error: 'The inverter could not be reached. Try again in a minute.' }, { status: 502, headers });

// Owner-only. Reads the inverter's settings through DessMonitor; changes are off unless INVERTER_WRITES_ENABLED=true.
export async function GET(request: Request) {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  try {
    const fresh = new URL(request.url).searchParams.get('fresh') === '1', read = await readInverterSettings(undefined, fresh);
    return Response.json({ readAt: new Date(read.at).toISOString(), writesEnabled: writesEnabled(), chargeLimitSet: maxCurrent() !== null, settings: read.settings, otherSettings: read.unlisted, changes: await recentInverterChanges(), gridMode: await gridModeStatus() }, { headers });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  if (!sameOrigin(request)) return Response.json({ error: 'Forbidden' }, { status: 403, headers });
  const body = await request.json().catch(() => null) as { id?: unknown; key?: unknown; expected?: unknown } | null;
  if (!body || typeof body.id !== 'string' || typeof body.key !== 'string') return Response.json({ error: 'Invalid request' }, { status: 400, headers });
  try { return Response.json(await changeInverterSetting({ id: body.id, key: body.key, expected: typeof body.expected === 'string' ? body.expected : undefined }), { headers }); }
  catch (error) { return fail(error); }
}
