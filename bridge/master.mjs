// Master mode: the bridge plays the vendor server's role toward the logger (heartbeat, then read-only polls), exactly like the
// DessMonitor server does (observed live). The vendor cloud sees nothing while this runs, so it is time-boxed (MASTER_MAX_SECONDS):
// when the window ends the bridge hangs up and the logger returns to the vendor cloud by itself.
import { encode, decode, FC } from './eybond.mjs';

// Only the read commands DessMonitor itself sends to this inverter. Nothing that writes is ever built.
export const READS = ['HOP', 'HGRID', 'HBAT', 'HPV', 'HGEN', 'HSTS'];

export const command = name => {
  if (![...READS, 'QPRTL', 'HTEMP', 'HIMSG1', 'HEEP1'].includes(name)) throw new Error(`Refusing ${name}: not an allowed read`);
  return Buffer.from(`${name}\r`, 'ascii');
};
export const heartbeat = (tid, now = new Date(), seconds = 35) => encode({
  tid, devcode: 1, addr: 255, fc: FC.HEARTBEAT,
  payload: Buffer.from([now.getUTCFullYear() - 2000, now.getUTCMonth() + 1, now.getUTCDate(), now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds(), seconds >> 8, seconds & 255])
});

const n = v => { const x = Number(v); return Number.isFinite(x) ? x : null; };
// Field meanings inferred from live replies (HOP "(230.0 49.9 01055 01037 026 ...", HGRID "(225.4 49.9 ...", HBAT "(02 025.8 084 ...", HPV "(060.1 00.0 00000 ..."). Unverified: check against SmartESS.
export function parseReads(raw) {
  const f = k => (raw[k] ?? '').replace(/^\(/, '').trim().split(/\s+/);
  const out = {};
  if (raw.HGRID) { const g = f('HGRID'); Object.assign(out, { gridVoltage: n(g[0]), gridFrequency: n(g[1]) }); }
  if (raw.HOP) { const o = f('HOP'); Object.assign(out, { outputVoltage: n(o[0]), outputFrequency: n(o[1]), outputApparentPower: n(o[2]), outputActivePower: n(o[3]), loadPercent: n(o[4]) }); }
  if (raw.HBAT) { const b = f('HBAT'); Object.assign(out, { batteryVoltage: n(b[1]), batteryCapacity: n(b[2]), batteryChargeCurrent: n(b[3]), batteryDischargeCurrent: n(b[4]) }); }
  if (raw.HPV) { const p = f('HPV'); Object.assign(out, { pvVoltage: n(p[0]), pvCurrent: n(p[1]), pvPower: n(p[2]) }); }
  return out;
}

export function runMaster(socket, { log, push, pollMs = 4000, maxSeconds = 420, pushMs = 15000 }) {
  let buffer = Buffer.alloc(0), tid = 1, pending = null, index = 0, raw = {}, lastPush = 0, started = false;
  const send = frame => socket.writable && socket.write(frame);
  const finish = why => { log('master ending:', why); clearInterval(poll); clearInterval(beat); clearTimeout(limit); socket.destroy(); };

  const ask = () => {
    if (!started) return;
    if (pending && Date.now() - pending.at < 3000) return;
    if (pending) { log('no reply to', pending.name); pending = null; }
    const name = READS[index++ % READS.length];
    pending = { name, tid: tid, at: Date.now() };
    send(encode({ tid: tid++, devcode: 1, addr: 255, fc: FC.FORWARD, payload: command(name) }));
  };
  const poll = setInterval(ask, Math.max(100, pollMs / READS.length));
  const beat = setInterval(() => send(heartbeat(tid++)), 30000);
  const limit = setTimeout(() => finish('time window over, logger goes back to the vendor cloud'), maxSeconds * 1000);

  send(heartbeat(tid++));
  socket.on('data', chunk => {
    const { frames, rest } = decode(Buffer.concat([buffer, chunk])); buffer = rest;
    for (const f of frames) {
      if (f.fc === FC.HEARTBEAT) { if (!started) { started = true; log('logger registered', f.payload.toString('ascii')); } continue; }
      if (f.fc === FC.FORWARD && pending) {
        const text = f.payload.toString('latin1').replace(/\r$/, ''); log('reply', pending.name, text); raw[pending.name] = text; pending = null;
        if (Object.keys(raw).length >= READS.length - 1 && Date.now() - lastPush >= pushMs) { lastPush = Date.now(); push({ at: new Date().toISOString(), qpigs: JSON.stringify(raw), data: { ...parseReads(raw), raw } }); }
      }
    }
  });
  socket.on('close', () => finish('logger closed'));
  socket.on('error', e => log('socket error', e.code || String(e)));
}
