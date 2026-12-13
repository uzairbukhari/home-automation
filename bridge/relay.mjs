// Transparent relay: the logger's connection is forwarded byte for byte to the vendor cloud (DessMonitor/SmartESS) and back,
// so the vendor app and cloud commands keep working. Frames are decoded only to log them; nothing is changed or injected.
import net from 'node:net';
import { decode, encode } from './eybond.mjs';
import { createFastReader, isFastTid } from './fast.mjs';

const hex = b => Buffer.from(b).toString('hex').match(/../g)?.join(' ') ?? '';

export function relay(logger, { host, port, log, maxLogged = 400, blockParams = [], probeParams = [], fast = null, onClose = null }) {
  const peer = logger.remoteAddress?.replace('::ffff:', '') ?? '';
  const upstream = net.connect({ host, port });
  let toCloud = Buffer.alloc(0), toLogger = Buffer.alloc(0), logged = 0, upOpen = false, queued = [];
  const stats = { fromLogger: 0, fromCloud: 0 }, startedAt = Date.now();
  const show = (dir, chunk, state) => {
    state.buf = Buffer.concat([state.buf, chunk]);
    const { frames, rest } = decode(state.buf); state.buf = rest;
    for (const f of frames) if (logged++ < maxLogged) log(dir, `tid=${f.tid} dev=${f.devcode} addr=${f.addr} fc=${f.fc} len=${f.payload.length}`, hex(f.payload.subarray(0, 64)));
    return frames;
  };
  // Cloud requests the logger has not answered yet: our own reads wait until this is empty, so the cloud always goes first.
  const outstanding = new Map(); let lastCloudAt = 0;
  const reader = fast && createFastReader({
    send: frame => logger.writable && logger.write(frame), log, push: fast.push, intervalMs: fast.intervalMs,
    canSend: () => { const now = Date.now(); for (const [t, at] of outstanding) if (now - at > 6000) outstanding.delete(t); return !outstanding.size && now - lastCloudAt > 1500; }
  });
  const ticker = reader && setInterval(reader.tick, 400);
  const a = { buf: toCloud }, b = { buf: toLogger };

  const PROBE_TID = 0xf001;
  let heldLogger = Buffer.alloc(0);
  const toCloud2 = chunk => { if (upOpen) upstream.write(chunk); else queued.push(chunk); };
  logger.on('data', chunk => {
    stats.fromLogger += chunk.length; show('logger->cloud', chunk, a);
    if (!probeParams.length && !reader) { toCloud2(chunk); return; }
    const { frames, rest } = decode(Buffer.concat([heldLogger, chunk])); heldLogger = rest;
    for (const f of frames) {
      if (f.tid === PROBE_TID) log('PROBE reply', hex(f.payload), JSON.stringify(f.payload.subarray(2).toString('latin1')));
      else if (reader && isFastTid(f.tid)) reader.onReply(f);
      else { outstanding.delete(f.tid); reader?.markReady(); toCloud2(encode(f)); }
    }
  });
  // Read-only probe: ask the logger for its own stored parameters (server address etc.) a few seconds in. Replies are consumed here, not sent to the cloud.
  if (probeParams.length) setTimeout(() => { if (!logger.destroyed) { log('PROBE query', probeParams.join(',')); logger.write(encode({ tid: PROBE_TID, devcode: 1, addr: 255, fc: 2, payload: Buffer.from(probeParams) })); } }, 3000);
  upstream.on('connect', () => { upOpen = true; log('upstream connected', `${host}:${port}`); for (const c of queued) upstream.write(c); queued = []; });
  // Experiment switch: cloud writes (fc=3) to the listed collector parameters are not passed to the logger; the bridge acknowledges them to the cloud itself.
  let held = Buffer.alloc(0);
  const forwardToLogger = chunk => {
    if (!blockParams.length) { logger.write(chunk); return; }
    const { frames, rest } = decode(Buffer.concat([held, chunk])); held = rest;
    for (const f of frames) {
      if (f.fc === 3 && blockParams.includes(f.payload[0])) {
        log('BLOCKED cloud write to parameter', f.payload[0], hex(f.payload));
        upstream.write(encode({ tid: f.tid, devcode: 258, addr: f.addr, fc: 3, payload: Buffer.from([0, f.payload[0]]) }));
      } else logger.write(encode(f));
    }
  };
  upstream.on('data', chunk => {
    stats.fromCloud += chunk.length;
    const frames = show('cloud->logger', chunk, b);
    if (reader) { lastCloudAt = Date.now(); for (const f of frames) outstanding.set(f.tid, lastCloudAt); }
    forwardToLogger(chunk);
  });
  logger.on('end', () => log('logger sent FIN (closed politely)'));
  upstream.on('end', () => log('cloud sent FIN (closed politely)'));
  logger.on('timeout', () => log('logger socket timeout'));
  // Closing either side closes the other: the logger redials by itself and starts a fresh pair.
  let closed = false;
  const end = why => { if (closed) return; closed = true; onClose?.(); log('relay closed', why, JSON.stringify({ ...stats, seconds: Math.round((Date.now() - startedAt) / 1000) })); clearInterval(ticker); logger.destroy(); upstream.destroy(); };
  logger.on('error', e => end(`logger ${e.code || e}`)); upstream.on('error', e => end(`upstream ${e.code || e}`));
  logger.on('close', () => end('logger closed')); upstream.on('close', () => end('upstream closed'));
  log('relay started for', peer);
  return { stats, close: why => end(why) };
}
