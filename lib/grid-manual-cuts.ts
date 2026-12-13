import type { GridDay } from './grid-math';

/**
 * Cuts the owner reported by hand for times the inverter had no readings (for example the 2026-12-12 DessMonitor/config problem).
 * They are merged into each day on read, so a rebuilt rollup keeps them. Times are ISO instants.
 */
export const MANUAL_CUTS: Array<{ date: string; start: string; end: string }> = [
  // Saturday 12 Dec 2026, 7 to 8 pm Pakistan time.
  { date: '2026-12-12', start: '2026-12-12T14:00:00.000Z', end: '2026-12-12T15:00:00.000Z' },
];

/** Adds the manual cuts to a day, and clears the "no readings" and "meter online" stretches they cover. */
export function withManualCuts(day: GridDay, cuts = MANUAL_CUTS): GridDay {
  const mine = cuts.filter((c) => c.date === day.date);
  if (!mine.length) return day;
  const covered = (s: { start: string; end: string }, c: { start: string; end: string }) => Date.parse(s.start) < Date.parse(c.end) && Date.parse(s.end) > Date.parse(c.start);
  const outages = [...day.outages];
  let downMinutes = day.downMinutes;
  for (const c of mine) {
    if (outages.some((o) => covered(o, c))) continue;
    const minutes = Math.round((Date.parse(c.end) - Date.parse(c.start)) / 60_000);
    outages.push({ start: c.start, end: c.end, minutes, homeKwh: null, confirmed: true });
    downMinutes += minutes;
  }
  outages.sort((a, b) => a.start.localeCompare(b.start));
  const clear = <T extends { start: string; end: string }>(list: T[] | undefined) => list?.filter((s) => !mine.some((c) => covered(s, c)));
  return { ...day, outages, downMinutes, isolated: clear(day.isolated), gaps: clear(day.gaps), draws: clear(day.draws) };
}
