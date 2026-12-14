/** Everything the inverter and the grid meter tell us about one local day. */
/** A stretch with no sun and no charging: energy out and how far the charge level fell. */
export type NightRun = { kwh: number; dropPct: number; hours: number; from: number };
export type DayStat = {
  date: string; coveredHours: number; partial: boolean;
  chargedKwh: number | null; dischargedKwh: number | null; homeKwh: number | null; directSolarKwh: number | null; inverterGridKwh: number | null;
  socMin: number | null; socMax: number | null; socStart: number | null; socEnd: number | null; peakSolarW: number | null;
  /** Grid import measured by the upstream Tuya meter (WiFi Smart Meter Pro). */
  meterGridKwh: number | null;
  /** Best battery-only stretch of the day (older stored days have none). */
  nightRun?: NightRun | null;
};
const sum = (values: (number | null)[]) => { const present = values.filter((n): n is number => n !== null); return present.length ? present.reduce((a, b) => a + b, 0) : null; };
export const sumDays = (days: DayStat[]) => ({
  homeKwh: sum(days.map(d => d.homeKwh)), directSolarKwh: sum(days.map(d => d.directSolarKwh)),
  chargedKwh: sum(days.map(d => d.chargedKwh)), dischargedKwh: sum(days.map(d => d.dischargedKwh)),
  meterGridKwh: sum(days.map(d => d.meterGridKwh)), inverterGridKwh: sum(days.map(d => d.inverterGridKwh)),
});

export const WARRANTY_CYCLES = 3000;
/** The battery was bought and installed on this date; readings from before it are not this battery's. */
export const BATTERY_INSTALLED = '2026-08-08';
const EFFICIENCY = 0.97; // one-way LiFePO4 conversion, applied to terminal energy to estimate energy stored

export type BatteryStats = {
  capacityKwh: number; warrantyCycles: number; trackedDays: number; since: string | null;
  chargedKwh: number | null; dischargedKwh: number | null; /** Estimate of what really went in, from what came out (see impliedCharged). */ chargedEstimateKwh: number | null; cycles: number | null; cyclesLast30: number | null; cyclesPerDay: number | null;
  warrantyUsedPct: number | null; cyclesRemaining: number | null; yearsRemaining: number | null;
  avgDepthPct: number | null; deepestPct: number | null; throughputKwh: number | null;
  health: { pct: number; estimatedCapacityKwh: number; samples: number } | null; healthDays: number;
  /** Plain-words view of capacity: measured only on days the battery discharged with almost no charging. */
  capacity: BatteryCapacity;
  /** Last 30 days at a glance. */
  typicalDay: { chargesUpToPct: number | null; dropsToPct: number | null; fullDays: number; reserveDays: number; days: number; avgUsedKwh: number | null };
  /** Date the warranty cycles run out at the recent pace, or null when the pace is unknown. */
  warrantyEnds: string | null;
  daily: Array<{ date: string; chargedKwh: number | null; dischargedKwh: number | null; cycles: number | null; socMin: number | null; socMax: number | null }>;
};

export type BatteryCapacity = {
  status: 'steady' | 'slight' | 'wearing' | 'learning';
  headline: string; estimatedKwh: number | null; vsFirstPct: number | null; samples: number; needed: number;
  months: Array<{ month: string; kwh: number }>;
};

const middle = (values: number[]) => { const v = [...values].sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };

export const CAPACITY_NEEDED = 5;

/**
 * Capacity from battery-only evenings: on each day, the longest stretch with no sun and no charging gives energy out divided by the fall in charge level.
 * It needs a fall of at least 10 points over 1.5 hours or more, and CAPACITY_NEEDED such evenings. Never capped, so a bad reading shows up as a low number, not 100%.
 */
export function batteryCapacity(days: DayStat[], ratedKwh: number): BatteryCapacity {
  const samples = days.flatMap(d => d.nightRun && d.nightRun.dropPct >= 10 && d.nightRun.hours >= 1.5 ? [{ month: d.date.slice(0, 7), kwh: d.nightRun.kwh / (d.nightRun.dropPct / 100) }] : [])
    .filter(x => x.kwh > 0.3 * ratedKwh && x.kwh < 1.5 * ratedKwh);
  const byMonth = new Map<string, number[]>();
  for (const x of samples) byMonth.set(x.month, [...(byMonth.get(x.month) ?? []), x.kwh]);
  const months = [...byMonth].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, kwh: middle(v)! }));
  const now = middle(samples.slice(-10).map(x => x.kwh));
  if (samples.length < CAPACITY_NEEDED || now === null) return { status: 'learning', headline: `Learning: ${samples.length} of ${CAPACITY_NEEDED} evenings`, estimatedKwh: null, vsFirstPct: null, samples: samples.length, needed: CAPACITY_NEEDED, months };
  const first = months.length > 1 ? months[0].kwh : null, vsFirstPct = first ? (now / first - 1) * 100 : null;
  const ratio = now / ratedKwh, status = ratio >= 0.95 ? 'steady' : ratio >= 0.85 ? 'slight' : 'wearing';
  const headline = status === 'steady' ? 'Holding steady' : status === 'slight' ? 'Slight wear' : 'Holds less than when new';
  return { status, headline, estimatedKwh: now, vsFirstPct, samples: samples.length, needed: CAPACITY_NEEDED, months };
}

