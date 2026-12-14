'use client';
import { useEffect, useState } from 'react';
import { readJson } from '@/lib/client-data';
import { useUrlState } from '@/hooks/use-app-navigation';
import { LoadingCards } from './presentation';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartCard } from './energy/chart-card';
import { MoneySplit } from './energy/money-split';
import { SERIES, chartTick, chartTooltip, tooltipTrigger } from '@/lib/chart-theme';
import type { energyReports } from '@/lib/reports';
type Report = Awaited<ReturnType<typeof energyReports>>;
const number = (v: number | null | undefined) =>
  v == null ? '—' : v.toLocaleString('en-PK', { maximumFractionDigits: 2 });
function TypicalDay({ days, hours }: { days: number; hours: NonNullable<Report['typicalDay']> }) {
  const data = hours.map((h) => ({ hour: h.hour, home: h.homeW, solar: h.solarW }));
  return (
    <ChartCard
      eyebrow="Typical day"
      title="Average power by hour"
      footnote={`Averaged over ${days} ${days === 1 ? 'day' : 'days'} of stored readings · Asia/Karachi hours`}
    >
      <div className="main-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ left: 0, right: 18, top: 20 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 7" />
            <XAxis
              dataKey="hour"
              type="number"
              domain={[0, 23]}
              ticks={[0, 6, 12, 18, 23]}
              tickFormatter={(h) => `${String(h).padStart(2, '0')}:00`}
              tick={chartTick}
            />
            <YAxis tickFormatter={(n) => String(n / 1000)} unit=" kW" tick={chartTick} />
            <Tooltip
              trigger={tooltipTrigger()}
              labelFormatter={(h) => `${String(h).padStart(2, '0')}:00`}
              formatter={(n) => `${(Number(n) / 1000).toFixed(2)} kW`}
              contentStyle={chartTooltip}
            />
            <Line
              name="Home"
              dataKey="home"
              stroke={SERIES.home}
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              name="Solar"
              dataKey="solar"
              stroke={SERIES.solar}
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="series-controls" aria-label="Legend">
        <span>
          <span style={{ background: SERIES.home }} />
          Home
        </span>
        <span>
          <span style={{ background: SERIES.solar }} />
          Solar
        </span>
      </div>
    </ChartCard>
  );
}
const rupees = (v: number | null | undefined) => (v == null ? '—' : 'Rs ' + Math.round(v).toLocaleString('en-PK'));
const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export function ReportScreen() {
  const [back, setBack] = useUrlState('back', '0'),
    [loading, setLoading] = useState(true),
    [report, setReport] = useState<Report | null>(null),
    [error, setError] = useState('');
  const steps = Math.max(0, Math.min(36, Number(back) || 0)),
    params = new URLSearchParams({ range: 'cycle', back: String(steps) }).toString();
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setLoading(true);
    });
    readJson<Report>('/api/reports?' + params)
      .then((data) => {
        if (active) {
          setReport(data);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError(String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [params]);
  const bill = report?.bill;
  const body = (
    <section className="panel feature-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Billing</span>
          <h2>Billing cycle</h2>
        </div>
        <a className="secondary-action" href={'/api/reports?' + params + '&format=csv'}>
          Export CSV
        </a>
      </div>
      <div className="cycle-picker" role="group" aria-label="Billing cycle">
        <button type="button" onClick={() => setBack(String(steps + 1))} disabled={steps >= 36} aria-label="Previous billing cycle">
          ‹
        </button>
        <div>
          <strong>{bill ? bill.label : 'Loading'}</strong>
          <small>
            {bill ? `${dayLabel(bill.cycleFrom)} – ${dayLabel(bill.cycleTo)}` : ''}
            {bill && steps === 0 ? ' · current' : ''}
          </small>
          {bill && steps === 0 && (
            <span className="cycle-progress" role="img" aria-label={`Day ${bill.daysCovered} of ${bill.cycleDays}`}>
              <i style={{ width: `${Math.min(100, (bill.daysCovered / Math.max(1, bill.cycleDays)) * 100)}%` }} />
            </span>
          )}
          {bill && steps === 0 && (
            <small className="cycle-day">
              Day {bill.daysCovered} of {bill.cycleDays}
            </small>
          )}
        </div>
        <button type="button" onClick={() => setBack(String(steps - 1))} disabled={steps === 0} aria-label="Next billing cycle">
          ›
        </button>
      </div>
      {error && (
        <p role="alert" className="report-error">
          {error}
        </p>
      )}
      {loading && !report && <LoadingCards label="Loading billing cycle" />}
      {report && bill && (
        <div style={{ opacity: loading ? 0.6 : 1 }}>
          <div className="bill-top">
            <div className="bill-hero">
              <span>{bill.current ? 'Current bill' : 'Bill'}</span>
              <strong>{rupees(bill.currentBill)}</strong>
              <small>
                {number(bill.gridKwh)} grid units
                {bill.rate !== null ? ` · Rs ${bill.rate.toFixed(0)} per unit incl. taxes` : ''}
              </small>
              {bill.current && bill.projectedBill !== null && (
                <em>On pace for {rupees(bill.projectedBill)} by the end of the cycle</em>
              )}
            </div>
            <div className="bill-saving">
              <span>{bill.current ? 'Saved by solar so far' : 'Saved by solar'}</span>
              <strong>{rupees(bill.savings)}</strong>
              <small>Bill without solar minus your current bill</small>
              {bill.billWithoutSolar != null && bill.currentBill != null && bill.billWithoutSolar > 0 && (
                <div className="bill-compare" role="img" aria-label="Current bill compared with the bill without solar">
                  <i style={{ width: `${Math.min(100, (bill.currentBill / bill.billWithoutSolar) * 100)}%` }} />
                </div>
              )}
            </div>
          </div>
          <div className="bill-stats">
            <div>
              <span>Bill without solar</span>
              <strong>{rupees(bill.billWithoutSolar)}</strong>
              <small>
                {number((bill.gridKwh ?? 0) + (bill.solarKwh ?? 0))} units
                {bill.rateWithoutSolar != null ? ` at Rs ${Number(bill.rateWithoutSolar).toFixed(0)}` : ''}
              </small>
            </div>
            <div>
              <span>Saved to date</span>
              <strong>{rupees(bill.savedToDate)}</strong>
              <small>
                over {bill.savedCycles} {bill.savedCycles === 1 ? 'billing cycle' : 'billing cycles'}
                {bill.savedCycles > 0 && bill.savedToDate != null ? ` · about ${rupees(bill.savedToDate / bill.savedCycles)} a cycle` : ''}
              </small>
            </div>
          </div>
          <div className="unit-split">
            <div className="unit-split-head">
              <span>Units this cycle</span>
              <strong>{bill.gridKwh === null && bill.solarKwh === null ? '—' : number((bill.gridKwh ?? 0) + (bill.solarKwh ?? 0))}</strong>
              <small>grid plus solar</small>
            </div>
            {(() => {
              const solar = bill.solarKwh ?? 0, grid = bill.gridKwh ?? 0, total = solar + grid;
              const rows: Array<[string, number, string]> = [['From solar', solar, 'var(--energy-solar)'], ['From the grid', grid, 'var(--energy-grid)']];
              return rows.map(([label, kwh, color]) => (
                <div className="unit-split-row" key={label}>
                  <span><i style={{ background: color }} />{label}</span>
                  <strong>{number(kwh)} units{total > 0 ? ` · ${Math.round((kwh / total) * 100)}%` : ''}</strong>
                  <b><u style={{ width: `${total > 0 ? Math.max(1, (kwh / total) * 100) : 0}%`, background: color }} /></b>
                </div>
              ));
            })()}
          </div>
          {report.typicalDay && <TypicalDay days={report.typicalDays} hours={report.typicalDay} />}
          <MoneySplit
            devices={report.devices}
            unmonitoredKwh={report.household.unmonitoredKwh}
          />
          <h3>Appliances</h3>
          <div className="report-table-wrap appliance-table">
            <table className="energy-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Energy kWh</th>
                  <th>Estimated PKR</th>
                  <th>Peak W</th>
                </tr>
              </thead>
              <tbody>
                {[...report.devices]
                  .sort((a, b) => (b.energyKwh ?? -1) - (a.energyKwh ?? -1))
                  .map((d, index) => (
                    <tr key={d.id}>
                      <td>
                        {d.energyKwh !== null ? `${index + 1}. ` : ''}
                        {d.name}
                      </td>
                      <td>{number(d.energyKwh)}</td>
                      <td>{number(d.estimatedCost)}</td>
                      <td>{number(d.peakW)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="mobile-consumers">
            {[...report.devices]
              .sort((a, b) => (b.energyKwh ?? -1) - (a.energyKwh ?? -1))
              .map((d, index) => (
                <article className="consumer-card" key={d.id}>
                  <header>
                    <span>{d.energyKwh === null ? '—' : index + 1}</span>
                    <strong>{d.name}</strong>
                  </header>
                  <dl>
                    {[
                      ['Energy', number(d.energyKwh) + ' kWh'],
                      ['Estimated cost', number(d.estimatedCost) + ' PKR'],
                      ['Peak', number(d.peakW) + ' W'],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
          </div>
        </div>
      )}
    </section>
  );
  return body;
}
