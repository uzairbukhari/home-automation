import { ChartCard } from './chart-card';
import { moneySplit } from '@/lib/costs';

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;

/** Where the money goes: monitored appliances by estimated cost, with the unmonitored remainder shown honestly. */
export function MoneySplit({
  devices,
  unmonitoredKwh,
}: {
  devices: Parameters<typeof moneySplit>[0];
  unmonitoredKwh: number | null | undefined;
}) {
  const { rows } = moneySplit(devices, unmonitoredKwh);
  if (!rows.length) return null;
  return (
    <ChartCard
      eyebrow="Where your money goes"
      title="Appliances ranked by cost"
    >
      <ul className="money-split">
        {rows.map((r) => (
          <li key={r.id} data-unmonitored={r.unmonitored ? 'true' : undefined}>
            <div>
              <strong>{r.name}</strong>
              <span>
                {rs(r.cost)} · {r.kwh.toFixed(1)} kWh · {Math.round(r.share * 100)}%
              </span>
            </div>
            <div className="rank-bar" role="presentation">
              <i
                style={{
                  width: `${Math.max(2, r.share * 100)}%`,
                  background: r.unmonitored ? 'var(--muted-foreground)' : 'var(--flow-home)',
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
