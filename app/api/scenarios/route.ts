import { getOwnerUser, sameOrigin } from '@/lib/owner-auth';
import { cachedDevices } from '@/lib/tuya-store';
import { deleteScenario, saveScenario, scenarioSnapshot, setAway, setManualMode, validateScenario } from '@/lib/scenarios';
import { InverterSettingError } from '@/lib/inverter-settings';

export const maxDuration = 60;
const headers = { 'cache-control': 'private, no-store' };
export async function GET() {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  try { return Response.json(await scenarioSnapshot(), { headers }); } catch { return Response.json({ error: 'Unavailable' }, { status: 502, headers }); }
}
// {op:'save',scenario} | {op:'delete',id} | {op:'away',id,on} | {op:'mode',mode:'auto'|'battery'|'grid'}
export async function POST(request: Request) {
  const user = await getOwnerUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  if (!sameOrigin(request)) return Response.json({ error: 'Forbidden' }, { status: 403, headers });
  const body = await request.json().catch(() => null) as { op?: string; scenario?: unknown; id?: unknown; on?: unknown; mode?: unknown } | null;
  try {
    if (body?.op === 'save') { const devices = await cachedDevices(true).catch(() => []); await saveScenario(user.userId, validateScenario(body.scenario, devices)); return Response.json(await scenarioSnapshot(), { headers }); }
    if (body?.op === 'delete' && typeof body.id === 'string') { await deleteScenario(body.id); return Response.json(await scenarioSnapshot(), { headers }); }
    if (body?.op === 'away' && typeof body.id === 'string' && typeof body.on === 'boolean') { await setAway(body.id, body.on); return Response.json(await scenarioSnapshot(), { headers }); }
    if (body?.op === 'mode' && (body.mode === 'auto' || body.mode === 'battery' || body.mode === 'grid')) {
      const r = await setManualMode(user.userId, body.mode);
      return Response.json({ ...(await scenarioSnapshot()), result: r }, { headers });
    }
    return Response.json({ error: 'Invalid request' }, { status: 400, headers });
  } catch (error) {
    if (error instanceof InverterSettingError) return Response.json({ error: error.message, code: error.code }, { status: error.status, headers });
    const message = error instanceof Error ? error.message : 'Something went wrong';
    return Response.json({ error: message }, { status: /^Choose|Not an away/.test(message) || /plug|Plug/.test(message) ? 400 : 502, headers });
  }
}
