'use client';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BatteryCharging, CircleCheck, Hourglass, Repeat2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useJson } from '@/lib/client-data';
import type { BatteryStats } from '@/lib/day-stats';
import type { EnergyReport } from '@/lib/solar-energy';

const num = (v: number | null | undefined, digits = 1) => (v == null ? '—' : v.toLocaleString('en', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const tick = { fill: 'var(--muted-foreground)', fontSize: 11 };

function Tile({ icon: Icon, label, value, unit, note, children }: { icon: typeof Repeat2; label: string; value: string; unit?: string; note: string; children?: React.ReactNode }) {
  return <div className="health-tile"><div className="health-tile-top"><Icon aria-hidden="true" /><span>{label}</span></div><strong>{value}{unit && <small> {unit}</small>}</strong>{children}<p>{note}</p></div>;
}

const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
const endText = (ym: string | null | undefined) => (ym ? new Date(`${ym}-01T00:00:00Z`).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null);

/** Plain-words battery health: warranty, capacity, a typical day, daily use and lifetime totals. */
export function BatteryHealth({ capacity }: { capacity: number }) {
  const { data: stats = null, error } = useJson<BatteryStats & { error?: string }>('/api/solar/battery', 'Battery statistics are unavailable');
  const used = stats?.warrantyUsedPct ?? null, cap = stats?.capacity, day = stats?.typicalDay;
  const good = !cap || cap.status === 'steady' || cap.status === 'learning';
  const ends = endText(stats?.warrantyEnds);
  const avg = day?.avgUsedKwh ?? null;
  const vs = cap?.vsFirstPct == null ? null : Math.round(cap.vsFirstPct);
  const gap = stats?.chargedKwh != null && stats?.dischargedKwh != null && stats.dischargedKwh > stats.chargedKwh * 1.05;
  return (
    <Card className="system-report-card battery-health-card">
      <div className="report-card-heading"><div><span className="eyebrow">Battery health</span><h3>{good ? 'Your battery is in good shape' : 'Your battery is wearing a little'}</h3></div><BatteryCharging /></div>
      {error && <p className="report-error" role="status">{error}</p>}
      {stats?.cycles != null && <p className="report-footnote" style={{ marginTop: 0 }}>{num(used, 0)}% of its warranty used{cap?.status === 'learning' ? '. Still learning how much it holds.' : cap?.status === 'steady' ? ', and it still holds about as much as when new.' : '.'}</p>}
      <div className="health-tiles">
        <Tile icon={Repeat2} label="Warranty used" value={num(stats?.cycles, 0)} unit={`of ${(stats?.warrantyCycles ?? 3000).toLocaleString('en')} cycles`} note={stats?.cycles == null ? 'Waiting for recorded battery readings.' : `${ends ? `At about ${num(stats.cyclesPerDay, 1)} cycles a day, they last until around ${ends}. ` : ''}One cycle means ${num(capacity, 1)} kWh taken out, a full battery's worth.`}>
          <div className="warranty-meter" role="img" aria-label={`${num(used, 1)} percent of the cycle warranty used`}><span style={{ width: `${Math.max(1.5, Math.min(100, used ?? 0))}%` }} /></div>
        </Tile>
        <Tile icon={CircleCheck} label="How much it holds" value={cap?.headline ?? '—'} note={cap?.estimatedKwh == null ? `It measures on evenings with no sun and no charging, when only the battery runs the house: ${cap?.samples ?? 0} of ${cap?.needed ?? 5} found so far. Past days are being re-read, so this fills in over the next day or two, then grows by about one a night.` : `About ${num(cap.estimatedKwh, 1)} kWh${vs == null ? '' : vs === 0 ? ', the same as in the first month' : `, ${Math.abs(vs)}% ${vs < 0 ? 'less' : 'more'} than in ${monthName(cap.months[0].month)}`}. Measured on ${cap.samples} evenings with no charging.`} />
        <Tile icon={Hourglass} label="A typical day" value={day?.chargesUpToPct == null ? '—' : `${num(day.chargesUpToPct, 0)}% → ${num(day.dropsToPct, 0)}%`} note={!day?.days ? 'Needs a few days of readings.' : `Reached full on ${day.fullDays} of the last ${day.days} days. Hit your reserve on ${day.reserveDays}.`} />
      </div>
      {Boolean(stats?.daily.length) && <div className="health-chart"><span>Used from the battery each day · last {stats!.daily.length} days{avg != null ? ` · about ${num(avg, 1)} kWh a day` : ''}</span>
        <div className="health-chart-body"><ResponsiveContainer width="100%" height="100%"><BarChart data={stats!.daily} margin={{ left: 0, right: 8, top: 8 }}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 7" /><XAxis dataKey="date" tick={tick} tickFormatter={d => String(d).slice(5)} minTickGap={24} /><YAxis tick={tick} width={34} />{avg != null && <ReferenceLine y={avg} stroke="var(--muted-foreground)" strokeDasharray="4 4" />}<Tooltip cursor={{ fill: 'var(--foreground)', fillOpacity: 0.06 }} contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 14, color: 'var(--foreground)' }} formatter={(n) => [`${num(Number(n), 1)} kWh`, 'Used']} labelFormatter={d => String(d)} /><Bar dataKey="dischargedKwh" fill="var(--energy-battery)" radius={[5, 5, 0, 0]} maxBarSize={22} isAnimationActive={false} /></BarChart></ResponsiveContainer></div></div>}
      <div className="system-stats">
        <div><span>Put in, as counted{stats?.since ? ` since ${stats.since}` : ''}</span><strong>{num(stats?.chargedKwh, 0)} kWh</strong></div>
        {gap && stats?.chargedEstimateKwh != null && <div><span>Probably really put in (estimate)</span><strong>~{num(stats.chargedEstimateKwh, 0)} kWh</strong></div>}
        <div><span>Taken out of the battery</span><strong>{num(stats?.dischargedKwh, 0)} kWh</strong></div>
        <div><span>Days tracked</span><strong>{stats?.trackedDays ?? '—'}</strong></div>
      </div>
      <p className="report-footnote">{gap ? 'More cannot come out than went in, so the charging figure is too low: the inverter misses part of the charging current (small currents and the solar-to-battery path). The estimate works backwards from what came out, allowing 3% loss each way; the counted figure is left as measured. ' : ''}Your battery does not report its own health, so the app works it out from the inverter&apos;s readings. Treat it as a guide.</p>
    </Card>
  );
}

/** Charge and discharge totals for the chosen period (History tab). */
export function BatteryPeriod({ report, rangeLabel, reserve }: { report?: EnergyReport; rangeLabel: string; reserve: number }) {
  return (
    <Card className="system-report-card battery-health-card">
      <div className="report-card-heading"><div><span className="eyebrow">Battery · {rangeLabel}</span><h3>Energy in and out</h3></div><BatteryCharging /></div>
      <div className="system-stats">
        <div><span>Put in</span><strong>{num(report?.batteryChargeKwh, 1)} kWh</strong></div>
        <div><span>Taken out</span><strong>{num(report?.batteryDischargeKwh, 1)} kWh</strong></div>
        <div><span>Charge level ranged</span><strong>{report?.socMin == null ? '—' : `${num(report.socMin, 0)}–${num(report.socMax, 0)}%`}</strong></div>
        <div><span>Time at reserve ({reserve}%)</span><strong>{num(report?.hoursAtReserve, 1)} h</strong></div>
      </div>
    </Card>
  );
}
