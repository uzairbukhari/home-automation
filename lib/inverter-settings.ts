import { database } from '@/lib/jobs';
import { env } from '@/lib/env';
import { appAlertStatement, ensureAppAlerts } from '@/lib/app-alerts';
import type { ControlField } from '@/lib/providers/dessmonitor';

// Inverter settings through the DessMonitor control API (queryDeviceCtrlField / queryDeviceCtrlValue / ctrlDevice).
// Only settings on the allow-list below are shown with their plain-English text; only the "safe" and "care" ones can be changed,
// and only when INVERTER_WRITES_ENABLED=true is set. Every change is written to inverter_changes and read back from the inverter.

export type Level = 'safe' | 'care' | 'view' | 'installer';
export type Group = 'power' | 'charging' | 'battery';
type Definition = {
  id: string; tech: string; label: string; group: Group; level: Level; help: string; warning: string;
  // DessMonitor option label -> text shown to people. Option keys always come from the live field list.
  friendly?: Record<string, string>; optionHelp?: Record<string, string>; kind?: 'current' | 'volts' | 'time';
};

export const DEFINITIONS: Definition[] = [
  { id: 'work_modle', tech: 'WorkModel', label: 'Power source order', group: 'power', level: 'care',
    help: 'Where your home takes power from when the sun is not enough: the battery or the grid.',
    warning: 'Battery first uses about one battery cycle a day (warranty: 3,000 cycles) and can leave less charge for a night-time power cut.',
    friendly: { SBU: 'Battery first', SUB: 'Grid first' },
    optionHelp: { SBU: 'Sun, then battery, then grid. Lowest bill.', SUB: 'Sun, then grid. The battery is kept for power cuts.' } },
  { id: 'mains_input_range', tech: 'Mains input range', label: 'Grid voltage tolerance', group: 'power', level: 'view',
    help: 'How picky the inverter is about grid voltage before it stops using the grid.',
    warning: 'Narrow on an unstable grid makes the inverter jump to battery often.',
    friendly: { APL: 'Wide', UPS: 'Narrow' }, optionHelp: { APL: 'Accepts a rougher grid, for home appliances.', UPS: 'Switches to battery faster, for computers.' } },
  { id: 'maximum_total_charging', tech: 'Max. Charging Current', label: 'Battery charging speed', group: 'charging', level: 'care', kind: 'current',
    help: 'The most current the battery may take from sun and grid together.',
    warning: "Above your battery's rated charge current it heats up and wears out sooner. The app will not offer higher values." },
  { id: 'main_maximum_charging', tech: 'Max. AC Charging Current', label: 'Charging speed from grid', group: 'charging', level: 'safe', kind: 'current',
    help: 'The most current the grid may push into the battery. Higher fills it faster.',
    warning: 'More grid charging means a higher electricity bill. It cannot be fully switched off on this model.' },
  { id: 'battery_type', tech: 'Battery type', label: 'Battery type', group: 'battery', level: 'installer',
    help: 'Tells the inverter which kind of battery it has, so it uses the right charging voltages.',
    warning: 'The wrong type can overcharge or undercharge the battery. Only your installer should change it.',
    friendly: { AGM: 'Sealed lead-acid (AGM)', FLD: 'Flooded lead-acid (FLD)', USER: 'Custom' } },
  { id: 'bms_control_function', tech: 'BMS communication', label: 'Battery talks to inverter', group: 'battery', level: 'installer',
    help: "Whether the inverter listens to the battery's own management system over a cable.",
    warning: 'Turning it on without the cable connected can stop charging or raise alarms.', friendly: { open: 'On', close: 'Off' } },
  { id: 'strong_charge_voltage', tech: 'Strong (bulk) charge voltage', label: 'Full-charge voltage', group: 'battery', level: 'installer', kind: 'volts',
    help: 'The voltage the battery is charged up to during main charging.',
    warning: 'Too high damages the battery; too low and it never fills. DessMonitor gives no safe range, so the app does not change it.' },
  { id: 'floating_charge_voltage', tech: 'Floating charge voltage', label: 'Keep-full voltage', group: 'battery', level: 'installer', kind: 'volts',
    help: 'The gentle voltage used to hold the battery full once charged.', warning: 'A wrong value slowly damages the battery over weeks.' },
  { id: 'Low_electric_voltage', tech: 'Low electric lock voltage', label: 'Stop using battery at', group: 'battery', level: 'installer', kind: 'volts',
    help: 'The battery voltage at which the inverter stops drawing from it to protect it.',
    warning: 'Too low and the battery is drained too deep and damaged; too high and you get less usable backup.' },
];
const byId = new Map(DEFINITIONS.map(d => [d.id, d]));

