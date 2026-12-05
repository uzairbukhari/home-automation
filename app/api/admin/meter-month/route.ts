import { getOwnerUser } from '@/lib/owner-auth';
import { database } from '@/lib/jobs';
import { gridMeter, counterDaily } from '@/lib/meter-history';
import { shiftDate } from '@/lib/measurements';
export const maxDuration = 60;

// Owner-only. kWh the grid meter recorded in a month, from what this app already stored (no Tuya call).
// /api/admin/meter-month?month=2026-11          -> daily rows already in solar_energy_periods (cheap)
// ...&raw=1                                      -> also sums the stored add_ele increments straight from tuya_device_state (one bounded read)
export async function GET(request: Request) {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const q = new URL(request.url).searchParams, headers = { 'cache-control': 'private, no-store' }, month = q.get('month') ?? '2026-11';
  if (!/^\d{4}-\d{2}$/.test(month)) return Response.json({ error: 'month must be YYYY-MM' }, { status: 400, headers });
  const first = `${month}-01`, next = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 1)).toISOString().slice(0, 10), last = shiftDate(next, -1);
  try {
    const meter = await gridMeter(); if (!meter) return Response.json({ ok: false, error: 'No meter found' }, { status: 404, headers });
    const days = await counterDaily(meter.id, first, last), perDay = [...days.entries()].sort().map(([day, kwh]) => ({ day, kwh: Math.round(kwh * 1000) / 1000 }));
    const stored = perDay.reduce((s, d) => s + d.kwh, 0);
    let raw: unknown = undefined;
    if (q.get('raw')) {
      const r = await database().prepare("SELECT code,date(source_timestamp,'+5 hours') day,SUM(numeric_value) total,COUNT(*) n FROM tuya_device_state WHERE device_id=? AND code IN ('add_ele','add_ele_log') AND source_timestamp>=? AND source_timestamp<? GROUP BY code,day ORDER BY code,day")
        .bind(meter.id, new Date(`${first}T00:00:00+05:00`).toISOString(), new Date(`${next}T00:00:00+05:00`).toISOString()).all();
      raw = r.results;
    }
    return Response.json({ ok: true, meter: meter.name, month, storedDays: perDay.length, expectedDays: +last.slice(8), storedTotalKwh: Math.round(stored * 100) / 100, tuyaAppShowed: month === '2026-11' ? 27.83 : undefined, perDay, raw }, { headers });
  } catch (error) { return Response.json({ ok: false, error: String(error) }, { status: 500, headers }); }
}
