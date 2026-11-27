import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Original KORDA Studio Console CNC Rotary Dial + Electric Jade/Cyan Halo Icon Generator
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clampByte(n) { return Math.max(0, Math.min(255, Math.round(n))); }
function mix(a, b, t) { return a + (b - a) * t; }

function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const half = (size - 1) / 2;
  const pad = size * 0.06;
  const boxHalf = half - pad;
  const cornerR = size * 0.24;

  const dialR = size * 0.30;
  const ledR = size * 0.355;
  const dotR = size * 0.045;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const rx = Math.abs(x - half) - (boxHalf - cornerR);
      const ry = Math.abs(y - half) - (boxHalf - cornerR);
      const sdf = Math.hypot(Math.max(rx, 0), Math.max(ry, 0)) + Math.min(Math.max(rx, ry), 0) - cornerR;
      const alpha = Math.max(0, Math.min(1, 0.5 - sdf));
      if (alpha <= 0) continue;

      const ny = y / size;
      const nx = x / size;
      // Midnight indigo brushed studio chassis
      let r = mix(18, 6, ny);
      let g = mix(27, 10, ny);
      let b = mix(54, 24, ny);

      // Edge rim
      const rim = Math.exp(-Math.pow((sdf + 1.8) / Math.max(1.2, size * 0.012), 2));
      r += rim * 38;
      g += rim * 68;
      b += rim * 88;

      const dx = x - half;
      const dy = y - half;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      // Electric Jade -> Cobalt Cyan 270deg halo arc around rotary knob
      if (Math.abs(dist - ledR) <= size * 0.032) {
        const arcCov = Math.max(0, 1 - Math.abs(dist - ledR) / (size * 0.032));
        const inGap = ang > Math.PI * 0.28 && ang < Math.PI * 0.72;
        if (!inGap) {
          const t = (nx + (1 - ny)) * 0.5;
          r = mix(r, mix(43, 56, t), arcCov * 0.95);
          g = mix(g, mix(232, 189, t), arcCov * 0.95);
          b = mix(b, mix(176, 248, t), arcCov * 0.95);
        }
      }

      // Brushed dark CNC aluminum rotary dial
      if (dist <= dialR + 1.2) {
        const dCov = Math.max(0, Math.min(1, dialR + 0.6 - dist));
        const sheen = 0.5 + 0.5 * Math.cos(ang * 2 - 0.7);
        const dr = mix(22, 48, sheen);
        const dg = mix(30, 58, sheen);
        const db = mix(46, 78, sheen);
        r = mix(r, dr, dCov);
        g = mix(g, dg, dCov);
        b = mix(b, db, dCov);
      }

      // Glowing jade rotary marker dot at 2 o'clock
      const mx = half + Math.cos(-0.65) * (dialR * 0.62);
      const my = half + Math.sin(-0.65) * (dialR * 0.62);
      const md = Math.hypot(x - mx, y - my);
      if (md <= dotR) {
        const mCov = Math.max(0, 1 - md / dotR);
        r = mix(r, 43, mCov);
        g = mix(g, 238, mCov);
        b = mix(b, 178, mCov);
      }

      const off = (y * size + x) * 4;
      buf[off] = clampByte(r);
      buf[off + 1] = clampByte(g);
      buf[off + 2] = clampByte(b);
      buf[off + 3] = clampByte(alpha * 255);
    }
  }
  return buf;
}

function buildIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  let offset = header.length;
  entries.forEach((entry, idx) => {
    const dir = 6 + idx * 16;
    header[dir] = entry.size >= 256 ? 0 : entry.size;
    header[dir + 1] = entry.size >= 256 ? 0 : entry.size;
    header.writeUInt16LE(1, dir + 4);
    header.writeUInt16LE(32, dir + 6);
    header.writeUInt32LE(entry.png.length, dir + 8);
    header.writeUInt32LE(offset, dir + 12);
    offset += entry.png.length;
  });
  return Buffer.concat([header, ...entries.map((e) => e.png)]);
}

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });
const entries = [256, 64, 48, 32, 16].map((size) => ({ size, png: encodePng(size, size, renderIconRgba(size)) }));
fs.writeFileSync(path.join(outDir, 'icon.png'), entries[0].png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), buildIco(entries));

const androidResDir = path.resolve('android', 'app', 'src', 'main', 'res');
if (fs.existsSync(androidResDir)) {
  const mipmaps = [
    ['mipmap-mdpi', 48],
    ['mipmap-hdpi', 72],
    ['mipmap-xhdpi', 96],
    ['mipmap-xxhdpi', 144],
    ['mipmap-xxxhdpi', 192],
  ];
  for (const [folder, size] of mipmaps) {
    const dir = path.join(androidResDir, folder);
    fs.mkdirSync(dir, { recursive: true });
    const png = encodePng(size, size, renderIconRgba(size));
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), png);
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), png);
  }
}

console.log('Generated original KORDA icon.png, icon.ico, and Android mipmaps');
