import { iescoTariff, estimatedRate, protectedBill, protectedTariff } from './tariff';
import { shiftDate } from './measurements';

/** Rated size of the solar array in kW (the owner's answer, 2026-10-13). */
export const ARRAY_KW = 3.6;
/** Where the house is, for weather only: Islamabad, in the IESCO supply area. Approximate on purpose. */
export const SITE = { latitude: 33.68, longitude: 73.05 };

const dayCount = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

export type BillForecast = {
  elapsedDays: number;
  cycleDays: number;
  usedKwh: number;
  projectedKwh: number;
  rate: number;
  energyCost: number;
  slabMax: number | null;
  nextRate: number | null;
  unitsToNext: number | null;
  crossesNext: boolean;
};

/** Projects this cycle's grid units from the pace so far and says where that lands on the IESCO slabs. */
/** The last day of a billing cycle that starts on `from` (billing days are 1 to 28, so the next month always has that day). */
export function cycleEnd(from: string) {
  const year = Number(from.slice(0, 4)),
    month = Number(from.slice(5, 7)),
    next =
      month === 12
        ? `${year + 1}-01-${from.slice(8)}`
        : `${year}-${String(month + 1).padStart(2, '0')}-${from.slice(8)}`;
  return shiftDate(next, -1);
}

export function billForecast(gridKwh: number | null, from: string, today: string): BillForecast | null {
  if (gridKwh === null || !from) return null;
  const cycleDays = dayCount(from, cycleEnd(from)),
    elapsedDays = Math.min(cycleDays, Math.max(1, dayCount(from, today)));
  if (cycleDays < 1) return null;
  const projectedKwh = (gridKwh / elapsedDays) * cycleDays,
    rate = estimatedRate(projectedKwh),
    slabIndex = iescoTariff.slabs.findIndex((s) => projectedKwh <= s.max),
    slab = iescoTariff.slabs[slabIndex],
    next = iescoTariff.slabs[slabIndex + 1],
    slabMax = slab && Number.isFinite(slab.max) ? slab.max : null;
  return {
    elapsedDays,
    cycleDays,
    usedKwh: gridKwh,
    projectedKwh,
    rate,
    energyCost: projectedKwh * rate,
    slabMax,
    nextRate: next?.allIn ?? null,
    unitsToNext: slabMax === null ? null : Math.max(0, slabMax - projectedKwh),
    // The slab is chosen by total units, so crossing a limit raises the rate on every unit, not just the extra ones.
    crossesNext: slabMax !== null && slabMax - projectedKwh < 15,
  };
}

export type ProtectedForecast = {
  elapsedDays: number;
  cycleDays: number;
  usedKwh: number;
  projectedKwh: number;
  billSoFar: number;
  projectedBill: number;
  /** The next protected-slab limit the cycle has not passed yet (100 or 200), or null once past the protected range. */
  limit: number | null;
  unitsLeft: number | null;
  /** Units a day that keep the rest of the cycle under the limit. */
  perDayLeft: number | null;
  /** True when the pace so far would end the cycle above the limit. */
  willCross: boolean;
  /** True when the pace ends within 5 percent under the limit, close enough to deserve a warning. */
  nearLimit: boolean;
};

/** Where this cycle's grid units are heading on the owner's protected tariff, and how close the next step is. */
export function protectedForecast(gridKwh: number | null, from: string, today: string): ProtectedForecast | null {
  if (gridKwh === null || !from) return null;
  const cycleDays = dayCount(from, cycleEnd(from)),
    elapsedDays = Math.min(cycleDays, Math.max(1, dayCount(from, today)));
  if (cycleDays < 1) return null;
  const used = Math.max(0, gridKwh),
    projectedKwh = (used / elapsedDays) * cycleDays,
    step = protectedTariff.slabs.find((s) => Number.isFinite(s.max) && used < s.max),
    limit = step ? step.max : null,
    daysLeft = Math.max(1, cycleDays - elapsedDays);
  return {
    elapsedDays,
    cycleDays,
    usedKwh: used,
    projectedKwh,
    billSoFar: protectedBill(used),
    projectedBill: protectedBill(projectedKwh),
    limit,
    unitsLeft: limit === null ? null : Math.max(0, limit - used),
    perDayLeft: limit === null ? null : Math.max(0, (limit - used) / daysLeft),
    willCross: limit !== null && projectedKwh > limit,
    nearLimit: limit !== null && projectedKwh > limit * 0.95,
  };
}

