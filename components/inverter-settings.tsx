'use client';
import { useCallback, useEffect, useState } from 'react';

type Option = { key: string; label: string; note?: string; allowed: boolean };
type Setting = { id: string; tech: string; label: string; group: 'power' | 'charging' | 'battery'; level: 'safe' | 'care' | 'view' | 'installer'; help: string; warning: string; display: string; key: string | null; options: Option[]; editable: boolean; reason?: string };
type Change = { id: number; at: string; label: string; from_text: string | null; to_text: string; source: string; status: string };
type GridMode = { active: boolean; until: string | null; startedAt: string | null };
type Payload = { readAt: string; writesEnabled: boolean; chargeLimitSet: boolean; settings: Setting[]; changes: Change[]; gridMode: GridMode };
type Outcome = { tone: 'ok' | 'wait' | 'bad'; text: string };

const groups = [
  { id: 'power', title: 'How your home is powered' },
  { id: 'charging', title: 'Charging' },
  { id: 'battery', title: 'Battery (installer settings, view only)' },
] as const;
const badge = { safe: 'Safe to change', care: 'Change with care', view: 'View only', installer: 'Installer setting' } as const;
const durations: Array<{ label: string; minutes: number | null }> = [{ label: '30 min', minutes: 30 }, { label: '1 hour', minutes: 60 }, { label: '2 hours', minutes: 120 }, { label: "I'll switch back", minutes: null }];

async function send(url: string, body: unknown) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || 'The request failed');
  return data as Record<string, unknown>;
}
const outcome = (status: unknown, detail?: unknown): Outcome => status === 'confirmed' ? { tone: 'ok', text: 'Done. The inverter confirmed it.' } : status === 'failed' ? { tone: 'bad', text: String(detail || "Didn't go through. Nothing was changed.") } : { tone: 'wait', text: 'Sent, waiting for the inverter. Check again in a minute and do not send it twice.' };
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });
const ago = (iso: string) => { const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : clock(iso); };

type Guard = { enabled: boolean; loadW: number; solarBelowW: number; holdMinutes: number; active: boolean; lastReason: string | null };
function LoadGuard({ writes }: { writes: boolean }) {
  const [g, setG] = useState<Guard | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { void fetch('/api/inverter/load-guard', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(setG).catch(() => undefined); }, []);
  if (!g) return null;
  async function save(next: Guard) {
    setBusy(true); setNote('');
    try {
      const r = await fetch('/api/inverter/load-guard', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: next.enabled, loadW: next.loadW, solarBelowW: next.solarBelowW, holdMinutes: next.holdMinutes }) });
      const body = await r.json(); if (!r.ok) throw new Error(body.error ?? 'Could not save'); setG(body); setNote('Saved');
    } catch (e) { setNote(e instanceof Error ? e.message : 'Could not save'); }
    setBusy(false);
  }
  const num = (key: 'loadW' | 'solarBelowW' | 'holdMinutes', label: string, unit: string) => <label className="inverter-muted">{label} <input type="number" value={g[key]} onChange={e => setG({ ...g, [key]: Number(e.target.value) })} style={{ width: 80 }} /> {unit}</label>;
  return <div className="inverter-card">
    <div className="inverter-grid-head">
      <div><strong>Protect the battery from heavy loads</strong><span className="inverter-muted">{g.active ? 'Running on grid now because of a heavy load' : g.enabled ? 'On. Watching every 5 minutes' : 'Off'}{g.lastReason ? ` · ${g.lastReason}` : ''}</span></div>
      <button className="inverter-button primary" disabled={busy || !writes} onClick={() => void save({ ...g, enabled: !g.enabled })}>{g.enabled ? 'Turn off' : 'Turn on'}</button>
    </div>
    <div className="inverter-chips">{num('loadW', 'Switch to grid when home load is above', 'W')}{num('solarBelowW', 'and solar is below', 'W')}{num('holdMinutes', 'Back to battery after load stays low for', 'min')}<button className="inverter-button" disabled={busy || !writes} onClick={() => void save(g)}>Save</button></div>
    {note && <span className="inverter-result wait" role="status">{note}</span>}
    <span className="inverter-muted">When solar is weak and a big load (geyser, oven) starts, the inverter moves to Grid first. It goes back to Battery first once the load stays low, or solar can carry it again.</span>
  </div>;
}

