import { headers } from 'next/headers';
import { env } from '@/lib/env';
import { getOwnerUser } from '@/lib/owner-auth';
import { RENEW_WITHIN_DAYS, SESSION_DAYS, bearerToken, sessionRemainingMs, signSession } from '@/lib/session';

// The app calls this on every start and from its background job. When its token is close to
// expiring it gets a fresh one, so a signed-in app never silently signs itself out.
export async function GET() {
  const user = await getOwnerUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: { 'cache-control': 'no-store' } });
  const secret = (env as unknown as Record<string, unknown>).SESSION_SECRET;
  const remaining = sessionRemainingMs(bearerToken((await headers()).get('authorization')));
  const body: Record<string, unknown> = { accountId: user.userId };
  if (typeof secret === 'string' && remaining !== null && remaining < RENEW_WITHIN_DAYS * 86_400_000) {
    body.token = await signSession({ userId: user.userId, email: user.email }, secret);
    body.expiresInDays = SESSION_DAYS;
  }
  return Response.json(body, { headers: { 'cache-control': 'private, no-store' } });
}
