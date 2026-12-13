import type { LiveReading } from '@/lib/live-reading';
import type { Reading } from '@/lib/providers/types';

// Maps the bridge's inverter values onto the DessMonitor reading names the app already uses.
const MAP: Record<string, string> = {
  solar_power: 'pvPower', home_power: 'outputActivePower', battery_soc: 'batteryCapacity', battery_voltage: 'batteryVoltage',
  battery_charge_current: 'batteryChargeCurrent', battery_discharge_current: 'batteryDischargeCurrent', pv_voltage: 'pvVoltage', pv_current: 'pvCurrent',
  grid_voltage: 'gridVoltage', grid_frequency: 'gridFrequency', output_voltage: 'outputVoltage', output_frequency: 'outputFrequency',
  output_apparent_power: 'outputApparentPower', output_load: 'loadPercent',
};
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null;

/** Returns the snapshot's readings with newer bridge values on top, or null when the bridge reading is old (older than 150 s) or not newer. */
export function overlayLive(snapshot: { readings: Reading[]; updatedAt: string }, live: LiveReading | null, now = Date.now()) {
  if (!live) return null;
  const at = Date.parse(live.at);
  if (!Number.isFinite(at) || now - at > 150_000 || at <= Date.parse(snapshot.updatedAt)) return null;
  const readings = snapshot.readings.map(r => {
    const key = MAP[r.metric], value = key ? num(live.data[key]) : null;
    return value === null ? r : { ...r, value, sourceTimestamp: live.at, quality: 'good' as const };
  });
  return { readings, updatedAt: live.at };
}
