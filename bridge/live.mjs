// Live view: phones watch the inverter through a Server-Sent Events stream. Nothing is stored anywhere; readings go from the relay
// straight to whoever is watching. The relay reads the inverter only while at least one viewer is connected.
import crypto from 'node:crypto';

const sign = (secret, exp) => crypto.createHmac('sha256', secret).update(`live:${exp}`).digest('hex');
// A pass is "<expiry ms>.<hmac>". The app gets one from the server after login (see app/api/live/ticket) and it is only checked when the stream opens.
export const makeTicket = (secret, now = Date.now(), ttlMs = 120_000) => { const exp = now + ttlMs; return `${exp}.${sign(secret, exp)}`; };
export function verifyTicket(ticket, secret, now = Date.now()) {
  if (!secret || typeof ticket !== 'string') return false;
  const [exp, mac] = ticket.split('.');
  if (!/^\d+$/.test(exp ?? '') || Number(exp) < now || !mac) return false;
  const want = Buffer.from(sign(secret, exp)), got = Buffer.from(mac);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

export function createLiveHub({ secret, log = () => {}, keepAliveMs = 15_000 }) {
  const viewers = new Set();
  let loggerUp = false, idleSince = Date.now(), last = null;
  const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const keep = setInterval(() => { for (const res of viewers) res.write(': ping\n\n'); }, keepAliveMs); keep.unref?.();

  function handler(req, res) {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); return; }
    if (url.pathname !== '/live') { res.writeHead(404); res.end(); return; }
    if (!verifyTicket(url.searchParams.get('ticket'), secret)) { res.writeHead(401, { 'content-type': 'text/plain' }); res.end('Live pass expired or invalid'); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no', 'access-control-allow-origin': '*' });
    viewers.add(res); log('viewer connected', viewers.size);
    send(res, 'status', { logger: loggerUp });
    if (last && Date.now() - last.t < 10_000) send(res, 'reading', last.reading);
    req.on('close', () => { viewers.delete(res); if (!viewers.size) idleSince = Date.now(); log('viewer left', viewers.size); });
  }
  return {
    handler,
    viewers: () => viewers.size,
    idleSince: () => (viewers.size ? 0 : idleSince),
    setLogger(up) { loggerUp = up; for (const res of viewers) send(res, 'status', { logger: up }); },
    broadcast(reading) { last = { t: Date.now(), reading }; for (const res of viewers) send(res, 'reading', reading); },
  };
}
