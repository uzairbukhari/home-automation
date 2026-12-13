// PI30-style (Voltronic/Axpert family) query framing and parsing. Read-only: only Q commands are ever built.
export const ALLOWED = new Set(['QPI', 'QMOD', 'QPIGS']);

export function crc16(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}
// PI30 escapes 0x28 '(', 0x0d CR and 0x0a LF in the CRC by adding one.
const fix = byte => (byte === 0x28 || byte === 0x0d || byte === 0x0a ? byte + 1 : byte);

export function buildQuery(command) {
  if (!ALLOWED.has(command)) throw new Error(`Refusing to send ${command}: only read queries are allowed`);
  const body = Buffer.from(command, 'ascii'), crc = crc16(body);
  return Buffer.concat([body, Buffer.from([fix(crc >> 8), fix(crc & 0xff), 0x0d])]);
}

// Returns the text between '(' and the CRC, or null when the reply is not a PI30 answer.
export function parseReply(buffer) {
  const text = Buffer.from(buffer).toString('latin1');
  const start = text.indexOf('(');
  if (start < 0 || buffer.length < start + 4) return null;
  const end = buffer.length - 3 >= start + 1 ? buffer.length - 3 : buffer.length;
  return text.slice(start + 1, end).replace(/\r$/, '');
}

const num = value => { const n = Number(value); return Number.isFinite(n) ? n : null; };
// Field order of QPIGS on the common PI30 firmware. Some models add or reorder fields at the end, so the raw reply is stored too.
export function parseQpigs(reply) {
  const f = reply.trim().split(/\s+/);
  if (f.length < 16) return null;
  return {
    gridVoltage: num(f[0]), gridFrequency: num(f[1]), outputVoltage: num(f[2]), outputFrequency: num(f[3]),
    outputApparentPower: num(f[4]), outputActivePower: num(f[5]), loadPercent: num(f[6]), busVoltage: num(f[7]),
    batteryVoltage: num(f[8]), batteryChargeCurrent: num(f[9]), batteryCapacity: num(f[10]), heatsinkTemperature: num(f[11]),
    pvCurrent: num(f[12]), pvVoltage: num(f[13]), batteryDischargeCurrent: num(f[15]),
    status: f[16] ?? null, pvPower: f.length > 19 ? num(f[19]) : null
  };
}
