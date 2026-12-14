import { getOwnerUser } from '@/lib/owner-auth';
import { tomorrowPlan } from '@/lib/solar-forecast';

// Tomorrow's expected solar output, from the Open-Meteo sunshine forecast and your array's own recent results.
export async function GET() {
  if (!(await getOwnerUser())) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const plan = await tomorrowPlan();
    return plan ? Response.json({ plan }) : Response.json({ error: 'No forecast for tomorrow yet.' }, { status: 503 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Forecast unavailable' }, { status: 503 });
  }
}
