/** A reading below this is the grid being off: the inverter reports ~0 V when mains power is lost. */
export const OUTAGE_BELOW_V = 100;
/** Readings further apart than this are not joined into one continuous stretch. */
const GAP_MS = 15 * 60_000;
/** An isolated reading stands for one normal logging interval. */
const NOMINAL_MS = 5 * 60_000;
export const VOLTAGE_BANDS = [
  ['critical', 'Under 180 V'],
  ['low', '180 to 198 V'],
  ['normal', '198 to 242 V'],
  ['high', 'Over 242 V'],
] as const;
export type VoltageBand = (typeof VOLTAGE_BANDS)[number][0];

export type GridPoint = {
  stamp: number;
  voltage: number | null;
  frequency: number | null;
  homeW: number | null;
  /** Power the inverter draws from the grid (its "mains power" field), W. */
  mainsW?: number | null;
  loadPct?: number | null;
  tempC?: number | null;
};
/** The meter counts as silent only inside a gap between two of its reports longer than this (it reports every few minutes). */
export const METER_GAP_MS = 15 * 60_000;
/** How far outside the day the meter's reports are fetched, so gaps at midnight are measured properly. */
export const METER_MARGIN_MS = 20 * 60_000;
/** An outage is "confirmed" when the meter was reporting normally this long before it began or after it ended. */
const CONFIRM_MS = 30 * 60_000;
export type Outage = {
  start: string;
  end: string;
  minutes: number;
  homeKwh: number | null;
  /** True when the grid-side Tuya meter was reporting around the cut and then went silent, so the cut is not just the inverter being disconnected. */
  confirmed?: boolean;
};
/** A stretch of time the home was drawing power from the grid. */
export type GridDraw = { start: string; end: string; minutes: number };
/** Mains power above this counts as drawing from the grid (filters meter noise). */
export const IMPORT_ABOVE_W = 30;
export type GridDay = {
  date: string;
  samples: number;
  coveredHours: number;
  downMinutes: number;
  outages: Outage[];
  /** Stretches where the home drew power from the grid; added after the first rollups were stored. */
  draws?: GridDraw[];
  /** Stretches the inverter had no mains while the Tuya meter was still reporting (shown separately from cuts). */
  isolated?: GridDraw[];
  /** Stretches with no inverter readings at all (data missing, not a cut). */
  gaps?: GridDraw[];
  carriedKwh: number | null;
  /** Minutes the inverter had no mains while the Tuya meter was still reporting: breaker or inverter input off, not load-shedding. */
  isolatedMinutes?: number;
  /** Whether any Tuya meter reports were available to check against. */
  meterChecked?: boolean;
  voltage: { min: number; max: number; avg: number } | null;
  frequency: { min: number; max: number } | null;
  bandHours: Record<VoltageBand, number>;
  /** Inverter strain, added after the first rollups were stored, so older days lack it. */
  inverter?: { peakLoadPct: number | null; hoursAbove80: number; maxTempC: number | null; avgTempC: number | null };
};

export const voltageBand = (v: number): VoltageBand =>
  v < 180 ? 'critical' : v < 198 ? 'low' : v <= 242 ? 'normal' : 'high';

/** Turns one day of inverter readings into outages, voltage health and the energy the battery carried through outages. */
/**
 * A cut is the inverter seeing no mains AND the grid-side Tuya meter being silent. The meter is powered from the grid, so
 * any report from it proves the grid is up (a switched-off meter or an open breaker still reports). `meter` is the sorted
 * timestamps of the meter's online reports around the day; null when no meter is known, which leaves cuts unconfirmed.
 */
