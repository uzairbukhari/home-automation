import { getOwnerUser } from '@/lib/owner-auth';
import { activityFeed } from '@/lib/activity-feed';

const headers = { 'cache-control': 'private, no-store' };
export async function GET(request: Request) {
  const user = await getOwnerUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  const q = new URL(request.url).searchParams, before = q.get('before') ?? undefined;
  if (before && Number.isNaN(Date.parse(before))) return Response.json({ error: 'Invalid cursor' }, { status: 400, headers });
  try { return Response.json(await activityFeed(user.userId, { routine: q.get('routine') === '1', before }), { headers }); } catch { return Response.json({ error: 'Activity is unavailable' }, { status: 502, headers }); }
}
