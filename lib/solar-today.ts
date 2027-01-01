import { storedSamples } from './solar-store';
import { energyReport, sortedPoints } from './solar-energy';
import { localDate, localTime } from './measurements';

/** Totals for the day of the latest reading, so a summary can show more than the instantaneous numbers. */
export async function solarToday(serial: string, updatedAt: string) {
  const day = localDate(Date.parse(updatedAt)), points = sortedPoints(await storedSamples(serial, day, day));
  const peak = points.reduce<typeof points[number] | null>((best, p) => p.solar !== null && (!best || p.solar > (best.solar ?? 0)) ? p : best, null);
  return { ...energyReport(points), peakSolarAt: peak ? localTime(peak.sourceTimestamp) : null };
}
