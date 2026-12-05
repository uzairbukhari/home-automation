'use client';
import { BatteryMedium, PlugZap } from 'lucide-react';
import type { DessSnapshot } from '@/lib/providers/dessmonitor';
import { batteryWatts } from '@/lib/energy-flow';

const read = (live: DessSnapshot | null | undefined, metric: string) =>
  live?.readings.find((r) => r.metric === metric)?.value ?? null;
const watts = (w: number) =>
  Math.abs(w) >= 1000 ? `${(Math.abs(w) / 1000).toFixed(2)} kW` : `${Math.round(Math.abs(w))} W`;

/** The first thing on the Battery and Grid pages: one big answer, then the live numbers behind it. */
export function StatusHero({
  kind,
  live,
  reserve,
  capacity,
}: {
  kind: 'battery' | 'grid';
  live: DessSnapshot | null | undefined;
  reserve?: number;
  capacity?: number;
}) {
  if (!live)
    return (
      <section className="status-hero" aria-busy="true">
        <p className="status-hero-title">Loading live readings…</p>
      </section>
    );
  if (kind === 'grid') {
    const volts = read(live, 'grid_voltage'),
      power = read(live, 'grid_power'),
      down = volts !== null && volts < 100,
      low = volts !== null && !down && volts < 207,
      high = volts !== null && volts > 243;
    const title = volts === null ? 'Grid status unknown' : down ? 'Inverter has no grid input' : 'Grid is on',
      note = down
        ? 'The battery and solar are running the home. This only reads the inverter: a live grid with an open breaker looks the same.'
        : low
          ? 'Voltage is low. Sensitive appliances may struggle.'
          : high
            ? 'Voltage is high. Consider switching sensitive appliances off.'
            : 'Voltage is in the safe range (207–243 V).';
    return (
      <section className="status-hero" data-tone={down || low || high ? 'warn' : 'good'}>
        <span className="status-hero-icon" aria-hidden="true">
          <PlugZap />
        </span>
        <div className="status-hero-text">
          <small>{title}</small>
          <p className="status-hero-title">
            {down ? 'No mains at the inverter' : power !== null ? `Importing ${watts(power)}` : 'Waiting for a reading'}
          </p>
          <span>{note}</span>
        </div>
        <dl className="status-hero-stats">
          <div>
            <dt>Voltage</dt>
            <dd>{volts === null ? '—' : `${Math.round(volts)} V`}</dd>
          </div>
          <div>
            <dt>Frequency</dt>
            <dd>{read(live, 'grid_frequency') === null ? '—' : `${read(live, 'grid_frequency')?.toFixed(1)} Hz`}</dd>
          </div>
        </dl>
      </section>
    );
  }
  const soc = read(live, 'battery_soc'),
    flow = batteryWatts(
      read(live, 'battery_voltage'),
      read(live, 'battery_charge_current'),
      read(live, 'battery_discharge_current'),
    ),
    below = soc !== null && reserve !== undefined && soc < reserve,
    usable = soc !== null && capacity ? (Math.max(0, soc - (reserve ?? 0)) / 100) * capacity : null,
    home = read(live, 'home_power');
  const hours = usable !== null && home && home > 0 && flow <= 0 ? (usable * 1000) / home : null;
  return (
    <section className="status-hero" data-tone={below ? 'warn' : 'good'}>
      <span className="status-hero-icon" aria-hidden="true">
        <BatteryMedium />
      </span>
      <div className="status-hero-text">
        <small>{flow > 20 ? 'Charging' : flow < -20 ? 'Discharging' : 'Idle'}</small>
        <p className="status-hero-title">{soc === null ? 'No reading' : `${Math.round(soc)}% charged`}</p>
        <span>
          {soc === null
            ? 'Waiting for a reading.'
            : below
              ? `Below your ${reserve}% reserve. The home runs on mains until solar recharges it.`
              : `${reserve !== undefined ? `${Math.round(soc - reserve)} points above your ${reserve}% reserve.` : 'Healthy level.'}`}
        </span>
      </div>
      <dl className="status-hero-stats">
        <div>
          <dt>Flow</dt>
          <dd>{Math.abs(flow) < 20 ? 'Idle' : `${flow > 0 ? '+' : '−'}${watts(flow)}`}</dd>
        </div>
        {usable !== null && (
          <div>
            <dt>Usable now</dt>
            <dd>{usable.toFixed(1)} kWh</dd>
          </div>
        )}
        {hours !== null && (
          <div>
            <dt>Runs home for</dt>
            <dd>~{hours < 1 ? '<1' : Math.round(hours)} h</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
