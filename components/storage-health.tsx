'use client';
import { useEffect, useState } from 'react';
import { TriangleAlert, PauseCircle } from 'lucide-react';
import { readJson, foregroundPoll } from '@/lib/client-data';
import { useOffline } from './mobile-support';

type Health = {
  usage?: Array<{ date: string; job: string; read: number }>;
  budget?: { read: number; written?: number; projected: number; level: number; quota: number } | null;
  schedulerHealthy: boolean;
  databaseBytes: number | null;
  storageQuotaBytes?: number;
  deviceNames?: Record<string, string>;
  jobs: Array<{ id: string; last_success: string | null; error: string | null }>;
  requests: Array<{ provider: string; purpose: string; requests: number; failures: number }>;
  summaries: Array<{ source: string; granularity: string; records: number; oldest: string; newest: string }>;
  coverage?: Array<{ provider: string; entity_id: string; dataset: string; oldest_covered: string | null; covered_through: string | null; status: string; error: string | null }>;
};

const WRITES_QUOTA = 10_000_000;
const STORAGE_QUOTA = 5 * 1024 ** 3;

export function ProviderRefresh() {
  const offline = useOffline(), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  return <div className="storage-refresh">
    <button className="secondary-action" disabled={offline || busy} onClick={async () => {
      setBusy(true);
      try {
        const r = await fetch('/api/refresh', { method: 'POST' }), d = await r.json() as { error?: string; status: string };
        if (!r.ok) throw new Error(d.error ?? 'Collection failed');
        setMessage(d.status === 'already_running_or_not_due' ? 'An update is already running or was done a moment ago.' : 'Updated. Reload to see the new numbers.');
      } catch (e) { setMessage(e instanceof Error && e.message ? e.message : 'The update failed. Try again.'); }
      finally { setBusy(false); }
    }}>{busy ? 'Updating…' : 'Update now'}</button>
    {message && <p role="status">{message}</p>}
  </div>;
}