export type Source = ControlProvider;
export interface ControlProvider {
  getControlFields(): Promise<ControlField[]>;
  getControlValue(id: string): Promise<string | null>;
  setControlValue(id: string, val: string): Promise<{ status: number; reply: string | null }>;
}
async function defaultProvider(): Promise<ControlProvider> { const { DessMonitorProvider } = await import('@/lib/providers/dessmonitor'); return new DessMonitorProvider(); }

export class InverterSettingError extends Error { constructor(public code: 'writes_disabled' | 'not_editable' | 'invalid' | 'conflict' | 'rate_limited' | 'unavailable', message: string, public status = 400) { super(message); } }

const config = () => env as unknown as Record<string, string | undefined>;
export const writesEnabled = () => config().INVERTER_WRITES_ENABLED === 'true';
/** The battery's maximum charge current. Until the owner sets it, the two charging-speed settings stay view-only. */
export const maxCurrent = () => { const value = Number(config().INVERTER_MAX_CHARGE_A); return Number.isFinite(value) && value > 0 ? value : null; };
const numeric = (value: string) => { const n = Number.parseFloat(value); return Number.isFinite(n) ? n : null; };
const RATE_LIMIT_PER_HOUR = 10;

export type SettingOption = { key: string; label: string; note?: string; allowed: boolean };
export type SettingView = {
  id: string; tech: string; label: string; group: Group; level: Level; help: string; warning: string; unit?: string;
  value: string | null; display: string; key: string | null; options: SettingOption[]; editable: boolean; reason?: string;
};

/** Finds which option a raw read value means: DessMonitor may return the key, the label, or a number in either form. */
export function matchOption(field: ControlField, raw: string | null) {
  if (raw === null || !field.item) return undefined;
  const text = raw.trim().toLowerCase(), number = numeric(raw);
  return field.item.find(i => i.key.toLowerCase() === text) ?? field.item.find(i => i.val.trim().toLowerCase() === text)
    ?? (number === null ? undefined : field.item.find(i => numeric(i.val) === number) ?? field.item.find(i => numeric(i.key) === number));
}
function optionAllowed(def: Definition, option: { key: string; val: string }, limit: number | null) {
  if (def.kind === 'current') { const amps = numeric(option.val); return limit !== null && amps !== null && amps <= limit; }
  return true;
}
function describe(def: Definition, field: ControlField, raw: string | null): SettingView {
  const limit = maxCurrent(), matched = matchOption(field, raw), pretty = (label: string) => def.friendly?.[label] ?? (def.kind === 'current' ? `${numeric(label) ?? label} A` : label);
  const options = (field.item ?? []).map(i => ({ key: i.key, label: pretty(i.val), note: def.optionHelp?.[i.val], allowed: optionAllowed(def, i, limit) }));
  const display = matched ? pretty(matched.val) : raw === null ? 'Unknown' : def.kind === 'volts' ? `${raw} ${field.unit ?? 'V'}` : raw;
  const wantsEdit = def.level === 'safe' || def.level === 'care';
  const reason = !wantsEdit ? 'View only in the app' : def.kind === 'current' && limit === null ? 'Set your battery limit first (INVERTER_MAX_CHARGE_A)' : !field.item ? 'No fixed choices offered' : undefined;
  return { id: def.id, tech: def.tech, label: def.label, group: def.group, level: def.level, help: def.help, warning: def.warning, unit: field.unit, value: raw, display, key: matched?.key ?? null, options, editable: wantsEdit && !reason, reason };
}

// The list of controls hardly ever changes, so it is kept for 10 minutes. This saves a slow DessMonitor call on every change.
let fieldsCache: { at: number; fields: ControlField[] } | undefined;
async function controlFields(source: ControlProvider, fresh = false, shared = true) {
  if (!fresh && shared && fieldsCache && Date.now() - fieldsCache.at < 600_000) return fieldsCache.fields;
  const fields = await source.getControlFields();
  if (shared && fields.length) fieldsCache = { at: Date.now(), fields };
  return fields;
}

