'use strict';
// Builds the tray icon in code (a small 32x32 PNG of the character's face), so the app needs
// no image files to start.
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) { c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) { crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8); }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

// Coverage of a pixel by a circle, for soft edges.
function cover(x, y, cx, cy, r) {
  const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
  return Math.max(0, Math.min(1, r - d + 0.5));
}

function iconPng(size) {
  const s = size || 32;
  const k = s / 32;
  const rows = [];
  for (let y = 0; y < s; y++) {
    const row = Buffer.alloc(1 + s * 4); // filter byte 0, then RGBA
    for (let x = 0; x < s; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      const face = cover(x, y, 16 * k, 17 * k, 13.5 * k);
      if (face > 0) { r = 108; g = 99; b = 255; a = face; }
      const eyes = Math.max(cover(x, y, 11.5 * k, 15.5 * k, 3.2 * k), cover(x, y, 20.5 * k, 15.5 * k, 3.2 * k));
      if (eyes > 0) { r = Math.round(r + (255 - r) * eyes); g = Math.round(g + (255 - g) * eyes); b = Math.round(b + (255 - b) * eyes); }
      const pupils = Math.max(cover(x, y, 12 * k, 16 * k, 1.5 * k), cover(x, y, 21 * k, 16 * k, 1.5 * k));
      if (pupils > 0) { r = Math.round(r * (1 - pupils) + 30 * pupils); g = Math.round(g * (1 - pupils) + 27 * pupils); b = Math.round(b * (1 - pupils) + 60 * pupils); }
      const antenna = cover(x, y, 16 * k, 2.8 * k, 2.2 * k);
      if (antenna > 0 && face === 0) { r = 255; g = 181; b = 71; a = antenna; }
      row[1 + x * 4] = r; row[2 + x * 4] = g; row[3 + x * 4] = b; row[4 + x * 4] = Math.round(a * 255);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(s, 0);
  header.writeUInt32BE(s, 4);
  header[8] = 8;  // bit depth
  header[9] = 6;  // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

module.exports = { iconPng };
