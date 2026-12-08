'use client';
import { ChartCard } from './chart-card';
import { useJson } from '@/lib/client-data';
import { localDate, shiftDate } from '@/lib/measurements';
import { selfSufficiency } from '@/lib/energy-insights';
import type { ReportsSnapshot } from '@/lib/solar-types';

const kwh = (n: number | null | undefined) => (n == null ? '—' : `${n.toFixed(1)} kWh`);

/** What the sun did today, set against yesterday and the past week's average. */
export function SolarStats() {
  const { data } = useJson<ReportsSnapshot>('/api/solar/reports', 'Solar totals are unavailable');
  if (!data) return null;
  const today = localDate(),
    on = (date: string) => data.calendar.find((bucket) => bucket.date === date)?.solar ?? null,
    now = data.production.today ?? data.today.solarKwh,
    yesterday = on(shiftDate(today, -1)),
    recent = [1, 2, 3, 4, 5, 6, 7].map((back) => on(shiftDate(today, -back))).filter((v): v is number => v != null && v > 0),
    average = recent.length >= 3 ? recent.reduce((sum, v) => sum + v, 0) / recent.length : null,
    pct = now != null && yesterday ? Math.round(((now - yesterday) / yesterday) * 100) : null,
    share = selfSufficiency(data.today.homeKwh, data.today.gridKwh),
    peak = data.today.peakSolarW,
    verdict =
      pct === null
        ? null
        : pct === 0
          ? 'Same as yesterday.'
          : `${Math.abs(pct)}% ${pct > 0 ? 'above' : 'below'} yesterday (${kwh(yesterday)}).` +
            (average != null && now != null ? ` The week's daily average is ${kwh(average)}.` : ''),
    items: Array<[string, string, string]> = [
      ['Made today', kwh(now), 'solar'],
      ['Peak power', peak == null ? '—' : `${(peak / 1000).toFixed(2)} kW`, 'solar'],
      ['Solar share of home use', share === null ? '—' : `${share}%`, 'saving'],
      ['Month so far', kwh(data.production.month), 'solar'],
      ['Home used today', kwh(data.today.homeKwh), 'home'],
      ['From the grid', kwh(data.today.gridKwh), 'grid'],
    ];
  return (
    <ChartCard
      eyebrow="Solar"
      title="Today's yield"
      verdict={verdict}
      footnote="Solar share is the part of today's home use that did not come from the grid."
    >
      <div className="headline-numbers">
        {items.map(([label, value, tone]) => (
          <div key={label} data-tone={tone}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    </ChartCard>
  );
}
