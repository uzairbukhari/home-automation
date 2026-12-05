import { getOwnerUser, sameOrigin } from '@/lib/owner-auth';
import { loadGuardStatus, saveLoadGuard, validateGuard } from '@/lib/load-guard';

const headers = { 'cache-control': 'private, no-store' };
export async function GET() {
  if (!await getOwnerUser()) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  try { return Response.json(await loadGuardStatus(), { headers }); } catch { return Response.json({ error: 'Unavailable' }, { status: 502, headers }); }
}
export async function POST(request: Request) {
  const user = await getOwnerUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  if (!sameOrigin(request)) return Response.json({ error: 'Forbidden' }, { status: 403, headers });
  let config; try { config = validateGuard(await request.json().catch(() => null)); } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400, headers }); }
  try { return Response.json(await saveLoadGuard(user.userId, config), { headers }); } catch { return Response.json({ error: 'Could not save' }, { status: 502, headers }); }
}
