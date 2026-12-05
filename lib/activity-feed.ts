import { database } from './jobs';
import { recentInverterChanges } from './inverter-settings';

/**
 * One calm, important-first history for the Activity page. Routine "checked, nothing to do" rows are
 * left out unless asked for; failures and unconfirmed changes are marked as needing attention.
 */
export type FeedItem = { id: string; at: string; severity: 'attention' | 'action' | 'info'; title: string; detail: string; source: 'scenario' | 'rule' | 'inverter' };
const ATTENTION_RULE = new Set(['failed', 'uncertain', 'expired', 'blocked']);
const ACTION_RULE = new Set(['triggered', 'accepted', 'confirmed']);

async function clearedAt(): Promise<string> {
  const db = database();
  await db.prepare('CREATE TABLE IF NOT EXISTS activity_marker(id INTEGER PRIMARY KEY CHECK (id=1), cleared_at TEXT NOT NULL)').run();
  return (await db.prepare('SELECT cleared_at FROM activity_marker WHERE id=1').first<{ cleared_at: string }>())?.cleared_at ?? '';
}

/** "Clear activity": removes the logged rows and hides older inverter changes. The inverter change log itself is kept. */
export async function clearActivity(userId: string) {
  const db = database(), now = new Date().toISOString();
  await clearedAt();
  await db.batch([
    db.prepare('INSERT INTO activity_marker(id,cleared_at) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET cleared_at=excluded.cleared_at').bind(now),
    db.prepare('DELETE FROM automation_activity WHERE rule_id IN (SELECT id FROM automation_rules WHERE user_id=?)').bind(userId),
  ]);
  await db.prepare('DELETE FROM scenario_events').run().catch(() => undefined);
}

export async function activityFeed(userId: string, opts: { routine?: boolean; before?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 40, 10), 100), before = opts.before ?? '9999', db = database(), cleared = await clearedAt();
  const wanted = opts.routine ? "('unmatched','waiting','blocked','triggered','failed','uncertain','expired','accepted','confirmed')" : "('triggered','failed','uncertain','expired','accepted','confirmed','blocked')";
  const [rules, scenarios, changes] = await Promise.all([
    db.prepare(`SELECT a.id,a.occurred_at,a.status,a.reason,r.config FROM automation_activity a JOIN automation_rules r ON r.id=a.rule_id WHERE r.user_id=? AND a.occurred_at<? AND a.status IN ${wanted} ORDER BY a.occurred_at DESC LIMIT ?`).bind(userId, before, limit).all<{ id: number; occurred_at: string; status: string; reason: string | null; config: string }>().catch(() => ({ results: [] })),
    db.prepare('SELECT id,at,name,kind,message FROM scenario_events WHERE at<? ORDER BY at DESC LIMIT ?').bind(before, limit).all<{ id: number; at: string; name: string; kind: string; message: string }>().catch(() => ({ results: [] })),
    recentInverterChanges(limit).catch(() => []),
  ]);
  const items: FeedItem[] = [];
  for (const r of rules.results) {
    const name = (JSON.parse(r.config) as { name: string }).name, status = r.status;
    const severity: FeedItem['severity'] = ATTENTION_RULE.has(status) && status !== 'blocked' ? 'attention' : status === 'blocked' ? 'attention' : ACTION_RULE.has(status) ? 'action' : 'info';
    const title = status === 'triggered' ? `${name} ran` : status === 'confirmed' ? `${name}: confirmed` : status === 'accepted' ? `${name}: sent` : status === 'failed' ? `${name} failed` : status === 'uncertain' ? `${name}: not confirmed` : status === 'expired' ? `${name} expired` : status === 'blocked' ? `${name} was blocked` : `${name}: checked`;
    items.push({ id: `rule-${r.id}`, at: r.occurred_at, severity, title, detail: r.reason ?? '', source: 'rule' });
  }
  for (const e of scenarios.results) items.push({ id: `sc-${e.id}`, at: e.at, severity: e.kind === 'failed' ? 'attention' : 'action', title: e.kind === 'started' ? `${e.name} started` : e.kind === 'finished' ? `${e.name} finished` : `${e.name} could not act`, detail: e.message, source: 'scenario' });
  for (const c of changes) {
    if (c.at >= before) continue;
    const bad = c.status === 'failed', unsure = c.status === 'unconfirmed';
    if (!bad && !unsure && c.source === 'scenario') continue; // already described by the scenario's own row
    items.push({ id: `inv-${c.id}`, at: c.at, severity: bad || unsure ? 'attention' : 'action', title: `${c.label}: ${c.to_text}`, detail: bad ? 'The inverter did not accept the change' : unsure ? 'Sent, but the inverter has not confirmed it' : `Was ${c.from_text ?? 'unknown'}${c.source === 'user' ? ', changed by you' : c.source === 'grid-mode' ? ', Run home on grid' : c.source === 'switch-back' ? ', automatic switch-back' : ''}`, source: 'inverter' });
  }
  items.splice(0, items.length, ...items.filter(i => i.at > cleared));
  items.sort((a, b) => b.at.localeCompare(a.at));
  const page = items.slice(0, limit);
  const attention = items.filter(i => i.severity === 'attention' && Date.now() - Date.parse(i.at) < 48 * 3600_000).length;
  return { items: page, nextBefore: items.length > limit ? page.at(-1)!.at : null, attention };
}
