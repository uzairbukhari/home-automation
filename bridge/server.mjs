// Photon bridge: the Eybond Wi-Fi logger connects here instead of the cloud; the bridge asks the inverter for live readings
// (read-only) and pushes them to the Photon app. No dependencies. Settings: see docs/local-bridge.md.
import net from 'node:net';
import { buildQuery, parseReply, parseQpigs } from './pi30.mjs';
import { encode, decode, FC } from './eybond.mjs';
import { relay } from './relay.mjs';
import { runMaster } from './master.mjs';

const PORT = Number(process.env.PORT || 8899), APP_URL = (process.env.APP_URL || '').replace(/\/$/, ''), SECRET = process.env.LIVE_PUSH_SECRET || '';
const POLL_MS = Number(process.env.POLL_MS || 5000), PUSH_MS = Number(process.env.PUSH_MS || 15000), DEBUG = process.env.BRIDGE_DEBUG === '1';
// BRIDGE_MODE=relay (default): forward the logger to the vendor cloud and only log. BRIDGE_MODE=active: also answer and query the inverter locally (needs the cloud to be bypassed).
const MODE = process.env.BRIDGE_MODE || 'relay', [UP_HOST, UP_PORT] = (process.env.UPSTREAM || 'vip1.eybond.com:502').split(':');
const ALLOWED_IPS = (process.env.ALLOWED_IPS || '').split(',').map(s => s.trim()).filter(Boolean);
const log = (...a) => console.log(new Date().toISOString(), ...a);
const hex = b => Buffer.from(b).toString('hex').match(/../g)?.join(' ') ?? '';

let lastPush = 0;
async function push(body) {
  if (!APP_URL || !SECRET) return;
  try {
    const res = await fetch(`${APP_URL}/api/live/push`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-live-secret': SECRET }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!res.ok) log('push failed', res.status); else log('pushed reading', Object.keys(body.data?.raw ?? {}).join(','));
  } catch (error) { log('push error', String(error)); }
}

// Fast-readings interval (seconds, 0 = off) set in the Photon app; the bridge asks for it every 30 s and falls back to off.
let intervalSec = 0;
async function refreshConfig() {
  if (!APP_URL || !SECRET) return;
  try {
    const res = await fetch(`${APP_URL}/api/live/config`, { headers: { 'x-live-secret': SECRET }, signal: AbortSignal.timeout(8000) });
    if (res.ok) { const next = Number((await res.json()).intervalSec) || 0; if (next !== intervalSec) log('fast readings interval', next); intervalSec = next; }
  } catch (error) { log('config error', String(error)); }
}
if (MODE === 'relay') { refreshConfig(); setInterval(refreshConfig, 30000).unref(); }

net.createServer(socket => {
  const peer = socket.remoteAddress?.replace('::ffff:', '') ?? '';
  if (ALLOWED_IPS.length && !ALLOWED_IPS.includes(peer)) { log('rejected', peer); socket.destroy(); return; }
  log('logger connected', peer, MODE);
  if (MODE === 'master') { runMaster(socket, { log, push, pollMs: POLL_MS, pushMs: PUSH_MS, maxSeconds: Number(process.env.MASTER_MAX_SECONDS || 420) }); return; }
  if (MODE === 'relay') { relay(socket, { host: UP_HOST, port: Number(UP_PORT || 502), log, blockParams: (process.env.BLOCK_PARAMS || '').split(',').map(Number).filter(n => n > 0), probeParams: (process.env.PROBE_PARAMS || '').split(',').map(Number).filter(n => n > 0), fast: intervalSec > 0 ? { intervalMs: () => intervalSec * 1000, push } : null }); return; }
  let buffer = Buffer.alloc(0), tid = 1, devcode = 0, pending = null, timer = null, protocolChecked = false;

  const ask = command => {
    if (pending) return;
    const payload = buildQuery(command);
    pending = { command, at: Date.now() };
    const frame = encode({ tid: tid++, devcode, fc: FC.FORWARD, payload });
    if (DEBUG) log('send', command, hex(frame));
    socket.write(frame);
  };
  const next = () => { if (pending && Date.now() - pending.at > 4000) pending = null; if (!pending) ask(protocolChecked ? 'QPIGS' : 'QPI'); };

  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    if (DEBUG) log('recv raw', hex(chunk));
    const { frames, rest } = decode(buffer); buffer = rest;
    for (const frame of frames) {
      devcode = frame.devcode;
      if (frame.fc === FC.HEARTBEAT) {
        const now = new Date(), t = Buffer.from([now.getUTCFullYear() - 2000, now.getUTCMonth() + 1, now.getUTCDate(), now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds()]);
        socket.write(encode({ tid: frame.tid, devcode, addr: frame.addr, fc: FC.HEARTBEAT, payload: t }));
        if (DEBUG) log('heartbeat', hex(frame.payload));
        if (!timer) { timer = setInterval(next, POLL_MS); next(); }
      } else if (frame.fc === FC.FORWARD && pending) {
        const reply = parseReply(frame.payload), command = pending.command; pending = null;
        if (DEBUG) log('reply', command, reply ?? hex(frame.payload));
        if (reply === null) continue;
        if (command === 'QPI') { protocolChecked = true; log('inverter protocol', reply); continue; }
        const data = parseQpigs(reply);
        if (data && Date.now() - lastPush >= PUSH_MS) { lastPush = Date.now(); push({ at: new Date().toISOString(), qpigs: reply, data }); }
      } else if (DEBUG) log('other frame fc', frame.fc, hex(frame.payload));
    }
  });
  socket.on('error', error => log('socket error', error.code || String(error)));
  socket.on('close', () => { clearInterval(timer); log('logger disconnected'); });
}).listen(PORT, () => log('bridge listening on', PORT));
