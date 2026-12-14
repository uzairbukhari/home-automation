'use client';
import { useEffect, useMemo, useState } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet';
import { EmptyState } from './presentation';
import { readJson } from '@/lib/client-data';
import { useScenarios, type ScenarioSnapshot, type ScenarioView } from './mode-panel';
import { DO_TILES, THEN_TILES, WHEN_TILES, defaultThen, defaultWhen, newScenario, sentence, statusLabel, suggestName } from '@/lib/scenario-presentation';
import type { Plug, Scenario, When } from '@/lib/scenarios';
import type { TuyaDashboardDevice } from '@/lib/providers/tuya';

const toConfig = (s: ScenarioView, enabled: boolean): Scenario => ({ id: s.id, name: s.name, enabled, when: s.when, do: s.do, then: s.then, notify: s.notify, preset: s.preset });
const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const num = (v: string, fallback: number) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
const errorText = (e: unknown) => e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.';

function Fields({ when, onChange }: { when: When; onChange: (w: When) => void }) {
  switch (when.kind) {
    case 'heavy_load': return <div className="sc-fields">
      <label>Home load above (kW)<input type="number" min="0.5" max="10" step="0.1" value={when.loadW / 1000} onChange={e => onChange({ ...when, loadW: Math.round(num(e.target.value, 1.5) * 1000) })} /></label>
      <label>and solar below (kW)<input type="number" min="0" max="5" step="0.1" value={when.solarBelowW / 1000} onChange={e => onChange({ ...when, solarBelowW: Math.round(num(e.target.value, 0.3) * 1000) })} /></label></div>;
    case 'battery_low': return <div className="sc-fields">
      <label>Act when battery is at (%)<input type="number" min="5" max="90" value={when.soc} onChange={e => onChange({ ...when, soc: num(e.target.value, 40) })} /></label>
      <label>Back to normal at (%)<input type="number" min="10" max="100" value={when.resumeSoc} onChange={e => onChange({ ...when, resumeSoc: num(e.target.value, 60) })} /></label></div>;
    case 'time': return <><div className="sc-fields">
      <label>From<input type="time" value={when.start} onChange={e => onChange({ ...when, start: e.target.value })} /></label>
      <label>Until<input type="time" value={when.end} onChange={e => onChange({ ...when, end: e.target.value })} /></label></div>
      <div className="sc-days" role="group" aria-label="Days">{dayLabels.map((l, d) => <button key={d} type="button" aria-pressed={when.days.includes(d)} aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]} onClick={() => onChange({ ...when, days: when.days.includes(d) ? when.days.filter(x => x !== d) : [...when.days, d] })}>{l}</button>)}</div></>;
    case 'cloudy': return <div className="sc-fields">
      <label>Solar below (kW)<input type="number" min="0" max="5" step="0.1" value={when.solarBelowW / 1000} onChange={e => onChange({ ...when, solarBelowW: Math.round(num(e.target.value, 0.5) * 1000) })} /></label>
      <label>Battery below (%)<input type="number" min="5" max="100" value={when.socBelow} onChange={e => onChange({ ...when, socBelow: num(e.target.value, 50) })} /></label>
      <label>From<input type="time" value={when.from} onChange={e => onChange({ ...when, from: e.target.value })} /></label>
      <label>Until<input type="time" value={when.to} onChange={e => onChange({ ...when, to: e.target.value })} /></label></div>;
    case 'surplus': return <div className="sc-fields">
      <label>Spare solar above (kW)<input type="number" min="0.3" max="5" step="0.1" value={when.surplusW / 1000} onChange={e => onChange({ ...when, surplusW: Math.round(num(e.target.value, 1.5) * 1000) })} /></label>
      <label>Battery over (%)<input type="number" min="20" max="100" value={when.socAbove} onChange={e => onChange({ ...when, socAbove: num(e.target.value, 90) })} /></label>
      <label>From<input type="time" value={when.from} onChange={e => onChange({ ...when, from: e.target.value })} /></label>
      <label>Until<input type="time" value={when.to} onChange={e => onChange({ ...when, to: e.target.value })} /></label></div>;
    case 'grid_fail': return <p className="mode-muted">Detected from the inverter&apos;s grid voltage. No settings needed.</p>;
    case 'away': return <p className="mode-muted">After saving, use the Away switch on the list to turn it on when you leave.</p>;
  }
}

