import { appDb } from '@/lib/db';

export type LiveReading = { at: string; qpigs: string; data: Record<string, unknown> };
let ready = false;
async function table() {
  if (ready) return;
  await appDb().prepare('CREATE TABLE IF NOT EXISTS live_reading(id INTEGER PRIMARY KEY CHECK (id=1), at TEXT NOT NULL, qpigs TEXT NOT NULL, data TEXT NOT NULL)').run();
  ready = true;
}
// Only the newest reading is kept: one row, one write per push.
export async function saveLiveReading(reading: LiveReading) {
  await table();
  await appDb().prepare('INSERT INTO live_reading(id, at, qpigs, data) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET at=excluded.at, qpigs=excluded.qpigs, data=excluded.data').bind(reading.at, reading.qpigs, JSON.stringify(reading.data)).run();
}
export async function readLiveReading(): Promise<LiveReading | null> {
  await table();
  const row = await appDb().prepare('SELECT at, qpigs, data FROM live_reading WHERE id=1').first() as { at: string; qpigs: string; data: string } | null;
  return row ? { at: row.at, qpigs: row.qpigs, data: JSON.parse(row.data) } : null;
}

// Fast-readings setting (shared by the web app, the phones and the bridge): 0 = off, otherwise seconds between readings.
export const LIVE_INTERVALS = [0, 10, 30, 60] as const;
let settingsReady = false;
export async function readLiveInterval(): Promise<number> {
  if (!settingsReady) { await appDb().prepare('CREATE TABLE IF NOT EXISTS live_settings(id INTEGER PRIMARY KEY CHECK (id=1), interval_sec INTEGER NOT NULL)').run(); settingsReady = true; }
  const row = await appDb().prepare('SELECT interval_sec FROM live_settings WHERE id=1').first() as { interval_sec: number } | null;
  return row && (LIVE_INTERVALS as readonly number[]).includes(row.interval_sec) ? row.interval_sec : 0;
}
export async function saveLiveInterval(seconds: number) {
  if (!(LIVE_INTERVALS as readonly number[]).includes(seconds)) throw new Error('Interval must be 0, 10, 30 or 60');
  await readLiveInterval();
  await appDb().prepare('INSERT INTO live_settings(id, interval_sec) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET interval_sec=excluded.interval_sec').bind(seconds).run();
}