export function protectedVerdict(f: ProtectedForecast | null) {
  if (!f) return null;
  const pace = `${Math.round(f.usedKwh)} units used so far; about ${Math.round(f.projectedKwh)} by the end of the cycle, a bill near Rs ${Math.round(f.projectedBill).toLocaleString('en-PK')}.`;
  if (f.limit === null) return `${pace} That is above the ${protectedTariff.slabs[protectedTariff.slabs.length - 2].max}-unit protected range.`;
  if (f.nearLimit)
    return `${pace} ${f.willCross ? 'Over' : 'Right at'} the ${f.limit}-unit step: about ${f.perDayLeft!.toFixed(1)} units a day for the rest of the cycle keeps you under it.`;
  return `${pace} That is ${Math.round(f.limit - f.projectedKwh)} units under the ${f.limit}-unit step.`;
}

export function billVerdict(f: BillForecast | null) {
  if (!f) return null;
  const pace = `On this pace you will import about ${Math.round(f.projectedKwh)} units this cycle, an energy charge near Rs ${Math.round(f.energyCost).toLocaleString('en-PK')} before taxes.`;
  if (f.slabMax === null) return `${pace} You are in the top slab.`;
  return f.crossesNext
    ? `${pace} Only ${Math.max(0, Math.round(f.unitsToNext!))} units from the ${f.slabMax}-unit limit: crossing it raises the rate on every unit from Rs ${f.rate.toFixed(2)} to Rs ${f.nextRate?.toFixed(2)}.`
    : `${pace} That is ${Math.round(f.unitsToNext!)} units under the ${f.slabMax}-unit slab limit.`;
}

/** The lowest steady load of the house: the lower quartile of hourly average home power across days. */
export function baseload(days: Array<{ home: Array<number | null> }>) {
  const values = days.flatMap((d) => d.home.filter((v): v is number => v !== null && v > 0)).sort((a, b) => a - b);
  if (values.length < 24) return null;
  const watts = values[Math.floor(values.length * 0.25)];
  return { watts, kwhPerMonth: (watts * 24 * 30) / 1000 };
}

export type YieldPoint = { date: string; kwhPerKw: number; kwh: number };

/** Daily solar energy per kW of array: the fair way to compare a cloudy week with a clear one, or this year with next. */
export function yieldSeries(
  buckets: Array<{ date: string; solar: number | null }>,
  today: string,
  days = 60,
  kw = ARRAY_KW,
): YieldPoint[] {
  const from = shiftDate(today, -(days - 1));
  return buckets
    .filter((b) => b.date >= from && b.date <= today && b.solar !== null && b.solar > 0)
    .map((b) => ({ date: b.date, kwh: b.solar!, kwhPerKw: Number((b.solar! / kw).toFixed(2)) }));
}

export function yieldVerdict(points: YieldPoint[]) {
  if (points.length < 3) return null;
  const average = points.reduce((n, p) => n + p.kwhPerKw, 0) / points.length,
    best = points.reduce((a, b) => (b.kwhPerKw > a.kwhPerKw ? b : a));
  return `The array averaged ${average.toFixed(1)} kWh per kW per day over ${points.length} days, best ${best.kwhPerKw.toFixed(1)} on ${new Date(`${best.date}T12:00:00Z`).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}.`;
}

export type MoneyRow = { id: string; name: string; kwh: number; cost: number; share: number; unmonitored?: boolean };

/** Appliances ranked by estimated cost, with each one's share of the total and the unmonitored remainder as its own row. */
export function moneySplit(
  devices: Array<{
    id: string;
    name: string;
    energyKwh: number | null;
    estimatedCost: number | null;
    upstream?: boolean;
  }>,
  unmonitoredKwh: number | null | undefined,
) {
  const monitored = devices.filter(
      (d) => !d.upstream && d.energyKwh !== null && d.estimatedCost !== null && d.estimatedCost > 0,
    ),
    kwh = monitored.reduce((n, d) => n + d.energyKwh!, 0),
    cost = monitored.reduce((n, d) => n + d.estimatedCost!, 0),
    rate = kwh > 0 ? cost / kwh : null,
    rows: MoneyRow[] = monitored.map((d) => ({
      id: d.id,
      name: d.name,
      kwh: d.energyKwh!,
      cost: d.estimatedCost!,
      share: 0,
    }));
  if (rate !== null && unmonitoredKwh && unmonitoredKwh > 0)
    rows.push({
      id: 'unmonitored',
      name: 'Everything not monitored',
      kwh: unmonitoredKwh,
      cost: unmonitoredKwh * rate,
      share: 0,
      unmonitored: true,
    });
  const total = rows.reduce((n, r) => n + r.cost, 0);
  for (const r of rows) r.share = total > 0 ? r.cost / total : 0;
  return { rows: rows.sort((a, b) => b.cost - a.cost), total, rate };
}
