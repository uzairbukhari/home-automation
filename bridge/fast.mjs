// Fast readings inside the relay: while the logger is connected through the bridge, ask the inverter for a few read-only values
// every N seconds, but only when the vendor cloud (DessMonitor/SmartESS) is not talking to the logger. The cloud always goes first.
import { encode, FC } from './eybond.mjs';
import { command, parseReads } from './master.mjs';

export const FAST_BASE = 0xf100;
export const isFastTid = tid => (tid & 0xff00) === FAST_BASE;
const CYCLE = ['HOP', 'HGRID', 'HBAT', 'HPV'], SLOW = ['HGEN', 'HSTS'];

export function createFastReader({ send, log, push, intervalMs, canSend, replyTimeoutMs = 3000 }) {
  let counter = 0, pending = null, queue = [], raw = {}, nextAt = 0, cycles = 0, ready = false;
  const idle = () => { queue = []; pending = null; };
  const tick = () => {
    const every = intervalMs(), now = Date.now();
    if (!every || !ready) { if (queue.length || pending) idle(); return; }
    if (pending && now - pending.at > replyTimeoutMs) { log('fast: no reply to', pending.name); pending = null; if (!queue.length) { nextAt = now + every; } }
    if (!pending && !queue.length) {
      if (now < nextAt) return;
      queue = [...CYCLE, ...(cycles++ % 10 === 0 ? SLOW : [])]; nextAt = now + every;
    }
    if (pending || !queue.length || !canSend()) return;
    const name = queue.shift(), tid = FAST_BASE | (counter++ & 0xff);
    pending = { name, tid, at: now };
    send(encode({ tid, devcode: 1, addr: 255, fc: FC.FORWARD, payload: command(name) }));
  };
  // Returns true when the frame was one of ours (it must not be forwarded to the cloud).
  const onReply = f => {
    if (!isFastTid(f.tid)) return false;
    if (pending && f.tid === pending.tid) {
      raw[pending.name] = f.payload.toString('latin1').replace(/\r$/, ''); pending = null;
      if (!queue.length) { const data = { ...parseReads(raw), raw: { ...raw } }; push({ at: new Date().toISOString(), qpigs: JSON.stringify(raw), data }); }
      else tick();
    }
    return true;
  };
  return { tick, onReply, markReady: () => { ready = true; } };
}
