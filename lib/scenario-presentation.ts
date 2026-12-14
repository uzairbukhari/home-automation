import type { Do, Scenario, Then, When } from './scenarios';

/** Plain-English wording for the When / Do / Then builder, shared by the web screens. */
export type WhenKind = When['kind'];
export const WHEN_TILES: Array<{ kind: WhenKind; label: string; hint: string }> = [
  { kind: 'heavy_load', label: 'Big load, no sun', hint: 'Geyser or oven on while solar is weak' },
  { kind: 'battery_low', label: 'Battery low', hint: 'Battery falls to a level you choose' },
  { kind: 'grid_fail', label: 'Grid fails', hint: 'Load-shedding or an outage' },
  { kind: 'time', label: 'Time of day', hint: 'A time window on chosen days' },
  { kind: 'cloudy', label: 'Cloudy day', hint: 'Weak solar around midday' },
  { kind: 'surplus', label: 'Spare solar', hint: 'More sun than the home needs, battery full' },
  { kind: 'away', label: 'I leave home', hint: 'You switch Away on' },
];
export type DoTile = { id: string; kind: Do['kind']; label: string };
export const DO_TILES: DoTile[] = [
  { id: 'grid', kind: 'grid', label: 'Run on grid' },
  { id: 'battery', kind: 'battery', label: 'Battery first' },
  { id: 'plugs_off', kind: 'plugs_off', label: 'Plugs off' },
  { id: 'charge', kind: 'grid', label: 'Charge battery' },
  { id: 'plugs_on', kind: 'plugs_on', label: 'Plugs on' },
  { id: 'notify', kind: 'notify', label: 'Just tell me' },
];
export const THEN_TILES: Array<{ kind: Then['kind']; label: string }> = [
  { kind: 'clear', label: 'Undo when it clears' },
  { kind: 'after', label: 'Undo after a time' },
  { kind: 'leave', label: 'Leave it' },
];

export const defaultWhen = (kind: WhenKind): When => {
  switch (kind) {
    case 'heavy_load': return { kind, loadW: 1500, solarBelowW: 300 };
    case 'battery_low': return { kind, soc: 40, resumeSoc: 60 };
    case 'grid_fail': return { kind };
    case 'time': return { kind, start: '01:00', end: '05:00', days: [0, 1, 2, 3, 4, 5, 6] };
    case 'cloudy': return { kind, solarBelowW: 500, socBelow: 50, from: '11:00', to: '15:00' };
    case 'surplus': return { kind, surplusW: 1500, socAbove: 90, from: '10:00', to: '16:00' };
    case 'away': return { kind };
  }
};
export const defaultThen = (kind: Then['kind']): Then => kind === 'clear' ? { kind, holdMinutes: 10 } : kind === 'after' ? { kind, minutes: 60 } : { kind };
export const newScenario = (): Scenario => ({ id: crypto.randomUUID(), name: '', enabled: true, when: defaultWhen('heavy_load'), do: { kind: 'grid' }, then: defaultThen('clear'), notify: true });

const kw = (w: number) => `${Math.round(w / 100) / 10} kW`;
const clock = (t: string) => { const h = Number(t.slice(0, 2)), m = t.slice(3); return `${h % 12 || 12}${m === '00' ? '' : ':' + m} ${h < 12 ? 'AM' : 'PM'}`; };
const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const whenText = (w: When): string => {
  switch (w.kind) {
    case 'heavy_load': return `the home uses more than ${kw(w.loadW)} and solar is under ${kw(w.solarBelowW)}`;
    case 'battery_low': return `the battery falls to ${w.soc}%`;
    case 'grid_fail': return 'the grid goes down';
    case 'time': return `it is ${clock(w.start)} to ${clock(w.end)}${w.days.length === 7 ? ' every day' : ' on ' + [...w.days].sort().map(d => dayNames[d]).join(', ')}`;
    case 'cloudy': return `solar is under ${kw(w.solarBelowW)} between ${clock(w.from)} and ${clock(w.to)} and the battery is under ${w.socBelow}%`;
    case 'surplus': return `solar is ${kw(w.surplusW)} above the home's use and the battery is over ${w.socAbove}% between ${clock(w.from)} and ${clock(w.to)}`;
    case 'away': return 'Away mode is on';
  }
};
export const doText = (d: Do, plugNames: string[], preset?: string): string => {
  const plugs = plugNames.length ? plugNames.join(', ') : 'your chosen plugs';
  switch (d.kind) {
    case 'grid': return preset === 'charge' ? 'run on grid and charge the battery' : 'run the home on grid';
    case 'battery': return 'use battery first';
    case 'plugs_off': return `turn off ${plugs}`;
    case 'plugs_on': return `turn on ${plugs}`;
    case 'notify': return 'send me a notification';
  }
};
export const thenText = (t: Then, w: When): string => t.kind === 'clear' ? (w.kind === 'time' || w.kind === 'away' ? 'then undo it when that ends' : `then undo it when things are back to normal${t.holdMinutes ? ` for ${t.holdMinutes} minutes` : ''}`) : t.kind === 'after' ? `then undo it after ${t.minutes >= 60 && t.minutes % 60 === 0 ? `${t.minutes / 60} hour${t.minutes === 60 ? '' : 's'}` : `${t.minutes} minutes`}` : 'and leave it that way';
export const sentence = (s: Scenario, plugNames: string[]) => `When ${whenText(s.when)}, ${doText(s.do, plugNames, s.preset)}, ${s.do.kind === 'notify' ? 'and leave it at that' : thenText(s.then, s.when)}.`;
export const suggestName = (s: Scenario) => ({ heavy_load: 'Heavy-load guard', battery_low: 'Backup reserve', grid_fail: 'Outage plan', time: 'Scheduled', cloudy: 'Cloudy-day charging', surplus: 'Run-it-now', away: 'Away mode' }[s.when.kind]);
export const statusLabel: Record<string, string> = { off: 'Off', paused: 'Paused', acting: 'Acting', watching: 'Watching', sleeping: 'Waiting for its time' };