/**
 * What went into the battery, worked out from what came out. Whatever is stored must have come in (less ~3% loss each way), so
 * in = (out / 0.97 + change in stored energy) / 0.97. Only meaningful over weeks.
 */
export function impliedCharged(dischargedKwh: number | null, socFirst: number | null, socLast: number | null, capacityKwh: number) {
  if (dischargedKwh === null || socFirst === null || socLast === null) return null;
  return Math.max(0, (dischargedKwh / EFFICIENCY + ((socLast - socFirst) / 100) * capacityKwh) / EFFICIENCY);
}

export function batteryStats(days: DayStat[], capacityKwh: number, installed = BATTERY_INSTALLED, reserve = 39): BatteryStats {
  const used = days.filter(d => d.date >= installed && (d.dischargedKwh !== null || d.chargedKwh !== null));
  const charged = sum(used.map(d => d.chargedKwh)), discharged = sum(used.map(d => d.dischargedKwh)), cycles = discharged === null ? null : discharged / capacityKwh;
  const recent = used.slice(-30), recentDischarged = sum(recent.map(d => d.dischargedKwh)), cyclesLast30 = recentDischarged === null ? null : recentDischarged / capacityKwh;
  const cyclesPerDay = cyclesLast30 === null || !recent.length ? null : cyclesLast30 / recent.length;
  const depths = used.filter(d => d.socMin !== null && d.socMax !== null && d.coveredHours >= 12).map(d => d.socMax! - d.socMin!);
  // Capacity from energy per percent of charge: on days that swing the state of charge by 20 points or more,
  // (energy in − energy out, corrected for conversion losses) / ΔSOC is the battery's usable capacity.
  const estimates = used.filter(d => d.coveredHours >= 20 && d.socStart !== null && d.socEnd !== null && Math.abs(d.socEnd - d.socStart) >= 20 && d.chargedKwh !== null && d.dischargedKwh !== null)
    .map(d => (d.chargedKwh! * EFFICIENCY - d.dischargedKwh! / EFFICIENCY) / ((d.socEnd! - d.socStart!) / 100)).filter(v => v > 0.3 * capacityKwh && v < 2 * capacityKwh).sort((a, b) => a - b);
  const median = estimates.length ? estimates[Math.floor(estimates.length / 2)] : null;
  const last30 = used.slice(-30), highs = last30.map(d => d.socMax).filter((n): n is number => n !== null), lows = last30.map(d => d.socMin).filter((n): n is number => n !== null);
  const usedKwh = last30.map(d => d.dischargedKwh).filter((n): n is number => n !== null);
  const typicalDay = {
    chargesUpToPct: middle(highs), dropsToPct: middle(lows), fullDays: highs.filter(n => n >= 99).length, reserveDays: lows.filter(n => n <= reserve).length, days: last30.length,
    avgUsedKwh: usedKwh.length ? usedKwh.reduce((a, b) => a + b, 0) / usedKwh.length : null,
  };
  const yearsLeft = cycles !== null && cyclesPerDay ? Math.max(0, WARRANTY_CYCLES - cycles) / (cyclesPerDay * 365) : null;
  const warrantyEnds = yearsLeft === null ? null : new Date(Date.now() + Math.min(yearsLeft, 60) * 365.25 * 86_400_000).toISOString().slice(0, 7);
  return {
    capacityKwh, capacity: batteryCapacity(used, capacityKwh), typicalDay, warrantyEnds, warrantyCycles: WARRANTY_CYCLES, trackedDays: used.length, since: used[0]?.date ?? null,
    chargedKwh: charged, dischargedKwh: discharged, chargedEstimateKwh: impliedCharged(discharged, used.find(d => d.socStart !== null)?.socStart ?? null, [...used].reverse().find(d => d.socEnd !== null)?.socEnd ?? null, capacityKwh), cycles, cyclesLast30, cyclesPerDay,
    warrantyUsedPct: cycles === null ? null : (cycles / WARRANTY_CYCLES) * 100, cyclesRemaining: cycles === null ? null : Math.max(0, WARRANTY_CYCLES - cycles),
    yearsRemaining: cycles !== null && cyclesPerDay ? Math.max(0, WARRANTY_CYCLES - cycles) / (cyclesPerDay * 365) : null,
    avgDepthPct: depths.length ? depths.reduce((a, b) => a + b, 0) / depths.length : null, deepestPct: depths.length ? Math.max(...depths) : null,
    throughputKwh: charged === null && discharged === null ? null : (charged ?? 0) + (discharged ?? 0),
    health: median === null || estimates.length < 3 ? null : { pct: Math.min(100, (median / capacityKwh) * 100), estimatedCapacityKwh: median, samples: estimates.length }, healthDays: estimates.length,
    daily: used.slice(-30).map(d => ({ date: d.date, chargedKwh: d.chargedKwh, dischargedKwh: d.dischargedKwh, cycles: d.dischargedKwh === null ? null : d.dischargedKwh / capacityKwh, socMin: d.socMin, socMax: d.socMax })),
  };
}
