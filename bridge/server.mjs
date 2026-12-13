// Photon bridge: the Eybond Wi-Fi logger connects here instead of the cloud; the bridge asks the inverter for live readings
// (read-only) and streams them to phones that are watching Live (nothing is stored). No dependencies. Settings: see docs/local-bridge.md.
import net from 'node:net';
import http from 'node:http';
import { createLiveHub } from './live.mjs';
import { buildQuery, parseReply, parseQpigs } from './pi30.mjs';
import { encode, decode, FC } from './eybond.mjs';
import { relay } from './relay.mjs';
import { runMaster } from './master.mjs';

const PORT = Number(process.env.PORT || 8899), SECRET = process.env.LIVE_PUSH_SECRET || '';
const POLL_MS = Number(process.env.POLL_MS || 5000), PUSH_MS = Number(process.env.PUSH_MS || 15000), DEBUG = process.env.BRIDGE_DEBUG === '1';
// BRIDGE_MODE=relay (default): forward the logger to the vendor cloud and only log. BRIDGE_MODE=active: also answer and query the inverter locally (needs the cloud to be bypassed).
const MODE = process.env.BRIDGE_MODE || 'relay', [UP_HOST, UP_PORT] = (process.env.UPSTREAM || 'vip1.eybond.com:502').split(':');
const ALLOWED_IPS = (process.env.ALLOWED_IPS || '').split(',').map(s => s.trim()).filter(Boolean);
const log = (...a) => console.log(new Date().toISOString(), ...a);
const hex = b => Buffer.from(b).toString('hex').match(/../g)?.join(' ') ?? '';

// Live view hub: readings go straight to watching phones (no database). The relay reads the inverter only while someone watches.
const hub = createLiveHub({ secret: SECRET, log });
const IDLE_HANGUP_MS = Number(process.env.IDLE_HANGUP_MS || 30000), LIVE_PORT = Number(process.env.LIVE_PORT || 8080);
http.createServer(hub.handler).listen(LIVE_PORT, () => log('live view listening on', LIVE_PORT));
let current = null;
// Nobody watching for a while: let go of the logger, which then returns to the vendor cloud by itself.
setInterval(() => { const idle = hub.idleSince(); if (current && idle && Date.now() - idle > IDLE_HANGUP_MS) { log('nobody watching, releasing the logger'); current.close('nobody watching'); } }, 5000).unref();
net.createServer(socket => {
  const peer = socket.remoteAddress?.replace('::ffff:', '') ?? '';
  if (ALLOWED_IPS.length && !ALLOWED_IPS.includes(peer)) { log('rejected', peer); socket.destroy(); return; }
  log('logger connected', peer, MODE);
  if (MODE === 'master') { runMaster(socket, { log, push: r => hub.broadcast(r), pollMs: POLL_MS, pushMs: PUSH_MS, maxSeconds: Number(process.env.MASTER_MAX_SECONDS || 420) }); return; }
  if (MODE === 'relay') { current = relay(socket, { host: UP_HOST, port: Number(UP_PORT || 502), log, blockParams: (process.env.BLOCK_PARAMS || '').split(',').map(Number).filter(n => n > 0), probeParams: (process.env.PROBE_PARAMS || '').split(',').map(Number).filter(n => n > 0), fast: { intervalMs: () => (hub.viewers() > 0 ? 1500 : 0), push: r => hub.broadcast(r) }, onClose: () => { current = null; hub.setLogger(false); } }); hub.setLogger(true); return; }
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