let cache: { at: number; settings: SettingView[]; unlisted: string[] } | undefined;
export const resetInverterCache = () => { cache = undefined; fieldsCache = undefined; };

/** Reads every allow-listed setting the inverter offers. Cached for a minute; pass fresh to read again. */
export async function readInverterSettings(provider?: ControlProvider, fresh = false) {
  if (!fresh && !provider && cache && Date.now() - cache.at < 60_000) return cache;
  const source = provider ?? await defaultProvider(), fields = await controlFields(source, fresh, !provider), settings: SettingView[] = [], unlisted: string[] = [];
  const known = fields.filter(f => byId.has(f.id));
  for (const f of fields) if (!byId.has(f.id)) unlisted.push(f.id);
  const values = await Promise.all(known.map(async f => { try { return await source.getControlValue(f.id); } catch { return null; } }));
  known.forEach((f, i) => settings.push(describe(byId.get(f.id)!, f, values[i])));
  const order = new Map(DEFINITIONS.map((d, i) => [d.id, i]));
  settings.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  const result = { at: Date.now(), settings, unlisted };
  if (!provider) { cache = result; const m = settings.find(x => x.id === MODE); if (m) await rememberMode(m.display).catch(() => undefined); }
  return result;
}

let ready: unknown;
async function ensureTables() {
  const db = database();
  if (ready === db) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS inverter_changes(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, setting_id TEXT NOT NULL, label TEXT NOT NULL, from_text TEXT, to_text TEXT NOT NULL, to_key TEXT NOT NULL, source TEXT NOT NULL, status TEXT NOT NULL, detail TEXT)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS inverter_override(id INTEGER PRIMARY KEY CHECK (id=1), setting_id TEXT NOT NULL, restore_key TEXT NOT NULL, restore_text TEXT NOT NULL, started_at TEXT NOT NULL, until TEXT, user_id TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS inverter_state(id INTEGER PRIMARY KEY CHECK (id=1), mode TEXT, at TEXT NOT NULL)').run();
  ready = db;
}

// Tests replace this so read-backs do not really wait.
export const timing: { sleep?: (ms: number) => Promise<void>; waits?: number[] } = {};
export type ChangeResult = { id: number; status: 'confirmed' | 'unconfirmed' | 'failed'; display: string; detail?: string };
type ChangeInput = { id: string; key: string; expected?: string | null; source?: 'user' | 'grid-mode' | 'switch-back' | 'scenario'; sleep?: (ms: number) => Promise<void>; waits?: number[] };

/** Changes one allow-listed setting, then reads it back. Never throws for a failed delivery; the result says what happened. */
export async function changeInverterSetting(input: ChangeInput, provider?: ControlProvider): Promise<ChangeResult> {
  if (!writesEnabled()) throw new InverterSettingError('writes_disabled', 'Changing inverter settings is switched off on the server.', 403);
  const def = byId.get(input.id);
  if (!def || (def.level !== 'safe' && def.level !== 'care')) throw new InverterSettingError('not_editable', 'This setting cannot be changed from the app.', 403);
  const source = provider ?? await defaultProvider(), field = (await controlFields(source, false, !provider)).find(f => f.id === input.id), option = field?.item?.find(i => i.key === input.key);
  if (!field || !option) throw new InverterSettingError('invalid', 'That value is not one the inverter offers.');
  if (!optionAllowed(def, option, maxCurrent())) throw new InverterSettingError('not_editable', 'That value is above the limit set for your battery.', 403);
  await ensureTables();
  const db = database(), recent = await db.prepare("SELECT COUNT(*) AS n FROM inverter_changes WHERE at>? AND source='user'").bind(new Date(Date.now() - 3_600_000).toISOString()).first<{ n: number }>();
  if ((input.source ?? 'user') === 'user' && (recent?.n ?? 0) >= RATE_LIMIT_PER_HOUR) throw new InverterSettingError('rate_limited', 'Too many changes in the last hour. Try again later.', 429);
  const before = await source.getControlValue(input.id), beforeOption = matchOption(field, before);
  if (input.expected !== undefined && input.expected !== null && beforeOption && beforeOption.key !== input.expected) throw new InverterSettingError('conflict', 'The setting changed on the inverter since you opened this page. Read it again.', 409);
  const view = describe(def, field, before), target = describe(def, field, option.key).display, stamp = new Date().toISOString();
  const row = await db.prepare('INSERT INTO inverter_changes(at,setting_id,label,from_text,to_text,to_key,source,status) VALUES (?,?,?,?,?,?,?,?) RETURNING id').bind(stamp, input.id, def.label, view.display, target, input.key, input.source ?? 'user', 'sent').first<{ id: number }>();
  const id = Number(row?.id ?? 0);
  const finish = async (status: ChangeResult['status'], detail?: string): Promise<ChangeResult> => { await db.prepare('UPDATE inverter_changes SET status=?,detail=? WHERE id=?').bind(status, detail ?? null, id).run(); resetInverterCache(); if (input.id === MODE && status !== 'failed') await rememberMode(target).catch(() => undefined); return { id, status, display: target, detail }; };
  let sentStatus: number | undefined, lastRead: string | null = null;
  try {
    const sent = await source.setControlValue(input.id, option.key);
    sentStatus = sent.status;
    if (sent.status === 1) return finish('failed', 'DessMonitor could not deliver the change to the inverter.');
  } catch (error) { return finish('failed', error instanceof Error ? error.message : 'The change could not be sent.'); }
  const sleep = input.sleep ?? timing.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  for (const wait of input.waits ?? timing.waits ?? [8_000, 8_000, 10_000]) {
    await sleep(wait);
    try { lastRead = await source.getControlValue(input.id); if (matchOption(field, lastRead)?.key === option.key) return finish('confirmed'); } catch { /* try again */ }
  }
  return finish('unconfirmed', `Sent, but the inverter has not confirmed it yet. DessMonitor status ${sentStatus ?? '?'}, last value read: ${lastRead ?? 'none'}.`);
}

/** Last known power source order, kept in the database so every page can show it without calling DessMonitor. */
export type SourceMode = 'grid' | 'battery';
const modeFromText = (text: string | null | undefined): SourceMode | null => text === 'Grid first' ? 'grid' : text === 'Battery first' ? 'battery' : null;
export async function rememberMode(text: string) {
  const mode = modeFromText(text); if (!mode) return;
  await ensureTables();
  await database().prepare('INSERT INTO inverter_state(id,mode,at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET mode=excluded.mode,at=excluded.at').bind(mode, new Date().toISOString()).run();
}
export async function lastKnownMode(): Promise<{ mode: SourceMode | null; at: string | null }> {
  await ensureTables();
  const row = await database().prepare('SELECT mode,at FROM inverter_state WHERE id=1').first<{ mode: string | null; at: string }>();
  return { mode: row?.mode === 'grid' || row?.mode === 'battery' ? row.mode : null, at: row?.at ?? null };
}
/** Sets Grid first or Battery first. Used by scenarios and the dashboard's mode switch. */
export async function setSourceMode(mode: SourceMode, source: 'user' | 'scenario', provider?: ControlProvider): Promise<ChangeResult> {
  const src = provider ?? await defaultProvider(), field = (await controlFields(src, false, !provider)).find(f => f.id === MODE), keys = field ? modeKeys(field) : { battery: undefined, grid: undefined };
  const key = mode === 'grid' ? keys.grid : keys.battery;
  if (!field || !key) throw new InverterSettingError('unavailable', 'This inverter does not offer both power source choices.');
  return changeInverterSetting({ id: MODE, key, source }, provider);
}

export async function recentInverterChanges(limit = 8) {
  await ensureTables();
  return (await database().prepare('SELECT id,at,label,from_text,to_text,source,status FROM inverter_changes ORDER BY id DESC LIMIT ?').bind(limit).all()).results as Array<{ id: number; at: string; label: string; from_text: string | null; to_text: string; source: string; status: string }>;
}

// ---- Run home on grid: switch the power source order to Grid first, then back to Battery first. ----
const MODE = 'work_modle';
const modeKeys = (field: ControlField) => ({ battery: field.item?.find(i => i.val === 'SBU')?.key, grid: field.item?.find(i => i.val === 'SUB')?.key });
export type GridMode = { active: boolean; until: string | null; startedAt: string | null; restoreText: string | null };

export async function gridModeStatus(): Promise<GridMode> {
  await ensureTables();
  const row = await database().prepare('SELECT started_at,until,restore_text FROM inverter_override WHERE id=1').first<{ started_at: string; until: string | null; restore_text: string }>();
  return row ? { active: true, until: row.until, startedAt: row.started_at, restoreText: row.restore_text } : { active: false, until: null, startedAt: null, restoreText: null };
}

/** minutes: how long to stay on grid; null means until the owner switches back. */
export async function startGridMode(userId: string, minutes: number | null, provider?: ControlProvider) {
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < 5 || minutes > 720)) throw new InverterSettingError('invalid', 'Choose between 5 minutes and 12 hours.');
  if (!writesEnabled()) throw new InverterSettingError('writes_disabled', 'Changing inverter settings is switched off on the server.', 403);
  const source = provider ?? await defaultProvider(), field = (await controlFields(source, false, !provider)).find(f => f.id === MODE), keys: { battery?: string; grid?: string } = field ? modeKeys(field) : {};
  if (!field || !keys.battery || !keys.grid) throw new InverterSettingError('unavailable', 'This inverter does not offer both power source choices.');
  await ensureTables();
  const existing = await gridModeStatus(), db = database(), now = new Date();
  const until = minutes === null ? null : new Date(now.getTime() + minutes * 60_000).toISOString();
  if (existing.active) { await db.prepare('UPDATE inverter_override SET until=?,attempts=0 WHERE id=1').bind(until).run(); return { status: 'extended' as const, mode: await gridModeStatus() }; }
  // Record the switch-back first: if this request is cut off after the inverter has already switched, the timer still brings the battery back.
  await db.prepare('INSERT OR REPLACE INTO inverter_override(id,setting_id,restore_key,restore_text,started_at,until,user_id,attempts) VALUES (1,?,?,?,?,?,?,0)').bind(MODE, keys.battery, 'Battery first', now.toISOString(), until, userId).run();
  let result: ChangeResult;
  try { result = await changeInverterSetting({ id: MODE, key: keys.grid, source: 'grid-mode' }, source); } catch (error) { await db.prepare('DELETE FROM inverter_override WHERE id=1').run(); throw error; }
  if (result.status === 'failed') { await db.prepare('DELETE FROM inverter_override WHERE id=1').run(); return { status: 'failed' as const, detail: result.detail, mode: await gridModeStatus() }; }
  return { status: result.status, mode: await gridModeStatus() };
}

