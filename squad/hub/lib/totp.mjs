// TOTP, RFC 6238 (HMAC-SHA1, 30 s, 6 digits by default).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP = 30_000;

export function hotp(key, counter, digits = 6, algo = 'sha1') {
  const c = Buffer.alloc(8);
  c.writeBigUInt64BE(BigInt(counter));
  const h = createHmac(algo, key).update(c).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}

export function base32(buf) {
  let bits = 0, n = 0, out = '';
  for (const b of buf) {
    n = (n << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; out += ABC[(n >> bits) & 31]; }
    n &= (1 << bits) - 1;
  }
  return bits ? out + ABC[(n << (5 - bits)) & 31] : out;
}

export function unbase32(s) {
  let bits = 0, n = 0; const out = [];
  for (const ch of s) {
    n = (n << 5) | ABC.indexOf(ch); bits += 5;
    if (bits >= 8) { bits -= 8; out.push((n >> bits) & 255); n &= (1 << bits) - 1; }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32(randomBytes(20));

// The step that matched, or null. Steps at or before lastStep are never accepted again.
export function verify(secret, code, now, lastStep = -1) {
  if (!/^\d{6}$/.test(code)) return null;
  const key = unbase32(secret), at = Math.floor(now / STEP), given = Buffer.from(code);
  let hit = null;
  for (const s of [at - 1, at, at + 1]) {
    if (timingSafeEqual(Buffer.from(hotp(key, s)), given) && s > lastStep && hit === null) hit = s;
  }
  return hit;
}
