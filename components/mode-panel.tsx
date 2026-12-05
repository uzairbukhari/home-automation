'use client';
import { useCallback, useEffect, useState } from 'react';
import { OfflineLink as Link } from '@/components/app-shell';
import { foregroundPoll, readJson } from '@/lib/client-data';
import { statusLabel, whenText } from '@/lib/scenario-presentation';
import type { Scenario, ScenarioState } from '@/lib/scenarios';

export type ScenarioView = Scenario & { state: ScenarioState; status: 'off' | 'paused' | 'acting' | 'watching' | 'sleeping' };
export type ScenarioSnapshot = { writesEnabled: boolean; manual: 'auto' | 'battery' | 'grid'; mode: 'grid' | 'battery' | null; modeAt: string | null; gridSince: string | null; gridBy: string | null; scenarios: ScenarioView[]; activeCount: number };
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' });
const modes = [['auto', 'Auto'], ['battery', 'Battery first'], ['grid', 'Grid first']] as const;

export function useScenarios() {
  const [data, setData] = useState<ScenarioSnapshot | null>(null), [error, setError] = useState('');
  const load = useCallback(async () => { try { setData(await readJson<ScenarioSnapshot>('/api/scenarios')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Unavailable'); } }, []);
  useEffect(() => foregroundPoll(() => void load(), 30_000), [load]);
  return { data, setData, error, reload: load };
}

/** Dashboard A: what powers the home now, why, and which automations are watching or acting. */
export function ModePanel() {
  const { data, setData, error } = useScenarios(), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  async function choose(mode: 'auto' | 'battery' | 'grid') {
    setBusy(true); setNote('');
    try {
      const r = await fetch('/api/scenarios', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'mode', mode }) });
      const body = await r.json() as ScenarioSnapshot & { error?: string; result?: { status: string; detail?: string } };
      if (!r.ok) throw new Error(body.error ?? 'Could not change the mode');
      setData(body);
      if (body.result?.status === 'failed') setNote(body.result.detail ?? 'The inverter did not accept the change.');
      else if (body.result?.status === 'unconfirmed') setNote('Sent. The inverter has not confirmed it yet.');
    } catch (e) { setNote(e instanceof Error ? e.message : 'Could not change the mode'); }
    setBusy(false);
  }
  if (!data) return error ? <section className="mode-panel" role="alert"><p className="mode-muted">{error}</p></section> : null;
  const grid = data.mode === 'grid', known = data.mode !== null;
  const why = data.manual === 'grid' ? 'You chose Grid first. It stays until you pick Auto.'
    : data.manual === 'battery' ? 'You chose Battery first. Automations that change the source are paused.'
    : grid ? `${data.gridBy ?? 'An automation'} moved the home to grid${data.gridSince ? ` at ${clock(data.gridSince)}` : ''}. It switches back by itself.`
    : known ? (data.activeCount ? 'Automations are acting.' : `Auto. ${data.scenarios.filter(s => s.enabled).length || 'No'} automation${data.scenarios.filter(s => s.enabled).length === 1 ? ' is' : 's are'} watching.`) : 'Open Settings > Inverter once to read the current mode.';
  const watching = data.scenarios.filter(s => s.status !== 'off');
  return <section className="mode-panel" aria-label="Power source and automations">
    <div className="mode-card" data-mode={known ? data.mode : 'unknown'}>
      <div className="mode-head">
        <span className="mode-orb" aria-hidden><i /></span>
        <div><span className="mode-eyebrow">Power source now</span><strong className="mode-title">{!known ? 'Not read yet' : grid ? 'Grid first' : 'Battery first'}</strong></div>
      </div>
      <p className="mode-why">{why}</p>
      <div className="mode-switch" role="radiogroup" aria-label="Power source mode">
        {modes.map(([id, label]) => <button key={id} role="radio" aria-checked={data.manual === id} disabled={busy || !data.writesEnabled} onClick={() => void choose(id)}>{label}</button>)}
      </div>
      {!data.writesEnabled && <span className="mode-muted">Changing the inverter is switched off on the server.</span>}
      {note && <span className="mode-note" role="status">{note}</span>}
    </div>
    <div className="mode-list">
      <div className="mode-list-head"><h3>Watching your home</h3><Link href="/automations">Manage</Link></div>
      {watching.length ? watching.map(s => <Link key={s.id} href="/automations" className="mode-row" data-status={s.status}>
        <span className="mode-dot" aria-hidden />
        <span className="mode-row-text"><span><strong>{s.name}</strong><em>{statusLabel[s.status]}</em></span><small>{s.state.active && s.state.reason ? s.state.reason : 'When ' + whenText(s.when)}</small></span>
      </Link>) : <Link href="/automations" className="mode-empty">Add your first automation. For example, protect the battery from big loads.</Link>}
    </div>
  </section>;
}