export async function stopGridMode(provider?: ControlProvider, reason: 'user' | 'timer' = 'user') {
  await ensureTables();
  const db = database(), row = await db.prepare('SELECT restore_key,user_id,attempts FROM inverter_override WHERE id=1').first<{ restore_key: string; user_id: string; attempts: number }>();
  if (!row) return { status: 'idle' as const };
  const result = await changeInverterSetting({ id: MODE, key: row.restore_key, source: reason === 'timer' ? 'switch-back' : 'grid-mode' }, provider);
  if (result.status === 'failed') { await db.prepare('UPDATE inverter_override SET attempts=attempts+1 WHERE id=1').run(); return { status: 'failed' as const, detail: result.detail }; }
  await db.prepare('DELETE FROM inverter_override WHERE id=1').run();
  if (reason === 'timer') { await ensureAppAlerts(); await appAlertStatement(row.user_id, { eventId: `inverter-switch-back-${Date.now()}`, title: 'Back on battery', body: result.status === 'confirmed' ? 'Your inverter is using the battery first again.' : 'Switched back to battery first. The inverter has not confirmed it yet.', url: '/settings?category=inverter' }, new Date().toISOString()).run(); }
  return { status: result.status };
}

/** Called from every collection run. One tiny read; does nothing unless the "Run home on grid" timer has run out. */
export async function processGridTimer(now = new Date(), provider?: ControlProvider) {
  if (!writesEnabled()) return { status: 'disabled' as const };
  await ensureTables();
  const row = await database().prepare('SELECT until,attempts FROM inverter_override WHERE id=1').first<{ until: string | null; attempts: number }>();
  if (!row || !row.until || Date.parse(row.until) > now.getTime()) return { status: 'idle' as const };
  if (row.attempts >= 6) return { status: 'gave_up' as const };
  return stopGridMode(provider, 'timer');
}