export function summarizeGrid(points: GridPoint[], date: string, meter: number[] | null = null): GridDay {
  const start = Date.parse(`${date}T00:00:00+05:00`),
    end = start + 86_400_000,
    sorted = points.filter((p) => p.stamp >= start && p.stamp < end).sort((a, b) => a.stamp - b.stamp),
    day: GridDay = {
      date,
      samples: sorted.length,
      coveredHours: 0,
      downMinutes: 0,
      outages: [],
      draws: [],
      isolated: [],
      gaps: [],
      carriedKwh: null,
      voltage: null,
      frequency: null,
      bandHours: { critical: 0, low: 0, normal: 0, high: 0 },
      isolatedMinutes: 0,
      meterChecked: Boolean(meter?.length),
    };
  const near = (stamp: number, within: number) => (meter ?? []).some((m) => Math.abs(m - stamp) <= within);
  // Alive unless the sample sits inside a long gap between meter reports (or there is nothing on either side).
  const meterAlive = (stamp: number) => {
    if (!meter?.length) return false;
    let before: number | undefined, after: number | undefined;
    for (const m of meter) {
      if (m <= stamp) before = m;
      else {
        after = m;
        break;
      }
    }
    return before !== undefined && (after === undefined ? stamp : after) - before <= METER_GAP_MS;
  };
  let drawing: { start: number; end: number } | null = null;
  const closeDraw = () => {
    if (!drawing) return;
    day.draws!.push({ start: new Date(drawing.start).toISOString(), end: new Date(drawing.end).toISOString(), minutes: Math.round((drawing.end - drawing.start) / 60_000) });
    drawing = null;
  };
  let iso: { start: number; end: number } | null = null;
  const closeIso = () => {
    if (!iso) return;
    day.isolated!.push({ start: new Date(iso.start).toISOString(), end: new Date(iso.end).toISOString(), minutes: Math.round((iso.end - iso.start) / 60_000) });
    iso = null;
  };
  const addGap = (from: number, to: number) => {
    if (to - from > GAP_MS) day.gaps!.push({ start: new Date(from).toISOString(), end: new Date(to).toISOString(), minutes: Math.round((to - from) / 60_000) });
  };
  const dataEnd = Math.min(end, Date.now());
  if (sorted.length) addGap(start, sorted[0].stamp);
  else addGap(start, dataEnd);
  let open: { start: number; end: number; homeKwh: number | null } | null = null,
    weighted = 0,
    weight = 0;
  const close = () => {
    if (!open) return;
    const minutes = Math.round((open.end - open.start) / 60_000);
    day.outages.push({
      start: new Date(open.start).toISOString(),
      end: new Date(open.end).toISOString(),
      minutes,
      homeKwh: open.homeKwh,
      confirmed: near(open.start, CONFIRM_MS) || near(open.end, CONFIRM_MS),
    });
    day.downMinutes += minutes;
    if (open.homeKwh !== null) day.carriedKwh = (day.carriedKwh ?? 0) + open.homeKwh;
    open = null;
  };
  sorted.forEach((p, i) => {
    const next = sorted[i + 1],
      length = next && next.stamp - p.stamp <= GAP_MS ? next.stamp - p.stamp : NOMINAL_MS,
      until = Math.min(end, p.stamp + length),
      hours = (until - p.stamp) / 3_600_000;
    addGap(p.stamp + NOMINAL_MS, next ? next.stamp : dataEnd);
    if (p.frequency !== null && p.frequency > 0) {
      day.frequency = day.frequency
        ? { min: Math.min(day.frequency.min, p.frequency), max: Math.max(day.frequency.max, p.frequency) }
        : { min: p.frequency, max: p.frequency };
    }
    if (p.voltage === null) {
      close();
      closeDraw();
      closeIso();
      return;
    }
    day.coveredHours += hours;
    if (p.voltage >= OUTAGE_BELOW_V && p.mainsW != null && p.mainsW > IMPORT_ABOVE_W) {
      if (drawing && p.stamp <= drawing.end + GAP_MS) drawing.end = until;
      else {
        closeDraw();
        drawing = { start: p.stamp, end: until };
      }
    } else closeDraw();
    if (p.voltage < OUTAGE_BELOW_V && meterAlive(p.stamp)) {
      // The grid-side meter is alive, so the grid is up: the inverter is cut off from it, which is not load-shedding.
      close();
      closeDraw();
      day.isolatedMinutes = (day.isolatedMinutes ?? 0) + Math.round(hours * 60);
      if (iso && p.stamp <= iso.end + GAP_MS) iso.end = until;
      else {
        closeIso();
        iso = { start: p.stamp, end: until };
      }
      return;
    }
    closeIso();
    if (p.voltage < OUTAGE_BELOW_V) {
      const kwh = p.homeW === null ? null : (p.homeW * hours) / 1000;
      if (open && p.stamp <= open.end + GAP_MS) {
        open.end = until;
        if (kwh !== null) open.homeKwh = (open.homeKwh ?? 0) + kwh;
      } else {
        close();
        open = { start: p.stamp, end: until, homeKwh: kwh };
      }
      return;
    }
    close();
    day.bandHours[voltageBand(p.voltage)] += hours;
    day.voltage = day.voltage
      ? { ...day.voltage, min: Math.min(day.voltage.min, p.voltage), max: Math.max(day.voltage.max, p.voltage) }
      : { min: p.voltage, max: p.voltage, avg: p.voltage };
    weighted += p.voltage * hours;
    weight += hours;
  });
  close();
  closeDraw();
  closeIso();
  if (day.voltage && weight > 0) day.voltage.avg = weighted / weight;
  const loads = sorted.filter((p) => p.loadPct != null),
    temps = sorted.filter((p) => p.tempC != null && p.tempC > 0);
  if (loads.length || temps.length)
    day.inverter = {
      peakLoadPct: loads.length ? Math.max(...loads.map((p) => p.loadPct!)) : null,
      hoursAbove80: loads.filter((p) => p.loadPct! > 80).length * (NOMINAL_MS / 3_600_000),
      maxTempC: temps.length ? Math.max(...temps.map((p) => p.tempC!)) : null,
      avgTempC: temps.length ? temps.reduce((n, p) => n + p.tempC!, 0) / temps.length : null,
    };
  return day;
}