function Builder({ draft, setDraft, plugsAvailable, isNew, busy, error, onSave, onDelete }: { draft: Scenario; setDraft: (s: Scenario) => void; plugsAvailable: Array<Plug & { label: string }>; isNew: boolean; busy: boolean; error: string; onSave: () => void; onDelete: () => void }) {
  const doTile = DO_TILES.find(t => t.kind === draft.do.kind && (t.id === 'charge') === (draft.preset === 'charge')) ?? DO_TILES[0];
  const wantsPlugs = draft.do.kind === 'plugs_off' || draft.do.kind === 'plugs_on';
  const plugNames = (draft.do.plugs ?? []).map(p => plugsAvailable.find(a => a.deviceId === p.deviceId && a.code === p.code)?.label ?? 'Plug');
  const togglePlug = (p: Plug) => { const list = draft.do.plugs ?? [], has = list.some(x => x.deviceId === p.deviceId && x.code === p.code); setDraft({ ...draft, do: { ...draft.do, plugs: has ? list.filter(x => !(x.deviceId === p.deviceId && x.code === p.code)) : [...list, { deviceId: p.deviceId, code: p.code }] } }); };
  return <form className="sc-page" onSubmit={e => { e.preventDefault(); onSave(); }}>
    <section className="sc-step"><h3><b>1</b> When</h3>
      <div className="sc-tiles">{WHEN_TILES.map(t => <button type="button" className="sc-tile" key={t.kind} aria-pressed={draft.when.kind === t.kind} title={t.hint} onClick={() => setDraft({ ...draft, when: defaultWhen(t.kind) })}>{t.label}</button>)}</div>
      <Fields when={draft.when} onChange={when => setDraft({ ...draft, when })} /></section>
    <section className="sc-step"><h3><b>2</b> Do</h3>
      <div className="sc-tiles">{DO_TILES.map(t => <button type="button" className="sc-tile" key={t.id} aria-pressed={doTile.id === t.id} onClick={() => setDraft({ ...draft, preset: t.id === 'charge' ? 'charge' : undefined, do: { kind: t.kind, plugs: t.kind === 'plugs_off' || t.kind === 'plugs_on' ? draft.do.plugs : undefined }, then: t.kind === 'notify' ? { kind: 'leave' } : draft.then })}>{t.label}</button>)}</div>
      {wantsPlugs && (plugsAvailable.length ? <div className="sc-plugs" role="group" aria-label="Plugs">{plugsAvailable.map(p => <button type="button" key={p.deviceId + p.code} aria-pressed={!!draft.do.plugs?.some(x => x.deviceId === p.deviceId && x.code === p.code)} onClick={() => togglePlug(p)}>{p.label}</button>)}</div> : <p className="mode-muted">No switchable plugs found yet.</p>)}</section>
    {draft.do.kind !== 'notify' && <section className="sc-step"><h3><b>3</b> Then</h3>
      <div className="sc-tiles">{THEN_TILES.map(t => <button type="button" className="sc-tile" key={t.kind} aria-pressed={draft.then.kind === t.kind} onClick={() => setDraft({ ...draft, then: defaultThen(t.kind) })}>{t.label}</button>)}</div>
      {draft.then.kind === 'clear' && draft.when.kind !== 'time' && draft.when.kind !== 'away' && <div className="sc-fields"><label>Wait this long after it clears (minutes)<input type="number" min="0" max="120" value={draft.then.holdMinutes} onChange={e => setDraft({ ...draft, then: { kind: 'clear', holdMinutes: num(e.target.value, 10) } })} /></label></div>}
      {draft.then.kind === 'after' && <div className="sc-fields"><label>Undo after (minutes)<input type="number" min="5" max="1440" value={draft.then.minutes} onChange={e => setDraft({ ...draft, then: { kind: 'after', minutes: num(e.target.value, 60) } })} /></label></div>}</section>}
    <div className="sc-summary" aria-live="polite">{sentence(draft, plugNames)}<small>Rules are checked every 5 minutes, so a reaction can take up to 5 minutes.</small></div>
    <div className="sc-fields"><label>Name<input value={draft.name} maxLength={80} placeholder={suggestName(draft)} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
      <label style={{ flexDirection: 'row', alignItems: 'center', gap: '0.6rem', minHeight: '2.75rem' }}><input type="checkbox" className="sc-toggle" checked={draft.notify} onChange={e => setDraft({ ...draft, notify: e.target.checked })} />Tell me each time it acts</label></div>
    {error && <p className="sc-error" role="alert">{error}</p>}
    <div className="sc-actions"><button className="inverter-button primary" disabled={busy} type="submit">{isNew ? 'Turn on' : 'Save'}</button>{!isNew && <button type="button" className="inverter-button" disabled={busy} onClick={onDelete}>Delete</button>}</div>
  </form>;
}

