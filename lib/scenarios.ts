import { database } from './jobs';
import { cachedSnapshot } from './solar-store';
import { cachedDevices } from './tuya-store';
import { executeCommand } from './commands';
import { appAlertStatement, ensureAppAlerts } from './app-alerts';
import { localTime, localDate } from './measurements';
import { gridModeStatus, lastKnownMode, setSourceMode, startGridMode, stopGridMode, writesEnabled, type ControlProvider, type SourceMode } from './inverter-settings';
import type { TuyaDashboardDevice } from './providers/tuya';

/**
 * Scenarios: "When X, do Y, then Z". Evaluated by every collection run (every 5 minutes).
 * Heavy-load, battery-low and cloudy-day scenarios only act on fresh readings. Grid wins over battery when
 * several scenarios want different sources, because the point is to protect the battery.
 */
export type Plug = { deviceId: string; code: string };
export type When =
  | { kind: 'heavy_load'; loadW: number; solarBelowW: number }
  | { kind: 'battery_low'; soc: number; resumeSoc: number }
  | { kind: 'grid_fail' }
  | { kind: 'time'; start: string; end: string; days: number[] }
  | { kind: 'cloudy'; solarBelowW: number; socBelow: number; from: string; to: string }
  | { kind: 'surplus'; surplusW: number; socAbove: number; from: string; to: string }
  | { kind: 'away' };
export type Do = { kind: 'grid' | 'battery' | 'plugs_off' | 'plugs_on' | 'notify'; plugs?: Plug[] };
export type Then = { kind: 'clear'; holdMinutes: number } | { kind: 'after'; minutes: number } | { kind: 'leave' };
export type Scenario = { id: string; name: string; enabled: boolean; when: When; do: Do; then: Then; notify: boolean; preset?: string };
export type ScenarioState = { active: boolean; since: string | null; clearSince: string | null; prevMode: SourceMode | null; away: boolean; waitClear: boolean; reason: string | null; lastChange: string | null };
export const NEW_STATE: ScenarioState = { active: false, since: null, clearSince: null, prevMode: null, away: false, waitClear: false, reason: null, lastChange: null };

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const bad = (m: string): never => { throw new Error(m); };

export function validateScenario(input: unknown, devices: TuyaDashboardDevice[]): Scenario {
  const r = input as Partial<Scenario> | null;
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^[-\w]{1,80}$/.test(r.id) || typeof r.name !== 'string' || !r.name.trim() || r.name.length > 80 || typeof r.enabled !== 'boolean') return bad('Choose a name and valid settings.');
  const w = r.when as When | undefined, d = r.do as Do | undefined, t = r.then as Then | undefined;
  let when: When;
  switch (w?.kind) {
    case 'heavy_load': if (!int(w.loadW, 500, 10000) || !int(w.solarBelowW, 0, 5000)) return bad('Choose a load of 500–10000 W and solar of 0–5000 W.'); when = { kind: w.kind, loadW: w.loadW, solarBelowW: w.solarBelowW }; break;
    case 'battery_low': if (!int(w.soc, 5, 90) || !int(w.resumeSoc, 10, 100) || w.resumeSoc <= w.soc) return bad('Choose a battery level and a higher level to resume at.'); when = { kind: w.kind, soc: w.soc, resumeSoc: w.resumeSoc }; break;
    case 'grid_fail': when = { kind: 'grid_fail' }; break;
    case 'time': if (!hhmm.test(w.start) || !hhmm.test(w.end) || w.start === w.end || !Array.isArray(w.days) || !w.days.length || w.days.some(x => !int(x, 0, 6))) return bad('Choose a time window and weekdays.'); when = { kind: w.kind, start: w.start, end: w.end, days: [...new Set(w.days)] }; break;
    case 'cloudy': if (!int(w.solarBelowW, 0, 5000) || !int(w.socBelow, 5, 100) || !hhmm.test(w.from) || !hhmm.test(w.to) || w.from === w.to) return bad('Choose a solar level, battery level and time window.'); when = { kind: w.kind, solarBelowW: w.solarBelowW, socBelow: w.socBelow, from: w.from, to: w.to }; break;
    case 'surplus': if (!int(w.surplusW, 300, 5000) || !int(w.socAbove, 20, 100) || !hhmm.test(w.from) || !hhmm.test(w.to) || w.from === w.to) return bad('Choose spare solar of 300–5000 W, a battery level and a time window.'); when = { kind: w.kind, surplusW: w.surplusW, socAbove: w.socAbove, from: w.from, to: w.to }; break;
    case 'away': when = { kind: 'away' }; break;
    default: return bad('Choose when it should happen.');
  }
  if (!d || !['grid', 'battery', 'plugs_off', 'plugs_on', 'notify'].includes(d.kind)) return bad('Choose what it should do.');
  let plugs: Plug[] | undefined;
  if (d.kind === 'plugs_off' || d.kind === 'plugs_on') {
    if (!Array.isArray(d.plugs) || !d.plugs.length || d.plugs.length > 12) return bad('Choose 1–12 plugs.');
    plugs = d.plugs.map(p => { const cap = devices.find(x => x.id === p.deviceId)?.capabilities.find(c => c.code === p.code && c.writable && c.type === 'Boolean'); if (!cap) return bad('One of the plugs cannot be switched.'); return { deviceId: p.deviceId, code: p.code }; });
  }
  let then: Then;
  if (t?.kind === 'clear') { if (!int(t.holdMinutes, 0, 120)) return bad('Choose 0–120 minutes.'); then = { kind: 'clear', holdMinutes: t.holdMinutes }; }
  else if (t?.kind === 'after') { if (!int(t.minutes, 5, 1440)) return bad('Choose between 5 minutes and 24 hours.'); then = { kind: 'after', minutes: t.minutes }; }
  else if (t?.kind === 'leave') then = { kind: 'leave' };
  else return bad('Choose what happens afterwards.');
  if (d.kind === 'notify' && then.kind !== 'leave') then = { kind: 'leave' };
  return { id: r.id, name: r.name.trim(), enabled: r.enabled, when, do: { kind: d.kind, plugs }, then, notify: r.notify !== false, preset: typeof r.preset === 'string' ? r.preset.slice(0, 40) : undefined };
}

