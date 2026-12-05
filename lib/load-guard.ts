import { database } from './jobs';
import { cachedSnapshot } from './solar-store';
import { appAlertStatement, ensureAppAlerts } from './app-alerts';
import { gridModeStatus, startGridMode, stopGridMode, writesEnabled, type ControlProvider } from './inverter-settings';

/**
 * Heavy-load guard: with little or no solar, a big load (geyser + oven) would pull several kW out of the battery.
 * When that happens the inverter is switched to Grid first (reusing "Run home on grid"), and back to Battery first
 * once the load has stayed low for a while, or solar can carry the house again.
 */
export type LoadGuardConfig = { enabled: boolean; loadW: number; solarBelowW: number; holdMinutes: number };
export type LoadGuardState = LoadGuardConfig & { active: boolean; since: string | null; lowSince: string | null; lastReason: string | null };
export const DEFAULTS: LoadGuardConfig = { enabled: false, loadW: 1500, solarBelowW: 300, holdMinutes: 10 };
const MAX_AGE_MS = 10 * 60_000;
let ready = false;
async function ensure() {
  if (ready) return;
  await database().prepare('CREATE TABLE IF NOT EXISTS load_guard(id INTEGER PRIMARY KEY CHECK (id=1), enabled INTEGER NOT NULL DEFAULT 0, load_w INTEGER NOT NULL, solar_below_w INTEGER NOT NULL, hold_minutes INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 0, since TEXT, low_since TEXT, last_reason TEXT, user_id TEXT NOT NULL)').run();
  ready = true;
}
type Row = { enabled: number; load_w: number; solar_below_w: number; hold_minutes: number; active: number; since: string | null; low_since: string | null; last_reason: string | null; user_id: string };
const read = () => database().prepare('SELECT * FROM load_guard WHERE id=1').first<Row>();
const view = (r: Row | null): LoadGuardState => r ? { enabled: !!r.enabled, loadW: r.load_w, solarBelowW: r.solar_below_w, holdMinutes: r.hold_minutes, active: !!r.active, since: r.since, lowSince: r.low_since, lastReason: r.last_reason } : { ...DEFAULTS, active: false, since: null, lowSince: null, lastReason: null };

export async function loadGuardStatus() { await ensure(); return view(await read()); }

export function validateGuard(input: unknown): LoadGuardConfig {
  const c = input as Partial<LoadGuardConfig> | null, int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
  if (!c || typeof c.enabled !== 'boolean' || !int(c.loadW, 500, 10000) || !int(c.solarBelowW, 0, 5000) || !int(c.holdMinutes, 5, 120)) throw new Error('Choose a load of 500–10000 W, solar below 0–5000 W and a hold of 5–120 minutes.');
  return { enabled: c.enabled, loadW: c.loadW!, solarBelowW: c.solarBelowW!, holdMinutes: c.holdMinutes! };
}

export async function saveLoadGuard(userId: string, config: LoadGuardConfig) {
  await ensure();
  await database().prepare('INSERT INTO load_guard(id,enabled,load_w,solar_below_w,hold_minutes,user_id) VALUES (1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,load_w=excluded.load_w,solar_below_w=excluded.solar_below_w,hold_minutes=excluded.hold_minutes,user_id=excluded.user_id').bind(config.enabled ? 1 : 0, config.loadW, config.solarBelowW, config.holdMinutes, userId).run();
  return loadGuardStatus();
}

/** Pure decision, so it can be tested without a database or inverter. */
export function decide(s: { active: boolean; lowSince: string | null }, c: LoadGuardConfig, solarW: number, homeW: number, now: Date): { action: 'start' | 'stop' | 'none'; lowSince: string | null; reason: string } {
  if (!s.active) return homeW > c.loadW && solarW < c.solarBelowW ? { action: 'start', lowSince: null, reason: `Load ${Math.round(homeW)} W with solar at ${Math.round(solarW)} W` } : { action: 'none', lowSince: null, reason: 'Watching' };
  if (solarW >= c.loadW) return { action: 'stop', lowSince: null, reason: 'Solar can carry the load again' };
  const calm = homeW < c.loadW * 0.7;
  if (!calm) return { action: 'none', lowSince: null, reason: 'Heavy load still on' };
  const since = s.lowSince ?? now.toISOString();
  return now.getTime() - Date.parse(since) >= c.holdMinutes * 60_000 ? { action: 'stop', lowSince: since, reason: 'Load has stayed low' } : { action: 'none', lowSince: since, reason: 'Load is low; waiting before switching back' };
}

/** Called each collection run. One small row read while disabled. */
export async function processLoadGuard(now = new Date(), provider?: ControlProvider) {
  await ensure();
  const row = await read();
  if (!row || (!row.enabled && !row.active)) return { status: 'off' as const };
  if (!writesEnabled()) return { status: 'disabled' as const };
  const cfg = view(row), db = database();
  const snap = await cachedSnapshot(true, false), fresh = (m: string) => { const r = snap?.readings.find(x => x.metric === m); return r && r.quality === 'good' && typeof r.value === 'number' && Date.now() - Date.parse(r.sourceTimestamp) <= MAX_AGE_MS ? r.value : null; };
  const solar = fresh('solar_power'), home = fresh('home_power');
  if (solar === null || home === null) return { status: 'no_data' as const };
  const grid = await gridModeStatus();
  let active = cfg.active;
  if (active && !grid.active) { active = false; await db.prepare('UPDATE load_guard SET active=0,since=NULL,low_since=NULL,last_reason=? WHERE id=1').bind('Grid mode was ended by you').run(); }
  if (!active && grid.active) return { status: 'manual_grid_mode' as const };
  if (!cfg.enabled && active) { const r = await stopGridMode(provider, 'user'); if (r.status !== 'failed') await db.prepare('UPDATE load_guard SET active=0,since=NULL,low_since=NULL,last_reason=? WHERE id=1').bind('Guard turned off').run(); return { status: 'released' as const }; }
  const d = decide({ active, lowSince: cfg.lowSince }, cfg, solar, home, now);
  if (d.action === 'start') {
    const r = await startGridMode(row.user_id, null, provider);
    if (r.status === 'failed') { await db.prepare('UPDATE load_guard SET last_reason=? WHERE id=1').bind('Could not switch to grid: ' + (r.detail ?? 'inverter did not confirm')).run(); return { status: 'failed' as const }; }
    await db.prepare('UPDATE load_guard SET active=1,since=?,low_since=NULL,last_reason=? WHERE id=1').bind(now.toISOString(), d.reason).run();
    await notify(row.user_id, 'Heavy load: running on grid', `${d.reason}. Battery is protected until the load drops.`);
    return { status: 'started' as const };
  }
  if (d.action === 'stop') {
    const r = await stopGridMode(provider, 'user');
    if (r.status === 'failed') return { status: 'failed' as const };
    await db.prepare('UPDATE load_guard SET active=0,since=NULL,low_since=NULL,last_reason=? WHERE id=1').bind(d.reason, ).run();
    await notify(row.user_id, 'Back on battery', d.reason + '.');
    return { status: 'released' as const };
  }
  if (active) await db.prepare('UPDATE load_guard SET low_since=?,last_reason=? WHERE id=1').bind(d.lowSince, d.reason).run();
  return { status: 'idle' as const };
}
async function notify(userId: string, title: string, body: string) {
  try { await ensureAppAlerts(); await appAlertStatement(userId, { eventId: `load-guard-${Date.now()}`, title, body, url: '/settings?category=inverter' }, new Date().toISOString()).run(); } catch { /* the guard still worked */ }
}
