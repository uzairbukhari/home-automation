'use client';
import { useCallback, useEffect, useState } from 'react';
import { foregroundPoll } from '@/lib/client-data';
import type { FeedItem } from '@/lib/activity-feed';

type Feed = { items: FeedItem[]; nextBefore: string | null; attention: number };
const tz = 'Asia/Karachi';
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz });
const dayLabel = (iso: string) => { const d = dayKey(iso), today = dayKey(new Date().toISOString()), yest = dayKey(new Date(Date.now() - 86_400_000).toISOString()); return d === today ? 'Today' : d === yest ? 'Yesterday' : new Date(iso).toLocaleDateString('en-PK', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }); };
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-PK', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
const icon = { attention: '!', action: '✓', info: '·' } as const;

/** Important-first history: problems on top, what the system did next, routine checks only on request. */
export function ActivityFeed() {
  const [confirming, setConfirming] = useState(false), [clearing, setClearing] = useState(false), [feed, setFeed] = useState<Feed | null>(null), [routine, setRoutine] = useState(false), [error, setError] = useState(''), [only, setOnly] = useState<'all' | 'attention'>('all');
  const load = useCallback(async (before?: string, append = false) => {
    try {
      const q = new URLSearchParams(); if (routine) q.set('routine', '1'); if (before) q.set('before', before);
      const r = await fetch('/api/activity?' + q, { cache: 'no-store' }), body = await r.json() as Feed & { error?: string };
      if (!r.ok) throw new Error(body.error ?? 'Activity is unavailable');
      setFeed(old => append && old ? { ...body, items: [...old.items, ...body.items.filter(n => !old.items.some(o => o.id === n.id))] } : body); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Activity is unavailable'); }
  }, [routine]);
  async function clear() {
    setClearing(true);
    try { const r = await fetch('/api/activity', { method: 'DELETE' }); if (!r.ok) throw new Error((await r.json() as { error?: string }).error ?? 'Could not clear activity'); setFeed({ items: [], nextBefore: null, attention: 0 }); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not clear activity'); }
    setClearing(false); setConfirming(false);
  }
  useEffect(() => foregroundPoll(() => void load(), 60_000), [load]);
  const items = (feed?.items ?? []).filter(i => only === 'all' || i.severity === 'attention');
  const groups: Array<{ day: string; items: FeedItem[] }> = [];
  for (const i of items) { const d = dayLabel(i.at), g = groups.at(-1); if (g && g.day === d) g.items.push(i); else groups.push({ day: d, items: [i] }); }
  return <section className="act-page" aria-label="Activity">
    <div className="act-summary">
      <button className="act-chip" data-tone={feed?.attention ? 'attention' : undefined} aria-pressed={only === 'attention'} onClick={() => setOnly(only === 'attention' ? 'all' : 'attention')} style={{ border: 0, cursor: 'pointer', minHeight: '2.5rem' }}>{feed ? (feed.attention ? `${feed.attention} need${feed.attention === 1 ? 's' : ''} attention` : 'Nothing needs attention') : 'Loading…'}</button>
      <button className="act-chip" aria-pressed={routine} onClick={() => setRoutine(!routine)} style={{ border: 0, cursor: 'pointer', minHeight: '2.5rem' }}>{routine ? 'Hide routine checks' : 'Show routine checks'}</button>
      {confirming ? <><button className="act-chip" data-tone="attention" disabled={clearing} onClick={() => void clear()} style={{ border: 0, cursor: 'pointer', minHeight: '2.5rem' }}>{clearing ? 'Clearing…' : 'Yes, clear it all'}</button><button className="act-chip" onClick={() => setConfirming(false)} style={{ border: 0, cursor: 'pointer', minHeight: '2.5rem' }}>Cancel</button></> : <button className="act-chip" disabled={!feed?.items.length} onClick={() => setConfirming(true)} style={{ border: 0, cursor: 'pointer', minHeight: '2.5rem' }}>Clear activity</button>}
    </div>
    {error && <p className="sc-error" role="alert">{error}</p>}
    {feed && !items.length && <p className="mode-muted">{only === 'attention' ? 'No problems in the last 48 hours.' : 'Nothing has happened yet. When an automation acts, it will show up here.'}</p>}
    {groups.map(g => <div key={g.day}><h3 className="act-day">{g.day}</h3><ul className="act-list">{g.items.map(i => <li key={i.id} className="act-item" data-severity={i.severity}>
      <span className="act-icon" aria-hidden>{icon[i.severity]}</span>
      <span className="act-body"><strong>{i.title}</strong>{i.detail && <small>{i.detail}</small>}</span>
      <span className="act-time">{time(i.at)}</span></li>)}</ul></div>)}
    {feed?.nextBefore && <button className="inverter-button" onClick={() => void load(feed.nextBefore!, true)}>Show earlier</button>}
  </section>;
}
