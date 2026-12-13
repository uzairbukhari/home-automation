// Transparent relay: the logger's connection is forwarded byte for byte to the vendor cloud (DessMonitor/SmartESS) and back,
// so the vendor app and cloud commands keep working. Frames are decoded only to log them; nothing is changed or injected.
import net from 'node:net';
import { decode } from './eybond.mjs';

const hex = b => Buffer.from(b).toString('hex').match(/../g)?.join(' ') ?? '';

export function relay(logger, { host, port, log, maxLogged = 400 }) {
  const peer = logger.remoteAddress?.replace('::ffff:', '') ?? '';
  const upstream = net.connect({ host, port });
  let toCloud = Buffer.alloc(0), toLogger = Buffer.alloc(0), logged = 0, upOpen = false, queued = [];
  const stats = { fromLogger: 0, fromCloud: 0 }, startedAt = Date.now();
  const show = (dir, chunk, state) => {
    state.buf = Buffer.concat([state.buf, chunk]);
    const { frames, rest } = decode(state.buf); state.buf = rest;
    for (const f of frames) if (logged++ < maxLogged) log(dir, `tid=${f.tid} dev=${f.devcode} addr=${f.addr} fc=${f.fc} len=${f.payload.length}`, hex(f.payload.subarray(0, 64)));
  };
  const a = { buf: toCloud }, b = { buf: toLogger };

  logger.on('data', chunk => {
    stats.fromLogger += chunk.length; show('logger->cloud', chunk, a);
    if (upOpen) upstream.write(chunk); else queued.push(chunk);
  });
  upstream.on('connect', () => { upOpen = true; log('upstream connected', `${host}:${port}`); for (const c of queued) upstream.write(c); queued = []; });
  upstream.on('data', chunk => { stats.fromCloud += chunk.length; show('cloud->logger', chunk, b); logger.write(chunk); });
  logger.on('end', () => log('logger sent FIN (closed politely)'));
  upstream.on('end', () => log('cloud sent FIN (closed politely)'));
  logger.on('timeout', () => log('logger socket timeout'));
  // Closing either side closes the other: the logger redials by itself and starts a fresh pair.
  const end = why => { log('relay closed', why, JSON.stringify({ ...stats, seconds: Math.round((Date.now() - startedAt) / 1000) })); logger.destroy(); upstream.destroy(); };
  logger.on('error', e => end(`logger ${e.code || e}`)); upstream.on('error', e => end(`upstream ${e.code || e}`));
  logger.on('close', () => end('logger closed')); upstream.on('close', () => end('upstream closed'));
  log('relay started for', peer);
  return stats;
}