// ---------- storage ----------
let ready: unknown;
async function ensure() {
  const db = database(); if (ready === db) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS scenarios(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, config TEXT NOT NULL, updated_at TEXT NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS scenario_state(id TEXT PRIMARY KEY, data TEXT NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS scenario_events(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, scenario_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, message TEXT NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS scenario_runtime(id INTEGER PRIMARY KEY CHECK (id=1), manual TEXT, grid_by TEXT)').run();
  ready = db;
}
type Row = { id: string; user_id: string; config: string; data: string | null };
const parse = (r: Row) => ({ scenario: JSON.parse(r.config) as Scenario, state: { ...NEW_STATE, ...(r.data ? JSON.parse(r.data) : {}) } as ScenarioState, userId: r.user_id });
const loadAll = async () => (await database().prepare('SELECT s.id,s.user_id,s.config,t.data FROM scenarios s LEFT JOIN scenario_state t ON s.id=t.id ORDER BY s.updated_at').all<Row>()).results.map(parse);
const runtime = async () => (await database().prepare('SELECT manual,grid_by FROM scenario_runtime WHERE id=1').first<{ manual: string | null; grid_by: string | null }>()) ?? { manual: null, grid_by: null };
const saveRuntime = (manual: string | null, gridBy: string | null) => database().prepare('INSERT INTO scenario_runtime(id,manual,grid_by) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET manual=excluded.manual,grid_by=excluded.grid_by').bind(manual, gridBy).run();
const saveState = (id: string, s: ScenarioState) => database().prepare('INSERT INTO scenario_state(id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id, JSON.stringify(s)).run();

export type ManualMode = 'auto' | 'battery' | 'grid';
export async function scenarioSnapshot() {
  await ensure();
  const [items, rt, grid, last] = await Promise.all([loadAll(), runtime(), gridModeStatus(), lastKnownMode()]);
  const active = items.filter(i => i.state.active && i.scenario.do.kind !== 'notify');
  const by = rt.manual ? 'you' : rt.grid_by ? items.find(i => i.scenario.id === rt.grid_by)?.scenario.name ?? null : null;
  const mode: SourceMode | null = grid.active ? 'grid' : last.mode;
  return {
    writesEnabled: writesEnabled(),
    manual: (rt.manual ?? 'auto') as ManualMode,
    mode, modeAt: last.at, gridSince: grid.active ? grid.startedAt : null, gridBy: grid.active ? (by ?? 'you') : null,
    scenarios: items.map(i => ({ ...i.scenario, state: i.state, status: statusOf(i.scenario, i.state, rt.manual !== null) })),
    activeCount: active.length,
  };
}
function statusOf(s: Scenario, st: ScenarioState, paused: boolean): 'off' | 'paused' | 'acting' | 'watching' | 'sleeping' {
  if (!s.enabled) return 'off';
  if (paused && ['grid', 'battery'].includes(s.do.kind)) return 'paused';
  if (st.active) return 'acting';
  return s.when.kind === 'time' || s.when.kind === 'cloudy' || s.when.kind === 'surplus' ? 'sleeping' : 'watching';
}

export async function saveScenario(userId: string, scenario: Scenario) {
  await ensure();
  const db = database();
  await db.prepare('INSERT INTO scenarios(id,user_id,config,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config,updated_at=excluded.updated_at').bind(scenario.id, userId, JSON.stringify(scenario), new Date().toISOString()).run();
  if (!scenario.enabled) { const row = (await loadAll()).find(i => i.scenario.id === scenario.id); if (row?.state.active) await release(row, new Date(), 'Turned off'); }
}
export async function deleteScenario(id: string) {
  await ensure();
  const row = (await loadAll()).find(i => i.scenario.id === id);
  if (row?.state.active) await release(row, new Date(), 'Deleted').catch(() => undefined);
  await database().batch([database().prepare('DELETE FROM scenarios WHERE id=?').bind(id), database().prepare('DELETE FROM scenario_state WHERE id=?').bind(id)]);
}
export async function setAway(id: string, on: boolean) {
  await ensure();
  const row = (await loadAll()).find(i => i.scenario.id === id && i.scenario.when.kind === 'away');
  if (!row) throw new Error('Not an away scenario');
  row.state.away = on; await saveState(id, row.state);
}

/** The dashboard's Auto / Battery first / Grid first switch. Battery or Grid pause scenarios that change the source. */
export async function setManualMode(userId: string, mode: ManualMode, provider?: ControlProvider) {
  await ensure();
  const rt = await runtime();
  if (mode === 'auto') { if (rt.manual === 'grid') await stopGridMode(provider, 'user'); await saveRuntime(null, null); return { status: 'ok' as const }; }
  if (mode === 'grid') { const r = await startGridMode(userId, null, provider); if (r.status === 'failed') return { status: 'failed' as const, detail: r.detail }; await saveRuntime('grid', null); return { status: r.status }; }
  if ((await gridModeStatus()).active) await stopGridMode(provider, 'user');
  const last = await lastKnownMode();
  if (last.mode !== 'battery') { const r = await setSourceMode('battery', 'user', provider); if (r.status === 'failed') return { status: 'failed' as const, detail: r.detail }; }
  await saveRuntime('battery', null);
  return { status: 'ok' as const };
}

// ---------- decisions (pure, tested) ----------
export type Readings = { solarW: number | null; homeW: number | null; soc: number | null; gridV: number | null };
export function whenMatches(w: When, r: Readings, active: boolean, away: boolean, now: Date): boolean | null {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const inWindow = (a: string, b: string) => { const n = minutes(localTime(now.toISOString())); return minutes(a) < minutes(b) ? n >= minutes(a) && n < minutes(b) : n >= minutes(a) || n < minutes(b); };
  switch (w.kind) {
    case 'heavy_load': if (r.solarW === null || r.homeW === null) return null; return active ? r.homeW >= w.loadW * 0.7 && r.solarW < w.loadW : r.homeW > w.loadW && r.solarW < w.solarBelowW;
    case 'battery_low': if (r.soc === null) return null; return active ? r.soc < w.resumeSoc : r.soc <= w.soc;
    case 'grid_fail': if (r.gridV === null) return null; return r.gridV < 120;
    case 'time': { const day = new Date(localDate(now) + 'T12:00:00Z').getUTCDay(); return inWindow(w.start, w.end) && w.days.includes(day); }
    case 'cloudy': if (r.solarW === null || r.soc === null) return null; return inWindow(w.from, w.to) && r.solarW < w.solarBelowW && r.soc < w.socBelow;
    // Spare solar: more is coming in than the home uses and the battery is already well charged. Once on, it holds until the surplus halves or the battery drops 5 points, so a passing cloud does not flip it.
    case 'surplus': { if (r.solarW === null || r.homeW === null || r.soc === null) return null; const spare = r.solarW - r.homeW; return inWindow(w.from, w.to) && (active ? spare >= w.surplusW * 0.5 && r.soc >= w.socAbove - 5 : spare >= w.surplusW && r.soc >= w.socAbove); }
    case 'away': return away;
  }
}
export function surplusNote(w: When, r: Readings): string | undefined {
  if (w.kind !== 'surplus' || r.solarW === null || r.homeW === null || r.soc === null) return undefined;
  return `${Math.round((r.solarW - r.homeW) / 100) / 10} kW of spare solar and the battery is at ${Math.round(r.soc)}%. Good time to run the geyser, washing machine or pump`;
}
/** Decides whether an active scenario should undo itself now. Returns the new clearSince. */
export function releaseDecision(s: Scenario, st: ScenarioState, stillMatches: boolean | null, now: Date): { release: boolean; clearSince: string | null } {
  if (s.then.kind === 'after') return { release: !!st.since && +now - Date.parse(st.since) >= s.then.minutes * 60_000, clearSince: null };
  if (stillMatches === null || stillMatches) return { release: false, clearSince: null };
  if (s.then.kind === 'leave') return { release: true, clearSince: null };
  const since = st.clearSince ?? now.toISOString(), hold = s.then.holdMinutes * 60_000;
  return { release: +now - Date.parse(since) >= hold, clearSince: since };
}

// ---------- engine ----------
type Item = ReturnType<typeof parse>;
async function notify(userId: string, title: string, body: string) {
  try { await ensureAppAlerts(); await appAlertStatement(userId, { eventId: `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title, body, url: '/automations' }, new Date().toISOString()).run(); } catch { /* the action still happened */ }
}
async function plugs(list: Plug[], on: boolean, devices: TuyaDashboardDevice[]) {
  const db = database(), overrides = (await db.prepare('SELECT device_id,code FROM channel_overrides WHERE until>?').bind(new Date().toISOString()).all<{ device_id: string; code: string }>()).results;
  let done = 0; const skipped: string[] = [];
  for (const p of list) {
    const name = devices.find(d => d.id === p.deviceId)?.name ?? 'Plug';
    if (overrides.some(o => o.device_id === p.deviceId && o.code === p.code)) { skipped.push(name + ' (you switched it by hand)'); continue; }
    try { const r = await executeCommand(p.deviceId, p.code, on, { origin: 'automation', devices }); if (r.status === 'failed') skipped.push(name); else done++; } catch { skipped.push(name); }
  }
  return { done, skipped };
}
async function activate(item: Item, now: Date, rt: { gridBy: string | null }, provider?: ControlProvider, detail?: string) {
  const { scenario: s, state: st } = item; let note = 'Started';
  st.prevMode = (await lastKnownMode()).mode;
  if (s.do.kind === 'grid') { const r = await startGridMode(item.userId, null, provider); if (r.status === 'failed') { st.reason = 'Could not switch to grid: ' + (r.detail ?? 'the inverter did not confirm'); await logEvent(item, 'failed', st.reason, now); return false; } if (r.status !== 'extended') rt.gridBy = s.id; note = 'Switched to Grid first'; }
  else if (s.do.kind === 'battery') { if ((await gridModeStatus()).active) await stopGridMode(provider, 'user'); else if (st.prevMode !== 'battery') { const r = await setSourceMode('battery', 'scenario', provider); if (r.status === 'failed') { st.reason = 'Could not switch to battery: ' + (r.detail ?? 'the inverter did not confirm'); await logEvent(item, 'failed', st.reason, now); return false; } } note = 'Switched to Battery first'; }
  else if (s.do.kind === 'plugs_off' || s.do.kind === 'plugs_on') { const r = await plugs(s.do.plugs ?? [], s.do.kind === 'plugs_on', await cachedDevices(true)); if (!r.done && r.skipped.length) { st.reason = 'Could not switch: ' + r.skipped.join(', '); await logEvent(item, 'failed', st.reason, now); return false; } note = `${s.do.kind === 'plugs_on' ? 'Turned on' : 'Turned off'} ${r.done} plug${r.done === 1 ? '' : 's'}` + (r.skipped.length ? `. Skipped ${r.skipped.join(', ')}` : ''); }
  else note = detail ?? 'Triggered';
  st.active = true; st.since = now.toISOString(); st.clearSince = null; st.reason = note; st.lastChange = now.toISOString();
  await logEvent(item, 'started', note, now);
  if (s.notify) await notify(item.userId, `${s.name}: started`, note + '.');
  return true;
}
async function release(item: Item, now: Date, why: string, provider?: ControlProvider) {
  const { scenario: s, state: st } = item; let note = why;
  const rt = await runtime();
  if (s.do.kind === 'grid') {
    const others = (await loadAll()).some(o => o.scenario.id !== s.id && o.state.active && o.scenario.do.kind === 'grid');
    if (!others && rt.grid_by === s.id && (await gridModeStatus()).active) { const r = await stopGridMode(provider, 'user'); if (r.status === 'failed') { st.reason = 'Could not switch back, will retry'; await logEvent(item, 'failed', st.reason, now); return false; } await saveRuntime(rt.manual, null); note = why + '. Back on Battery first'; }
  } else if (s.do.kind === 'battery' && st.prevMode === 'grid') { const r = await setSourceMode('grid', 'scenario', provider); if (r.status === 'failed') { st.reason = 'Could not switch back, will retry'; await logEvent(item, 'failed', st.reason, now); return false; } note = why + '. Back on Grid first'; }
  else if (s.do.kind === 'plugs_off' || s.do.kind === 'plugs_on') { const r = await plugs(s.do.plugs ?? [], s.do.kind === 'plugs_off', await cachedDevices(true)); note = why + `. ${s.do.kind === 'plugs_off' ? 'Turned back on' : 'Turned off again'} ${r.done} plug${r.done === 1 ? '' : 's'}`; }
  st.active = false; st.since = null; st.clearSince = null; st.waitClear = s.then.kind === 'after'; st.reason = note; st.lastChange = now.toISOString();
  await saveState(s.id, st);
  await logEvent(item, 'finished', note, now);
  if (s.notify && s.do.kind !== 'notify') await notify(item.userId, `${s.name}: finished`, note + '.');
  return true;
}

export type EventKind = 'started' | 'finished' | 'failed';
async function logEvent(item: Item, kind: EventKind, message: string, now = new Date()) {
  try { await database().prepare('INSERT INTO scenario_events(at,scenario_id,name,kind,message) VALUES (?,?,?,?,?)').bind(now.toISOString(), item.scenario.id, item.scenario.name, kind, message).run(); } catch { /* history only */ }
}
const MAX_AGE_MS = 10 * 60_000;
/** Called from every collection run. While there are no scenarios this is one tiny read. */
export async function processScenarios(now = new Date(), provider?: ControlProvider) {
  await ensure();
  const items = await loadAll();
  if (!items.some(i => i.scenario.enabled || i.state.active)) return { status: 'none' as const };
  const rtRow = await runtime(), rt = { gridBy: rtRow.grid_by };
  const sourceAffecting = (i: Item) => i.scenario.do.kind === 'grid' || i.scenario.do.kind === 'battery';
  const snap = await cachedSnapshot(true, false);
  const fresh = (m: string) => { const r = snap?.readings.find(x => x.metric === m); return r && r.quality === 'good' && typeof r.value === 'number' && now.getTime() - Date.parse(r.sourceTimestamp) <= MAX_AGE_MS ? r.value : null; };
  const readings: Readings = { solarW: fresh('solar_power'), homeW: fresh('home_power'), soc: fresh('battery_soc'), gridV: fresh('grid_voltage') };
  let acted = 0;
  const writesOk = writesEnabled();
  // Releases first so a clear and a new trigger in the same run settle in a stable order.
  for (const item of items) {
    const { scenario: s, state: st } = item;
    if (!st.active) continue;
    if (!s.enabled) { await release(item, now, 'Turned off', provider); acted++; continue; }
    if (rtRow.manual && sourceAffecting(item)) continue;
    const match = whenMatches(s.when, readings, true, st.away, now), d = releaseDecision(s, st, match, now);
    if (d.release) { if (!writesOk && sourceAffecting(item)) continue; if (await release(item, now, s.then.kind === 'after' ? 'Time is up' : 'Conditions cleared', provider)) acted++; else await saveState(s.id, st); }
    else if (d.clearSince !== st.clearSince) { st.clearSince = d.clearSince; st.reason = d.clearSince ? 'Conditions cleared, waiting before undoing' : 'Still happening'; await saveState(s.id, st); }
  }
  for (const item of items) {
    const { scenario: s, state: st } = item;
    if (!s.enabled || st.active) continue;
    if (rtRow.manual && sourceAffecting(item)) { continue; }
    if (sourceAffecting(item) && !writesOk) continue;
    const match = whenMatches(s.when, readings, false, st.away, now);
    if (st.waitClear) { if (match === false) { st.waitClear = false; await saveState(s.id, st); } continue; }
    if (!match) continue;
    // Only one source scenario at a time asks for grid; a manual grid mode started by the owner is left alone.
    if (s.do.kind === 'grid' && (await gridModeStatus()).active && !rt.gridBy && !items.some(o => o.state.active && o.scenario.do.kind === 'grid')) { st.reason = 'Grid mode already on'; await saveState(s.id, st); continue; }
    if (await activate(item, now, rt, provider, surplusNote(s.when, readings))) acted++;
    await saveState(s.id, st);
  }
  if (rt.gridBy !== rtRow.grid_by) await saveRuntime(rtRow.manual, rt.gridBy);
  return { status: 'ok' as const, acted };
}
