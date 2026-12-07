// The caller's address as the host reports it. Vercel sets x-forwarded-for / x-real-ip,
// Cloudflare sets cf-connecting-ip; without one of them every caller would share one lockout bucket.
export function clientIp(request: Request): string {
  const h = request.headers;
  const forwarded = h.get('x-forwarded-for')?.split(',')[0]?.trim();
  return h.get('cf-connecting-ip')?.trim() || forwarded || h.get('x-real-ip')?.trim() || 'unknown';
}
