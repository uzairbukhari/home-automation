import { getOwnerUser } from '@/lib/owner-auth';
import { readLiveReading } from '@/lib/live-reading';

// Owner-only: the newest reading the home bridge pushed, with its age in seconds.
export async function GET() {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const reading = await readLiveReading();
  return Response.json(reading ? { ...reading, ageSeconds: Math.round((Date.now() - Date.parse(reading.at)) / 1000) } : { reading: null }, { headers: { 'cache-control': 'private, no-store' } });
}