export type GridTotals = {
  outages: number;
  downHours: number;
  daysWithOutage: number;
  longest: Outage | null;
  carriedKwh: number | null;
  avgVoltage: number | null;
  lowestVoltage: number | null;
  outOfBandHours: number;
  coveredDays: number;
  /** Cuts where no meter data was around, so only the inverter vouches for them. */
  unconfirmed: number;
  /** Hours the inverter had no mains while the grid was live. */
  isolatedHours: number;
};

export function gridTotals(days: GridDay[]): GridTotals {
  const outages = days.flatMap((d) => d.outages),
    volts = days.filter((d) => d.voltage),
    weight = volts.reduce((n, d) => n + Math.max(d.coveredHours - d.downMinutes / 60, 0.01), 0);
  return {
    outages: outages.length,
    downHours: days.reduce((n, d) => n + d.downMinutes, 0) / 60,
    daysWithOutage: days.filter((d) => d.outages.length).length,
    longest: outages.reduce<Outage | null>((best, o) => (!best || o.minutes > best.minutes ? o : best), null),
    carriedKwh: days.some((d) => d.carriedKwh !== null) ? days.reduce((n, d) => n + (d.carriedKwh ?? 0), 0) : null,
    avgVoltage: volts.length
      ? volts.reduce((n, d) => n + d.voltage!.avg * Math.max(d.coveredHours - d.downMinutes / 60, 0.01), 0) / weight
      : null,
    lowestVoltage: volts.length ? Math.min(...volts.map((d) => d.voltage!.min)) : null,
    outOfBandHours: days.reduce((n, d) => n + d.bandHours.critical + d.bandHours.low + d.bandHours.high, 0),
    coveredDays: days.length,
    unconfirmed: outages.filter((o) => o.confirmed === false).length,
    isolatedHours: days.reduce((n, d) => n + (d.isolatedMinutes ?? 0), 0) / 60,
  };
}

const hoursText = (h: number) => (h < 1 ? `${Math.round(h * 60)} minutes` : `${h.toFixed(1)} hours`);

/** One plain sentence about how steady the grid has been. */
export function gridVerdict(totals: GridTotals, spanDays: number) {
  if (!totals.coveredDays) return null;
  if (!totals.outages) {
    return `No power cuts recorded in the last ${spanDays} days${totals.outOfBandHours >= 1 ? `, but voltage was outside the safe band for ${hoursText(totals.outOfBandHours)}` : ', and voltage stayed in the safe band'}.${totals.isolatedHours >= 0.1 ? ` The inverter had no mains for ${hoursText(totals.isolatedHours)} while the grid was live (not counted).` : ''}`;
  }
  const carried =
    totals.carriedKwh === null
      ? ''
      : ` The battery and solar carried the house for ${totals.carriedKwh.toFixed(1)} kWh of that.`;
  const unconfirmed = totals.unconfirmed
    ? ` ${totals.unconfirmed} of them could not be checked against the Tuya meter.`
    : '';
  const isolated =
    totals.isolatedHours >= 0.1
      ? ` Another ${hoursText(totals.isolatedHours)} the inverter had no mains while the grid was live (not counted).`
      : '';
  return `${totals.outages} power ${totals.outages === 1 ? 'cut' : 'cuts'} in ${spanDays} days, ${hoursText(totals.downHours)} without grid power.${carried}${unconfirmed}${isolated}`;
}
