import { database } from './jobs';
import { COUNTER_SOURCE as METER_SOURCE } from './device-statistics';

/**
 * Daily kWh read off the Tuya app's Electricity chart for days the Tuya log could not be fetched (request budget used up after the
 * 2026-12-05 service lapse). Bar heights read to about 0.05 kWh; the chart's month total (63.12 kWh for Dec 2026) matched the sum within 0.1.
 * A real figure from the logs replaces these, because the log pull overwrites the row; a seed only ever raises a lower stored value.
 */
export const MANUAL_METER_DAYS: Record<string, number> = {
  '2026-12-05': 9.45,
  '2026-12-06': 3.4,
  '2026-12-07': 0.32,
  '2026-12-08': 1.55,
  '2026-12-09': 4.19,
  '2026-12-10': 7.93,
  '2026-12-11': 8.09,
  '2026-12-12': 2.87,
};

export async function seedMeterDays(meterId: string, days = MANUAL_METER_DAYS) {
  const db = database(),
    statements = Object.entries(days).map(([day, kwh]) =>
      db
        .prepare(
          `INSERT INTO solar_energy_periods (entity_id,period_type,period,solar_kwh,grid_kwh,home_kwh,solar_source,grid_source,covered_hours,partial,report_json) VALUES (?,'day',?,NULL,?,NULL,'missing',?,24,0,NULL)
      ON CONFLICT(entity_id,period_type,period) DO UPDATE SET grid_kwh=excluded.grid_kwh,grid_source=excluded.grid_source,covered_hours=24,partial=0,updated_at=CURRENT_TIMESTAMP
      WHERE solar_energy_periods.grid_kwh IS NULL OR solar_energy_periods.grid_kwh<excluded.grid_kwh`,
        )
        .bind(meterId, day, kwh, METER_SOURCE),
    );
  if (statements.length) await db.batch(statements);
  return statements.length;
}
