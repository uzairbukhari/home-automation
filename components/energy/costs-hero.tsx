'use client';
import { Wallet } from 'lucide-react';
import { billForecast } from '@/lib/costs';
import { localDate } from '@/lib/measurements';

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;

/** The first thing on the Costs page: the projected energy charge and how close the next price slab is. */
export function CostsHero({
  gridKwh,
  from,
  savedRs,
}: {
  gridKwh: number | null;
  from?: string;
  savedRs?: number | null;
}) {
  const f = billForecast(gridKwh, from ?? '', localDate());
  if (!f) return null;
  const limit = f.slabMax,
    pct = limit ? Math.min(100, (f.projectedKwh / limit) * 100) : 100,
    warn = f.crossesNext;
  return (
    <section className="status-hero costs-hero" data-tone={warn ? 'warn' : 'good'}>
      <span className="status-hero-icon" aria-hidden="true">
        <Wallet />
      </span>
      <div className="status-hero-text">
        <small>
          Bill outlook · day {f.elapsedDays} of {f.cycleDays}
        </small>
        <p className="status-hero-title">{rs(f.energyCost)}</p>
        <span>Projected energy charge this cycle, before taxes and fixed fees.</span>
      </div>
      <dl className="status-hero-stats">
        <div>
          <dt>Units so far</dt>
          <dd>{Math.round(f.usedKwh)}</dd>
        </div>
        <div>
          <dt>Projected units</dt>
          <dd>{Math.round(f.projectedKwh)}</dd>
        </div>
        {savedRs != null && savedRs > 0 && (
          <div>
            <dt>Saved by solar</dt>
            <dd>{rs(savedRs)}</dd>
          </div>
        )}
      </dl>
      {limit && (
        <div
          className="slab-meter"
          role="img"
          aria-label={`${Math.round(f.projectedKwh)} of ${limit} units before the next price slab`}
        >
          <div className="slab-meter-labels">
            <span>
              {Math.round(f.projectedKwh)} of {limit} units
            </span>
            <span data-warn={warn || undefined}>
              {f.unitsToNext !== null ? `${Math.round(f.unitsToNext)} units to the next slab` : ''}
            </span>
          </div>
          <div className="slab-meter-track">
            <span style={{ width: `${pct}%` }} data-warn={warn || undefined} />
          </div>
        </div>
      )}
    </section>
  );
}
