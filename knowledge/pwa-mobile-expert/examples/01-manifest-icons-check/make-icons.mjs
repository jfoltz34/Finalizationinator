// Generates simple solid PNG icons with zero dependencies (zlib + CRC32).
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crcb = Buffer.alloc(4); crcb.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crcb]); };
// bg fills the whole square (needed for maskable); the white disc radius is `discRatio` of the width.
function png(size, bg, discRatio) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const c = size / 2, r = size * discRatio;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const inside = (x - c) ** 2 + (y - c) ** 2 <= r * r;
      const px = inside ? [255, 255, 255] : bg;
      raw.set(px, y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const brand = [11, 83, 148]; // #0b5394
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, brand, 0.35));
writeFileSync('public/icons/icon-512.png', png(512, brand, 0.35));
// maskable: motif stays inside the 40%-radius safe zone (web.dev), so use a disc radius of 0.30.
writeFileSync('public/icons/maskable-512.png', png(512, brand, 0.30));
writeFileSync('public/icons/apple-touch-icon-180.png', png(180, brand, 0.35));
writeFileSync('public/icons/narrow.png', png(64, brand, 0.3)); // placeholder screenshot images
