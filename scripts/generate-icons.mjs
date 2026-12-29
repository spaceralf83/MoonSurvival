import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '..', 'public', 'icons');
mkdirSync(iconsDir, { recursive: true });

// Precompute CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Renders a crisp, dark-space lunar icon with lit regolith craters & orbital ring.
 */
function renderMoonIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const moonRadius = size * (maskable ? 0.3 : 0.37);

  // Subtle craters in normalized moon space (-1..1)
  const craters = [
    { x: -0.32, y: -0.22, r: 0.24 },
    { x: 0.18, y: -0.38, r: 0.14 },
    { x: -0.05, y: 0.28, r: 0.2 },
    { x: -0.45, y: 0.24, r: 0.12 },
    { x: 0.28, y: 0.12, r: 0.16 },
  ];

  // Deterministic starfield points
  const stars = [
    { x: 0.14, y: 0.16, r: 0.011 },
    { x: 0.84, y: 0.2, r: 0.014 },
    { x: 0.78, y: 0.78, r: 0.012 },
    { x: 0.18, y: 0.82, r: 0.01 },
    { x: 0.88, y: 0.52, r: 0.009 },
    { x: 0.11, y: 0.48, r: 0.008 },
    { x: 0.52, y: 0.1, r: 0.01 },
  ];

  const lightDir = { x: -0.68, y: -0.42, z: 0.6 };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);

      // Deep space gradient background (#05070a -> #0d1320)
      const bgGrad = clamp(1 - dist / (size * 0.75), 0, 1);
      let r = 5 + bgGrad * 11;
      let g = 7 + bgGrad * 16;
      let b = 10 + bgGrad * 26;

      // Crisp stars in background
      for (const s of stars) {
        const sd = Math.hypot(x / size - s.x, y / size - s.y);
        if (sd < s.r * 2.2) {
          const glow = 1 - smoothstep(0, s.r * 2.2, sd);
          r += glow * 210;
          g += glow * 225;
          b += glow * 255;
        }
      }

      // Subtle cyan orbital halo ring around the moon
      const ringDist = Math.abs(dist - moonRadius * 1.18);
      const ringAlpha = (1 - smoothstep(0, size * 0.014, ringDist)) * 0.35;
      r = r * (1 - ringAlpha) + 56 * ringAlpha;
      g = g * (1 - ringAlpha) + 189 * ringAlpha;
      b = b * (1 - ringAlpha) + 248 * ringAlpha;

      // Moon sphere with anti-aliased edge
      const aa = 1 - smoothstep(moonRadius - 1.2, moonRadius + 1.2, dist);
      if (aa > 0) {
        const nx = dx / moonRadius;
        const ny = dy / moonRadius;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

        // Perturb shading slightly for craters
        let craterShade = 0;
        for (const c of craters) {
          const cd = Math.hypot(nx - c.x, ny - c.y) / c.r;
          if (cd < 1.15) {
            const bowl = 1 - smoothstep(0.0, 0.92, cd);
            const rim = smoothstep(0.75, 0.95, cd) * (1 - smoothstep(0.95, 1.15, cd));
            // Directional shading inside crater bowl
            const dirDot = ((nx - c.x) * lightDir.x + (ny - c.y) * lightDir.y) / Math.max(c.r, 0.001);
            craterShade += -0.16 * bowl + 0.09 * rim + 0.12 * bowl * dirDot;
          }
        }

        const ndotl = clamp(nx * lightDir.x + ny * lightDir.y + nz * lightDir.z, 0, 1);
        const lit = 0.08 + Math.pow(ndotl, 0.85) * 0.92;
        const regolith = clamp(lit + craterShade * (0.25 + ndotl * 0.75), 0.04, 1.0);

        // Earthshine blue tint on shadowed side
        const earthshine = (1 - ndotl) * 0.08;
        const mr = (regolith * 212 + earthshine * 45);
        const mg = (regolith * 216 + earthshine * 85);
        const mb = (regolith * 224 + earthshine * 155);

        r = r * (1 - aa) + mr * aa;
        g = g * (1 - aa) + mg * aa;
        b = b * (1 - aa) + mb * aa;
      }

      rgba[idx] = clamp(Math.round(r), 0, 255);
      rgba[idx + 1] = clamp(Math.round(g), 0, 255);
      rgba[idx + 2] = clamp(Math.round(b), 0, 255);
      rgba[idx + 3] = 255;
    }
  }

  return encodePng(size, size, rgba);
}

writeFileSync(join(iconsDir, 'icon-192.png'), renderMoonIcon(192, false));
writeFileSync(join(iconsDir, 'icon-512.png'), renderMoonIcon(512, false));
writeFileSync(join(iconsDir, 'icon-maskable-512.png'), renderMoonIcon(512, true));
writeFileSync(join(iconsDir, 'apple-touch-icon.png'), renderMoonIcon(180, false));

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#05070a"/>
  <circle cx="32" cy="32" r="24" fill="none" stroke="#38bdf8" stroke-opacity="0.35" stroke-width="1.5"/>
  <defs>
    <radialGradient id="moon" cx="32%" cy="32%" r="72%">
      <stop offset="0%" stop-color="#e2e8f0"/>
      <stop offset="55%" stop-color="#94a3b8"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="19" fill="url(#moon)"/>
  <circle cx="25" cy="26" r="4.2" fill="#475569" fill-opacity="0.55"/>
  <circle cx="37" cy="37" r="3.4" fill="#334155" fill-opacity="0.5"/>
  <circle cx="36" cy="22" r="2.2" fill="#64748b" fill-opacity="0.45"/>
</svg>
`;
writeFileSync(join(iconsDir, 'favicon.svg'), faviconSvg);

console.log('[generate-icons] Generated PWA icons and favicon in public/icons/');
