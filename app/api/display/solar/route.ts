import { createHash, timingSafeEqual } from 'node:crypto';
import { toSnapshot } from '@/lib/energy-flow';
import { env } from '@/lib/env';
import { freshness } from '@/lib/freshness';
import { savedSettings } from '@/lib/settings-store';
import { cachedSnapshot } from '@/lib/solar-store';
import { solarToday } from '@/lib/solar-today';

const headers = { 'cache-control': 'private, no-store' };
const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * The energy picture for a wall display that cannot sign in. The key only reads these numbers:
 * no device, setting, account or history is reachable with it.
 */
export async function GET(request: Request) {
  const key = env.DISPLAY_KEY, given = request.headers.get('x-display-key');
  if (!key || !given || !timingSafeEqual(digest(key), digest(given))) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  try {
    const snapshot = await cachedSnapshot(true, false);
    if (!snapshot) return Response.json({ error: 'No saved solar readings yet' }, { status: 503, headers });
    const stale = freshness(snapshot.updatedAt).stale;
    const read = (metric: string) => snapshot.readings.find(r => r.metric === metric)?.value ?? null;
    const [today, settings] = await Promise.all([
      solarToday(snapshot.device.serial, snapshot.updatedAt).catch(() => null),
      env.OWNER_USER_ID ? savedSettings(env.OWNER_USER_ID).catch(() => null) : null,
    ]);
    const now = toSnapshot(snapshot.readings, snapshot.updatedAt, !stale, null);
    const batteryKnown = read('battery_voltage') !== null && (read('battery_charge_current') !== null || read('battery_discharge_current') !== null);
    return Response.json({
      updatedAt: snapshot.updatedAt,
      stale,
      solarW: read('solar_power'),
      homeW: read('home_power'),
      batteryW: batteryKnown ? now.battery : null,
      batterySoc: read('battery_soc'),
      gridDown: now.gridDown,
      batteryKwh: settings?.capacity ?? null,
      reservePercent: settings?.threshold ?? null,
      today: {
        solarKwh: read('solar_today'),
        homeKwh: today?.homeKwh ?? null,
        gridKwh: today?.gridKwh ?? null,
        chargedKwh: today?.batteryChargeKwh ?? null,
        dischargedKwh: today?.batteryDischargeKwh ?? null,
        peakW: today?.peakSolarW ?? null,
        peakAt: today?.peakSolarAt ?? null,
      },
    }, { headers });
  } catch {
    return Response.json({ error: 'Solar readings are unavailable' }, { status: 503, headers });
  }
}
