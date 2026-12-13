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
