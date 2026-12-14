'use client';
import { CloudSun } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useJson } from '@/lib/client-data';
import type { TomorrowPlan } from '@/lib/solar-forecast';

/** What tomorrow's weather means for solar, in one line, next to the battery card. */
export function TomorrowPlanCard() {
  const { data, error } = useJson<{ plan: TomorrowPlan }>('/api/solar/forecast');
  const plan = data?.plan;
  if (!plan || error) return null;
  return (
    <Card className="panel tonight-card" data-tone={plan.level === 'poor' ? 'warn' : undefined}>
      <div className="metric-top">
        <span className="metric-label">
          <CloudSun aria-hidden="true" />
          Tomorrow&rsquo;s solar
        </span>
      </div>
      <p className="verdict">{plan.verdict}</p>
      {!plan.calibrated && <p className="source-note">Estimated with a typical array; it sharpens after a week of readings.</p>}
    </Card>
  );
}