export function InverterSettings() {
  const [data, setData] = useState<Payload | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null), [editing, setEditing] = useState<string | null>(null), [pick, setPick] = useState<string>(''), [result, setResult] = useState<Record<string, Outcome>>({});
  const [minutes, setMinutes] = useState<number | null>(60), [gridNote, setGridNote] = useState<Outcome | null>(null);

  const load = useCallback(async (fresh = false) => {
    setError('');
    try {
      const response = await fetch(`/api/inverter/settings${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' }), body = await response.json() as Payload & { error?: string };
      if (!response.ok) throw new Error(body.error || 'Could not read the inverter');
      setData(body);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not read the inverter'); }
  }, []);
  useEffect(() => { queueMicrotask(() => { void load(); }); }, [load]);

  async function change(setting: Setting) {
    setBusy(true); setResult(r => ({ ...r, [setting.id]: { tone: 'wait', text: 'Sending. This can take up to 30 seconds…' } }));
    try {
      const done = await send('/api/inverter/settings', { id: setting.id, key: pick, expected: setting.key ?? undefined });
      setResult(r => ({ ...r, [setting.id]: outcome(done.status, done.detail) })); setEditing(null); await load(true);
    } catch (reason) { setResult(r => ({ ...r, [setting.id]: { tone: 'bad', text: reason instanceof Error ? reason.message : 'Failed' } })); }
    setBusy(false);
  }
  async function grid(action: 'start' | 'stop') {
    setBusy(true); setGridNote({ tone: 'wait', text: 'Sending. This can take up to 30 seconds…' });
    try {
      const done = await send('/api/inverter/grid-mode', action === 'start' ? { action, minutes } : { action });
      setGridNote(outcome(done.status === 'idle' ? 'confirmed' : done.status, done.detail)); await load(true);
    } catch (reason) { setGridNote({ tone: 'bad', text: reason instanceof Error ? reason.message : 'Failed' }); }
    setBusy(false);
  }

  if (!data) return <section className="inverter-page" aria-busy={!error}>{error ? <div className="inverter-banner" role="alert">{error} <button className="inverter-button" onClick={() => void load(true)}>Try again</button></div> : <p className="inverter-muted">Reading your inverter…</p>}</section>;
  const writes = data.writesEnabled, mode = data.gridMode;
  return <section className="inverter-page">
    {!writes && <div className="inverter-banner" role="note">Changing settings is switched off on the server, so this page is view only. To switch it on, set INVERTER_WRITES_ENABLED=true in Vercel.</div>}
    {writes && !data.chargeLimitSet && <div className="inverter-banner" role="note">The two charging-speed settings are view only until you set your battery’s maximum charge current (INVERTER_MAX_CHARGE_A, in amps) in Vercel.</div>}
    {error && <div className="inverter-banner" role="alert">{error}</div>}

    <div className="inverter-card">
      <div className="inverter-grid-head">
        <div><strong>{mode.active ? 'Running home on grid' : 'Run home on grid'}</strong><span className="inverter-muted">{mode.active ? (mode.until ? `Back to battery at ${clock(mode.until)}` : 'Stays on grid until you switch back') : 'Save the battery while the oven or geyser is on'}</span></div>
        {mode.active ? <button className="inverter-button primary" disabled={busy} onClick={() => void grid('stop')}>Back to battery now</button> : <button className="inverter-button primary" disabled={busy || !writes} onClick={() => void grid('start')}>Run on grid</button>}
      </div>
      <div className="inverter-chips" role="group" aria-label={mode.active ? 'Extend by' : 'Switch back to battery after'}>
        <span className="inverter-muted">{mode.active ? 'Change the end time' : 'Back to battery after'}</span>
        {durations.map(d => <button key={d.label} aria-pressed={minutes === d.minutes} onClick={() => setMinutes(d.minutes)}>{d.label}</button>)}
        {mode.active && <button className="inverter-button" disabled={busy} onClick={() => void grid('start')}>Update</button>}
      </div>
      {gridNote && <span className={`inverter-result ${gridNote.tone}`} role="status">{gridNote.text}</span>}
      <span className="inverter-muted">Switches Power source order to Grid first, then back to Battery first. If you forget, the server switches back for you.</span>
    </div>

    <LoadGuard writes={writes} />

    <div className="inverter-chips"><span className="inverter-muted">Read from the inverter {ago(data.readAt)}</span><button className="inverter-button" disabled={busy} onClick={() => void load(true)}>Read again</button></div>

    {groups.map(group => {
      const rows = data.settings.filter(s => s.group === group.id);
      return rows.length ? <div className="inverter-group" key={group.id}><h3>{group.title}</h3><div className="inverter-rows">{rows.map(setting => {
        const canChange = writes && setting.editable, isEditing = editing === setting.id, out = result[setting.id];
        return <div className="inverter-row" key={setting.id}>
          <div className="inverter-row-main">
            <span className="inverter-name">{setting.label}<button className="inverter-info" aria-expanded={open === setting.id} aria-label={`What does ${setting.label} do?`} onClick={() => setOpen(open === setting.id ? null : setting.id)}>i</button></span>
            <span className={`inverter-badge ${setting.level}`}>{badge[setting.level]}</span>
            <span className="inverter-value">{setting.display}</span>
            {canChange ? <button className="inverter-button" disabled={busy} onClick={() => { setEditing(isEditing ? null : setting.id); setPick(setting.key ?? ''); }}>{isEditing ? 'Cancel' : 'Change'}</button> : <span className="inverter-muted" title={setting.reason}>View only</span>}
          </div>
          {open === setting.id && <div className="inverter-help"><span>{setting.help}</span><span className="inverter-warning">⚠ {setting.warning}</span><span className="inverter-muted">DessMonitor name: {setting.tech}</span></div>}
          {isEditing && <div className="inverter-edit">
            <div className="inverter-options" role="radiogroup" aria-label={setting.label}>{setting.options.map(o => <label key={o.key} data-on={pick === o.key} data-disabled={!o.allowed}><span><input type="radio" name={setting.id} value={o.key} checked={pick === o.key} disabled={!o.allowed} onChange={() => setPick(o.key)} /> <strong>{o.label}</strong></span>{o.note && <span className="inverter-muted">{o.note}</span>}</label>)}</div>
            {setting.level === 'care' && <span className="inverter-warning inverter-muted">⚠ {setting.warning}</span>}
            <div className="inverter-chips"><button className="inverter-button primary" disabled={busy || !pick || pick === setting.key} onClick={() => void change(setting)}>Change now</button></div>
          </div>}
          {out && <span className={`inverter-result ${out.tone}`} role="status">{out.text}</span>}
        </div>;
      })}</div></div> : null;
    })}

    <div className="inverter-group"><h3>Recent changes</h3><div className="inverter-card inverter-log">{data.changes.length ? <ul>{data.changes.map(c => <li key={c.id}><span aria-hidden>{c.status === 'confirmed' ? '✓' : c.status === 'failed' ? '✕' : '…'}</span><span><strong>{c.label}</strong>: {c.from_text ?? '?'} → {c.to_text}<br /><span className="inverter-muted">{c.status === 'confirmed' ? 'Confirmed by inverter' : c.status === 'failed' ? 'Did not go through' : 'Sent, not confirmed'} · {ago(c.at)}{c.source === 'switch-back' ? ' · automatic switch-back' : c.source === 'grid-mode' ? ' · Run home on grid' : ''}</span></span></li>)}</ul> : <span className="inverter-muted">No changes made from the app yet.</span>}</div></div>
    <p className="inverter-muted">Changes travel through DessMonitor’s cloud to the inverter’s WiFi logger and can take up to 30 seconds. Every change is read back to confirm it.</p>
  </section>;
}
