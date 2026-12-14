import { ARRAY_KW, SITE } from './costs';
import { database } from './jobs';
import { localDate, shiftDate } from './measurements';

/** One day of sunshine energy from Open-Meteo, in MJ per square metre. */
export type RadiationDay = { date: string; mj: number };
export type SolarDay = { date: string; kwh: number };
export type PlanLevel = 'good' | 'mixed' | 'poor';
export type TomorrowPlan = {
  date: string;
  forecastKwh: number;
  typicalKwh: number | null;
  ratio: number | null;
  level: PlanLevel;
  /** kWh per MJ/m2 fitted on recent days; false when there was too little history and a typical array efficiency was used. */
  calibrated: boolean;
  verdict: string;
};

/** Rough fallback: 1 kWh/m2 is 3.6 MJ/m2, and a clean array turns about 75% of its rating into output. */
const DEFAULT_KWH_PER_MJ = (ARRAY_KW * 0.75) / 3.6;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b),
    mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Your array's own output per unit of sunshine, from recent days. The median ignores outage and clipping days. */
export function calibrate(radiation: RadiationDay[], solar: SolarDay[]) {
  const kwhByDate = new Map(solar.map((d) => [d.date, d.kwh])),
    ratios = radiation.flatMap((r) => {
      const kwh = kwhByDate.get(r.date);
      return kwh !== undefined && kwh > 0 && r.mj > 3 ? [kwh / r.mj] : [];
    });
  return ratios.length >= 7 ? { kwhPerMj: median(ratios), calibrated: true } : { kwhPerMj: DEFAULT_KWH_PER_MJ, calibrated: false };
}

export function buildPlan(radiation: RadiationDay[], solar: SolarDay[], tomorrow: string): TomorrowPlan | null {
  const day = radiation.find((r) => r.date === tomorrow);
  if (!day) return null;
  const { kwhPerMj, calibrated } = calibrate(radiation.filter((r) => r.date < tomorrow), solar),
    forecastKwh = day.mj * kwhPerMj,
    recent = solar.filter((d) => d.date < tomorrow && d.kwh > 0).slice(-14).map((d) => d.kwh),
    typicalKwh = recent.length >= 5 ? median(recent) : null,
    ratio = typicalKwh ? forecastKwh / typicalKwh : null,
    level: PlanLevel = ratio === null ? (forecastKwh >= 10 ? 'good' : forecastKwh >= 5 ? 'mixed' : 'poor') : ratio >= 0.85 ? 'good' : ratio >= 0.55 ? 'mixed' : 'poor';
  return { date: tomorrow, forecastKwh, typicalKwh, ratio, level, calibrated, verdict: planVerdict(forecastKwh, typicalKwh, level) };
}

export function planVerdict(forecastKwh: number, typicalKwh: number | null, level: PlanLevel) {
  const expect = `about ${forecastKwh.toFixed(1)} kWh of solar${typicalKwh ? ` against a usual ${typicalKwh.toFixed(1)}` : ''}`;
  if (level === 'good') return `Tomorrow looks sunny: ${expect}. A good day to run heavy loads at midday.`;
  if (level === 'mixed') return `Tomorrow looks mixed: ${expect}. Keep heavy loads for the sunniest hours.`;
  return `Tomorrow looks poor: ${expect}. Charge the battery tonight if you can and keep heavy loads small.`;
}

type Forecast = { daily?: { time: string[]; shortwave_radiation_sum: Array<number | null> } };
let cached: { at: number; days: RadiationDay[] } | null = null;

/** Daily sunshine for the last 30 days and the next two, from Open-Meteo (free, no key). Cached for three hours. */
export async function fetchRadiation(fetcher: typeof fetch = fetch): Promise<RadiationDay[]> {
  if (cached && Date.now() - cached.at < 3 * 3600_000) return cached.days;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${SITE.latitude}&longitude=${SITE.longitude}&past_days=30&forecast_days=2&daily=shortwave_radiation_sum&timezone=Asia%2FKarachi`,
    response = await fetcher(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
  const data = (await response.json()) as Forecast;
  if (!data.daily) throw new Error('Weather service sent no daily data');
  const days = data.daily.time.flatMap((date, i) => (data.daily!.shortwave_radiation_sum[i] === null ? [] : [{ date, mj: data.daily!.shortwave_radiation_sum[i]! }]));
  cached = { at: Date.now(), days };
  return days;
}

async function recentSolar(today: string): Promise<SolarDay[]> {
  const rows = await database()
    .prepare("SELECT period,solar_kwh,solar_source FROM solar_energy_periods WHERE period_type='day' AND period>=? AND period<? AND solar_kwh IS NOT NULL ORDER BY period")
    .bind(shiftDate(today, -30), today)
    .all<{ period: string; solar_kwh: number; solar_source: string }>(),
    byDate = new Map<string, number>();
  for (const r of rows.results) if (r.solar_source.startsWith('provider:') || r.solar_source === 'counter') byDate.set(r.period, (byDate.get(r.period) ?? 0) + r.solar_kwh);
  return [...byDate].map(([date, kwh]) => ({ date, kwh }));
}

export async function tomorrowPlan(today = localDate()): Promise<TomorrowPlan | null> {
  const [radiation, solar] = await Promise.all([fetchRadiation(), recentSolar(today)]);
  return buildPlan(radiation, solar, shiftDate(today, 1));
}