export function ScenarioScreen() {
  const { data, setData, error: loadError } = useScenarios();
  const [draft, setDraft] = useState<Scenario | null>(null), [isNew, setIsNew] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [devices, setDevices] = useState<TuyaDashboardDevice[]>([]);
  useEffect(() => { void readJson<{ devices: TuyaDashboardDevice[] }>('/api/tuya/devices').then(r => setDevices(r.devices)).catch(() => undefined); }, []);
  const plugsAvailable = useMemo(() => devices.flatMap(d => d.capabilities.filter(c => c.writable && c.type === 'Boolean' && c.code.startsWith('switch')).map(c => ({ deviceId: d.id, code: c.code, label: d.channelLabels?.[c.code] || (d.capabilities.filter(x => x.writable && x.code.startsWith('switch')).length > 1 ? `${d.name} ${c.code.replace('switch_', '')}` : d.name) }))), [devices]);
  async function post(body: unknown) {
    setBusy(true); setError('');
    try { const r = await fetch('/api/scenarios', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), json = await r.json() as ScenarioSnapshot & { error?: string }; if (!r.ok) throw new Error(json.error); setData(json); return true; }
    catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  }
  const open = (s: Scenario, fresh: boolean) => { setDraft(s); setIsNew(fresh); setError(''); };
  const save = async () => { if (!draft) return; const s = { ...draft, name: draft.name.trim() || suggestName(draft) }; if (await post({ op: 'save', scenario: s })) setDraft(null); };
  const plugName = (s: ScenarioView) => (s.do.plugs ?? []).map(p => plugsAvailable.find(a => a.deviceId === p.deviceId && a.code === p.code)?.label ?? 'Plug');
  return <section className="sc-page">
    <div className="sc-head"><div><h2>Smart rules</h2><p>Pick when, what to do, and whether to undo it. {data ? (data.scenarios.filter(s => s.enabled).length + ' on') : ''}</p></div>
      <button className="inverter-button primary" onClick={() => open(newScenario(), true)} disabled={!data}>New automation</button></div>
    {loadError && !data && <p className="sc-error" role="alert">{loadError}</p>}
    {data && !data.writesEnabled && <div className="inverter-banner" role="note">Changing the inverter is switched off on the server (INVERTER_WRITES_ENABLED), so rules that change the power source will not act.</div>}
    {data && !data.scenarios.length && <EmptyState title="Start with one that protects your battery" note="For example: when the home uses more than 1.5 kW with no solar, run on grid, then undo it when the load drops." />}
    <div className="sc-list">{data?.scenarios.map(s => <div className="sc-item" key={s.id} data-status={s.status}>
      <button className="sc-main" onClick={() => open(s, false)}><span className="sc-name">{s.name}<em>{statusLabel[s.status]}</em></span><small>{s.state.active && s.state.reason ? s.state.reason : sentence(s, plugName(s))}</small></button>
      {s.when.kind === 'away' && s.enabled && <button className="sc-away" aria-pressed={s.state.away} onClick={() => void post({ op: 'away', id: s.id, on: !s.state.away })}>{s.state.away ? 'Away on' : 'Away off'}</button>}
      <input type="checkbox" className="sc-toggle" aria-label={`${s.name} on or off`} checked={s.enabled} disabled={busy} onChange={() => { void post({ op: 'save', scenario: toConfig(s, !s.enabled) }); }} />
    </div>)}</div>
    <Sheet open={!!draft} onOpenChange={o => { if (!o) setDraft(null); }}><SheetContent className="device-sheet rule-sheet"><SheetHeader><SheetTitle>{isNew ? 'New automation' : 'Edit automation'}</SheetTitle><SheetDescription>Build it in three taps, then check the sentence.</SheetDescription></SheetHeader>
      {draft && <div className="device-detail-body"><Builder draft={draft} setDraft={setDraft} plugsAvailable={plugsAvailable} isNew={isNew} busy={busy} error={error} onSave={() => void save()} onDelete={async () => { if (await post({ op: 'delete', id: draft.id })) setDraft(null); }} /></div>}</SheetContent></Sheet>
  </section>;
}
