// Eybond collector TCP framing: [tid:2][devcode:2][len:2][addr:1][fc:1][payload]. len counts addr+fc+payload (Modbus-TCP style).
// This is reconstructed from public notes and must be confirmed against the real logger: run with BRIDGE_DEBUG=1 and read the hex.
export const FC = { HEARTBEAT: 0x01, FORWARD: 0x04 };

export function encode({ tid, devcode, addr = 1, fc, payload = Buffer.alloc(0) }) {
  const head = Buffer.alloc(8);
  head.writeUInt16BE(tid & 0xffff, 0); head.writeUInt16BE(devcode & 0xffff, 2);
  head.writeUInt16BE(payload.length + 2, 4); head[6] = addr; head[7] = fc;
  return Buffer.concat([head, payload]);
}

// Pulls complete frames out of a growing buffer. Returns { frames, rest }.
export function decode(buffer) {
  const frames = [];
  let offset = 0;
  while (buffer.length - offset >= 8) {
    const len = buffer.readUInt16BE(offset + 4), total = 6 + len;
    if (len < 2 || total > 4096) { offset = buffer.length; break; } // desynchronised: drop and wait for the next connection
    if (buffer.length - offset < total) break;
    frames.push({ tid: buffer.readUInt16BE(offset), devcode: buffer.readUInt16BE(offset + 2), addr: buffer[offset + 6], fc: buffer[offset + 7], payload: buffer.subarray(offset + 8, offset + total) });
    offset += total;
  }
  return { frames, rest: buffer.subarray(offset) };
}
