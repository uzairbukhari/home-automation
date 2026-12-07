import { getOwnerUser } from '@/lib/owner-auth';
import { registerPushToken, removePushToken, serviceAccount } from '@/lib/push';

async function tokenFrom(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  return typeof body?.token === 'string' && body.token.length > 20 && body.token.length < 4096 ? body.token : null;
}

/** The app registers its Firebase token here. `enabled` tells the app whether the server can send push at all. */
export async function POST(request: Request) {
  const user = await getOwnerUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const token = await tokenFrom(request);
  if (!token) return Response.json({ error: 'Invalid token' }, { status: 400 });
  await registerPushToken(user.userId, token);
  return Response.json({ ok: true, enabled: serviceAccount() !== null }, { headers: { 'cache-control': 'no-store' } });
}

export async function DELETE(request: Request) {
  const user = await getOwnerUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const token = await tokenFrom(request);
  if (token) await removePushToken(token);
  return Response.json({ ok: true });
}
