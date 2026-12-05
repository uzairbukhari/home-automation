import { getOwnerUser } from '@/lib/owner-auth';
import { TuyaProvider } from '@/lib/providers/tuya';
import { cachedDevices } from '@/lib/tuya-store';
export const maxDuration = 60;

// Owner-only probe for Tuya's Power Management energy API. Spends ONE Tuya history call and shows the raw answer.
// /api/admin/energy-trend                      -> month totals, Nov 2026, first energy device (the meter)
// ?type=day&start=20261101&end=20261107        -> daily values (max 7 days per call)
// ?type=month&start=202606&end=202611&device=<id>
export async function GET(request: Request) {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const q = new URL(request.url).searchParams, headers = { 'cache-control': 'private, no-store' };
  const type = (q.get('type') ?? 'month') as 'month' | 'day' | 'hour', start = q.get('start') ?? '202611', end = q.get('end') ?? start;
  if (!['month', 'day', 'hour'].includes(type) || !/^\d{6,10}$/.test(start) || !/^\d{6,10}$/.test(end)) return Response.json({ error: 'Bad parameters' }, { status: 400, headers });
  try {
    const devices = (await cachedDevices(true)).filter(d => d.capabilities.some(c => c.code === 'add_ele'));
    const device = devices.find(d => d.id === q.get('device')) ?? devices.find(d => d.kind === 'meter') ?? devices[0];
    if (!device) return Response.json({ ok: false, error: 'No energy devices' }, { status: 404, headers });
    const raw = await new TuyaProvider().getEnergyTrend(device.id, type, start, end);
    const total = Array.isArray(raw) ? raw.reduce((sum, r) => sum + Number(r.value || 0), 0) : null;
    return Response.json({ ok: true, device: device.name, type, start, end, rawTotal: total, raw }, { headers });
  } catch (error) { return Response.json({ ok: false, error: String(error) }, { status: 500, headers }); }
}