const when = (value: string | null, now: number) => {
  if (!value) return 'never';
  const mins = Math.round((now - Date.parse(value)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return new Date(value).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short' });
};
const day = (value: string | null) => value ? new Date(value).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' }) : '';
const num = (n: number) => n.toLocaleString('en-PK');
const mb = (bytes: number) => bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toFixed(2) + ' GB' : Math.round(bytes / 1048576) + ' MB';
const millions = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(n);

const providerName: Record<string, string> = { dessmonitor: 'Solar inverter (DessMonitor)', tuya: 'Smart devices (Tuya)' };
const purposeName: Record<string, string> = {
  authSource: 'Signing in', auth: 'Signing in', queryDevices: 'Finding your inverter', queryDeviceLastData: 'Latest inverter reading',
  queryDeviceDataOneDay: 'Inverter history (one day)', queryDeviceWarning: 'Inverter alarms', queryDeviceCtrlField: 'Inverter settings',
  querySPKeyParameters: 'Live power figures', querySPDeviceKeyParameterMonthPerDay: 'Energy per day', querySPDeviceKeyParameterYearPerMonth: 'Energy per month',
  querySPDeviceKeyParameterTotalPerYear: 'Energy per year', metadata: 'Device details', status: 'Live device status', history: 'Device history', command: 'Commands you sent', confirmation: 'Command confirmations',
};
const granularityName: Record<string, string> = { hour: 'Hourly', day: 'Daily', daystat: 'Daily totals', month: 'Monthly', year: 'Yearly', grid: 'Grid quality' };
const datasetName: Record<string, string> = { alarms: 'Inverter alarms', device: 'Device info', summary: 'Energy totals', documents: 'Device documents', homes: 'Home details' };
const jobNames: Record<string, string> = {
  collection: 'Fetch new readings', 'solar-live': 'Inverter live readings', 'tuya-live': 'Smart device live readings', 'solar-periods': 'Inverter daily and monthly totals',
  'solar-period-backfill': 'Fill in old inverter totals', 'solar-reconcile': 'Double-check inverter totals', 'daystat-backfill': 'Fill in old daily totals', 'history-unit': 'Inverter history refill',
  'device-hourly': 'Hourly device summaries', 'device-statistics': 'Device statistics', 'grid-rollup': 'Grid quality summaries', 'meter-history': 'Meter history', 'rebuild-long-periods': 'Monthly and yearly summaries',
  retention: 'Tidy old records', 'collection-maintenance': 'Routine upkeep', 'ensure-indexes': 'Keep the database fast', 'usage-check': 'Check database usage', 'operations-summary': 'Daily activity summary',
  'actual-energy-repair': 'Repair energy figures', 'automation-evaluation': 'Run your rules', 'dessmonitor-alarms': 'Inverter alarms', 'provider-documents': 'Device documents', 'manual-refresh': 'Update now button',
  'scene-discovery': 'Find new scenes', 'solar-periods-on-demand': 'Inverter totals on request', 'tuya-events': 'Smart device events',
};
const budgetPaused = (error: string | null) => Boolean(error && /budget reached/i.test(error));
function friendlyError(error: string) {
  if (budgetPaused(error)) return 'Paused until the Tuya request allowance renews.';
  if (/28841002/.test(error)) return 'The Tuya cloud trial has expired and needs renewing.';
  return error.length > 120 ? error.slice(0, 117) + '…' : error;
}
export function StorageHealth() {
  const [health, setHealth] = useState<Health | null>(null), [error, setError] = useState(''), [now, setNow] = useState(0), [tab, setTab] = useState<'allowance' | 'providers' | 'history' | 'tasks'>('allowance');
  useEffect(() => foregroundPoll(() => {
    readJson<Health>('/api/storage-health').then(data => { setHealth(data); setNow(Date.now()); setError(''); }).catch(e => setError(e instanceof Error && e.message ? e.message : 'This page could not load.'));
  }, 300000), []);
  if (error && !health) return <section className="setting-section"><p role="alert" className="device-notice">{error}</p></section>;
  if (!health) return <section className="setting-section"><div className="page-loading" role="status" aria-busy="true" aria-label="Loading"><div className="page-loading-grid" aria-hidden="true">{Array.from({ length: 2 }, (_, i) => <div className="skeleton-card shimmer" key={i}><span /><span /><span /></div>)}</div></div></section>;

  const names = health.deviceNames ?? {};
  const jobList = health.jobs.filter(j => !j.id.startsWith('command:')).map(j => {
    const device = j.id.startsWith('history:') ? names[j.id.slice(8)] : undefined;
    const label = j.id.startsWith('history:') ? (device ? `${device} · history refill` : 'Smart device history refill') : jobNames[j.id] ?? j.id.replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
    const paused = budgetPaused(j.error), stale = !j.last_success || now - Date.parse(j.last_success) > 6 * 3600000;
    const state = j.error && !paused ? 'problem' : paused ? 'paused' : j.id.startsWith('history:') ? 'ok' : stale && j.last_success ? 'late' : j.last_success ? 'ok' : 'late';
    return { ...j, label, state };
  });
  const attention = jobList.filter(j => j.state !== 'ok'), healthy = jobList.filter(j => j.state === 'ok');
  const problems = jobList.filter(j => j.state === 'problem').length, failures = health.requests.reduce((s, r) => s + r.failures, 0);
  const bytes = health.databaseBytes, quotaBytes = health.storageQuotaBytes ?? STORAGE_QUOTA, b = health.budget;
  const worst = Math.max(bytes ? bytes / quotaBytes : 0, b ? Math.max(b.read, b.projected) / b.quota : 0, b?.written ? b.written / WRITES_QUOTA : 0);
  const status = !health.schedulerHealthy ? { tone: 'bad', title: 'Updates look stalled', text: 'New readings have not arrived in the last 15 minutes. Check that the five-minute timer on cron-job.org is still running.' }
    : worst >= .9 ? { tone: 'bad', title: 'Close to a free-plan limit', text: 'One of the database meters below is almost full. Going over a limit stops the whole app until it resets.' }
    : worst >= .7 || problems ? { tone: 'warn', title: 'Working, with something to watch', text: worst >= .7 ? 'A database meter is getting high. Background work slows down automatically to protect the limit.' : `${problems} background task${problems > 1 ? 's' : ''} had an error. Details are under Background tasks.` }
    : { tone: 'ok', title: 'Everything is running normally', text: 'New readings arrive every five minutes and you are well inside the free database limits.' };
  const providers = ['dessmonitor', 'tuya'].map(id => ({ id, rows: health.requests.filter(r => r.provider === id).sort((a, c) => c.requests - a.requests) })).filter(p => p.rows.length);

  const perDay = Object.entries((health.usage ?? []).reduce<Record<string, number>>((m, u) => { m[u.date] = (m[u.date] ?? 0) + u.read; return m; }, {})).sort(([a], [c]) => a.localeCompare(c)).slice(-30);
  const peak = Math.max(1, ...perDay.map(([, v]) => v));
  const monthStart = new Date(now + 5 * 3600000).toISOString().slice(0, 7);
  const tabs = [['allowance', 'Allowance'], ['providers', 'Providers'], ['history', 'History'], ['tasks', attention.length ? `Tasks (${attention.length})` : 'Tasks']] as const;
  const row = (label: string, value: string, pct: number, level: string, extra?: React.ReactNode) => <div className="meter-row" data-level={level}>
    <div className="meter-head"><strong>{label}</strong><span>{value} <em>{Math.round(pct)}%</em></span></div>
    <div className="meter-bar" role="img" aria-label={`${label}: ${Math.round(pct)}% used`}><span style={{ width: Math.max(pct, 1) + '%' }} />{extra}</div>
  </div>;
  const lvl = (r: number) => r >= .9 ? 'bad' : r >= .7 ? 'warn' : 'ok';
  return <section className="setting-section storage-page">
    <div className="storage-headline" data-tone={status.tone}>
      <span className="storage-dot" aria-hidden />
      <strong>{status.tone === 'ok' ? 'Healthy' : status.tone === 'warn' ? 'Needs a look' : 'Problem'}</strong>
      <span className="storage-sub">{health.schedulerHealthy ? 'Readings arriving every 5 min' : 'Readings are late'}{attention.length ? ` · ${attention.length} task${attention.length > 1 ? 's' : ''} need a look` : ''}</span>
      <ProviderRefresh />
    </div>
    <p className="storage-lead">{status.text}</p>
    <div className="storage-tabs" role="tablist" aria-label="Collection and storage sections">
      {tabs.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} data-on={tab === id} onClick={() => setTab(id)}>{name}</button>)}
    </div>

    {tab === 'allowance' && <>
      <div className="storage-card">
        {bytes !== null && row('Space', `${mb(bytes)} / ${mb(quotaBytes)}`, bytes / quotaBytes * 100, lvl(bytes / quotaBytes))}
        {b && row('Reads this month', `${millions(b.read)} / ${millions(b.quota)}`, b.read / b.quota * 100, lvl(Math.max(b.read, b.projected) / b.quota), b.projected > b.read ? <i style={{ left: Math.min(99, b.projected / b.quota * 100) + '%' }} title="Where this pace ends the month" /> : null)}
        {b && <p className="storage-fine">The tick marks where this pace ends the month ({millions(b.projected)}).{b.level > 0 ? ' Background work is slowing down to stay under the limit.' : ''}</p>}
        {b?.written !== undefined && row('Writes this month', `${millions(b.written)} / ${millions(WRITES_QUOTA)}`, b.written / WRITES_QUOTA * 100, lvl(b.written / WRITES_QUOTA))}
      </div>
      {perDay.length > 1 && <div className="storage-card">
        <small className="storage-label">Reads per day{perDay[0][0].slice(0, 7) === monthStart ? ', this month' : ''}</small>
        <div className="storage-chart" role="img" aria-label="Rows read per day">{perDay.map(([d, v]) => <span key={d} title={`${d}: ${millions(v)}`} style={{ height: Math.max(4, v / peak * 100) + '%' }} />)}</div>
      </div>}
      <div className="storage-card">
        <small className="storage-label">If a limit is reached</small>
        <p>Photon slows background work at 70%, 85% and 95%, and alerts you at 50%, 75% and 90%. Going over a free limit stops the whole app until it resets on the 1st.</p>
        <p className="storage-fine">Counts cover Photon’s own collection and upkeep, so Turso’s dashboard may show a little more.</p>
      </div>
    </>}

    {tab === 'providers' && <>
      <p className="storage-lead">What Photon asked each provider in the last 24 hours.</p>
      {!providers.length ? <p className="storage-lead">No requests in the last 24 hours.</p> : providers.map(p => {
        const total = p.rows.reduce((sum, r) => sum + r.requests, 0), failed = p.rows.reduce((sum, r) => sum + r.failures, 0);
        return <details className="storage-group" key={p.id} open>
          <summary><span>{providerName[p.id] ?? p.id}</span><em>{num(total)} requests{failed ? <b className="storage-failures"> · {failed} failed</b> : ' · none failed'}</em></summary>
          <ul>{p.rows.map((r, i) => <li key={i}><span>{purposeName[r.purpose] ?? r.purpose}</span><span>{num(r.requests)}{r.failures ? <b className="storage-failures"> · {r.failures} failed</b> : ''}</span></li>)}</ul>
        </details>;
      })}
      {failures > 0 && <p className="storage-fine">A few failed requests now and then are normal. They are retried on the next update.</p>}
    </>}

    {tab === 'history' && <>
      <p className="storage-lead">Hourly records are kept for 90 days. Daily, monthly and yearly summaries are kept forever.</p>
      {!!health.summaries.length && <ul className="storage-list">{health.summaries.map((r, i) => <li key={i}><span>{(r.source === 'dessmonitor' ? 'Inverter' : 'Smart devices')} · {granularityName[r.granularity] ?? r.granularity}</span><span>{num(r.records)} records, {r.oldest.slice(0, 10) === r.newest.slice(0, 10) ? day(r.oldest) : `${day(r.oldest)} to ${day(r.newest)}`}</span></li>)}</ul>}
      {!!health.coverage?.length && <>
        <small className="storage-label">Catching up on older history</small>
        <ul className="storage-list">{health.coverage.map((c, i) => {
          const done = /complete/i.test(c.status);
          return <li key={i}><span>{(c.provider === 'dessmonitor' ? 'Inverter' : 'Smart devices')} · {datasetName[c.dataset] ?? c.dataset}</span>
            <span className={done ? 'storage-ok' : ''}>{done ? 'Done' : c.oldest_covered ? `In progress, back to ${day(c.oldest_covered)}` : 'In progress'}{c.error && <b className="storage-failures"> · {friendlyError(c.error)}</b>}</span></li>;
        })}</ul></>}
    </>}

    {tab === 'tasks' && <>
      <p className="storage-lead">{attention.length ? `${healthy.length} of ${jobList.length} are running normally. ${attention.length} need a look:` : `All ${jobList.length} are running normally.`}</p>
      {!!attention.length && <ul className="storage-list">{attention.map(j => <li key={j.id} data-state={j.state}>
        <span>{j.state === 'paused' ? <PauseCircle aria-hidden /> : <TriangleAlert aria-hidden />}{j.label}</span>
        <span>{j.error ? friendlyError(j.error) : `Last ran ${when(j.last_success, now)}`}{j.last_success && j.error ? ` · last worked ${when(j.last_success, now)}` : ''}</span></li>)}</ul>}
      {!!healthy.length && <details className="storage-group"><summary><span>Show the {healthy.length} healthy tasks</span><em>all fine</em></summary>
        <ul>{healthy.map(j => <li key={j.id}><span>{j.label}</span><span>Last ran {when(j.last_success, now)}</span></li>)}</ul></details>}
    </>}
  </section>;
}
