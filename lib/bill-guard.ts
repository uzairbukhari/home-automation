import { database } from './jobs';
import { localDate } from './measurements';
import { gridMeter } from './meter-history';
import { protectedForecast, type ProtectedForecast } from './costs';
import { savedSettings } from './settings-store';
import { billingCycle } from './tariff';

/**
 * This cycle's grid units so far, read with one small query: the grid meter's own daily figure wins,
 * and the provider's figure fills days the meter has none for (the same rule the reports use).
 */
export async function cycleGridKwh(from: string, to: string) {
  const meterId = (await gridMeter().catch(() => null))?.id ?? null;
  const rows = await database()
    .prepare("SELECT entity_id,period,grid_kwh,grid_source FROM solar_energy_periods WHERE period_type='day' AND period>=? AND period<=? AND grid_kwh IS NOT NULL")
    .bind(from, to)
    .all<{ entity_id: string; period: string; grid_kwh: number; grid_source: string }>();
  const days = new Map<string, number>(),
    meter = new Map<string, number>();
  for (const r of rows.results) {
    if (meterId && r.entity_id === meterId && (r.grid_source === 'meter-counter' || r.grid_source === 'device-statistics')) meter.set(r.period, r.grid_kwh);
    else if (r.grid_source.startsWith('provider:')) days.set(r.period, (days.get(r.period) ?? 0) + r.grid_kwh);
  }
  for (const [day, kwh] of meter) days.set(day, kwh);
  return days.size ? [...days.values()].reduce((a, b) => a + b, 0) : null;
}

/** The forecast for the cycle that contains today, from the owner's billing day. */
export async function billGuard(userId: string, today = localDate()): Promise<ProtectedForecast | null> {
  // Alerts are checked every 5 minutes; units change slowly, so one read per half hour is plenty and keeps database reads low.
  const cached = cache.get(userId + today);
  if (cached && Date.now() - cached.at < 30 * 60_000) return cached.value;
  const settings = await savedSettings(userId),
    from = billingCycle(today, settings.billingDay),
    value = protectedForecast(await cycleGridKwh(from, today), from, today);
  cache.set(userId + today, { at: Date.now(), value });
  return value;
}
const cache = new Map<string, { at: number; value: ProtectedForecast | null }>();
