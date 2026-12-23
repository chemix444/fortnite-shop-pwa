import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const OUT_DIR = path.resolve(process.cwd(), "public", "icons");
fs.mkdirSync(OUT_DIR, { recursive: true });

// CRC32 table for PNG chunk encoding
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  return [
    lerp(c1[0], c2[0], t),
    lerp(c1[1], c2[1], t),
    lerp(c1[2], c2[2], t),
    lerp(c1[3], c2[3], t),
  ];
}

function blendOver(dst, src) {
  const sa = clamp01(src[3]);
  const da = clamp01(dst[3]);
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * sa + dst[0] * da * (1 - sa)) / outA,
    (src[1] * sa + dst[1] * da * (1 - sa)) / outA,
    (src[2] * sa + dst[2] * da * (1 - sa)) / outA,
    outA,
  ];
}

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  const t = abLenSq === 0 ? 0 : clamp01((apx * abx + apy * aby) / abLenSq);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return Math.hypot(px - cx, py - cy);
}

function sdDiamond(px, py, r) {
  return (Math.abs(px) + Math.abs(py) - r) * Math.SQRT1_2;
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

const BG_TOP = [9, 13, 22, 1]; // #090d16
const BG_BOT = [19, 27, 53, 1]; // #131b35
const CYAN = [34, 211, 238, 1]; // #22d3ee
const VIOLET = [139, 92, 246, 1]; // #8b5cf6
const GOLD = [250, 204, 21, 1]; // #facc15
const WHITE = [255, 255, 255, 1];

function sampleIcon(u, v, { maskable = false, badge = false }) {
  // Normalized coords centered at (0, 0), range [-1, 1]
  let x = u * 2 - 1;
  let y = v * 2 - 1;

  if (badge) {
    // Crisp white diamond + V silhouette on transparent background for notification badge
    let a = 0;
    const dDiamond = Math.abs(sdDiamond(x, y, 0.82)) - 0.085;
    a = Math.max(a, 1 - smoothstep(-0.04, 0.04, dDiamond));

    const dLeft = distToSegment(x, y, -0.34, -0.26, 0.0, 0.34);
    const dRight = distToSegment(x, y, 0.34, -0.26, 0.0, 0.34);
    const dV = Math.min(dLeft, dRight) - 0.115;
    a = Math.max(a, 1 - smoothstep(-0.03, 0.03, dV));

    // Top-right spark dot
    const sparkDist = Math.hypot(x - 0.42, y + 0.42) - 0.095;
    a = Math.max(a, 1 - smoothstep(-0.03, 0.03, sparkDist));

    return [255, 255, 255, clamp01(a)];
  }

  // Deep midnight-indigo vertical-diagonal gradient background
  const gradT = clamp01(0.55 * v + 0.45 * u);
  let col = mixColor(BG_TOP, BG_BOT, gradT);

  // Subtle ambient cyan/violet radial glows
  const glowCyan = Math.exp(-Math.pow(Math.hypot(x + 0.38, y + 0.36), 2) * 3.1) * 0.24;
  col = blendOver(col, [CYAN[0], CYAN[1], CYAN[2], glowCyan]);
  const glowViolet = Math.exp(-Math.pow(Math.hypot(x - 0.42, y - 0.34), 2) * 2.8) * 0.26;
  col = blendOver(col, [VIOLET[0], VIOLET[1], VIOLET[2], glowViolet]);

  // Scale inner artwork down for maskable safe zone
  const s = maskable ? 0.68 : 0.86;
  const sx = x / s;
  const sy = y / s;

  // Outer radar diamond ring
  const dOuter = sdDiamond(sx, sy, 0.78);
  const frameGlow = Math.exp(-Math.abs(dOuter) * 9.5) * 0.28;
  const gradColor = mixColor(CYAN, VIOLET, clamp01((sx + sy) * 0.42 + 0.5));
  col = blendOver(col, [gradColor[0], gradColor[1], gradColor[2], frameGlow]);

  // Inner filled subtle glass diamond
  const innerFillA = (1 - smoothstep(-0.02, 0.02, sdDiamond(sx, sy, 0.72))) * 0.16;
  col = blendOver(col, [30, 41, 78, innerFillA]);

  // Subtle radar arc ticks inside the diamond
  const rad = Math.hypot(sx, sy);
  const radarRing = Math.abs(rad - 0.52) - 0.012;
  const radarMask = 1 - smoothstep(-0.02, 0.02, sdDiamond(sx, sy, 0.68));
  const radarAlpha = (1 - smoothstep(-0.008, 0.012, radarRing)) * 0.22 * radarMask;
  col = blendOver(col, [CYAN[0], CYAN[1], CYAN[2], radarAlpha]);

  // Crisp outer diamond stroke
  const outerStroke = Math.abs(dOuter) - 0.045;
  const outerA = 1 - smoothstep(-0.012, 0.012, outerStroke);
  col = blendOver(col, [gradColor[0], gradColor[1], gradColor[2], outerA]);

  // Inner thin secondary diamond highlight
  const innerStroke = Math.abs(sdDiamond(sx, sy, 0.62)) - 0.012;
  const innerA = (1 - smoothstep(-0.01, 0.01, innerStroke)) * 0.35;
  col = blendOver(col, [WHITE[0], WHITE[1], WHITE[2], innerA]);

  // Geometric V-symbol in cyan->violet gradient with crisp highlight
  const dVLeft = distToSegment(sx, sy, -0.34, -0.22, 0.0, 0.36);
  const dVRight = distToSegment(sx, sy, 0.34, -0.22, 0.0, 0.36);
  const dV = Math.min(dVLeft, dVRight);

  // Soft glow beneath V
  const vGlow = Math.exp(-Math.max(dV - 0.05, 0) * 8.0) * 0.35;
  col = blendOver(col, [CYAN[0], CYAN[1], CYAN[2], vGlow]);

  // Main V stroke
  const vColor = mixColor(CYAN, VIOLET, clamp01(sy * 0.8 + 0.45));
  const vStrokeA = 1 - smoothstep(0.088, 0.108, dV);
  col = blendOver(col, [vColor[0], vColor[1], vColor[2], vStrokeA]);

  // Thin crisp white core along the V center for extra polish
  const vCoreA = (1 - smoothstep(0.016, 0.032, dV)) * 0.55;
  col = blendOver(col, [WHITE[0], WHITE[1], WHITE[2], vCoreA]);

  // Gold 4-point accent spark near top-right apex
  const px = sx - 0.36;
  const py = sy + 0.38;
  const sparkRadius = 0.18;
  const starDist =
    Math.pow(Math.abs(px), 0.55) + Math.pow(Math.abs(py), 0.55) - Math.pow(sparkRadius, 0.55);
  const sparkGlow = Math.exp(-Math.hypot(px, py) * 9.0) * 0.55;
  col = blendOver(col, [GOLD[0], GOLD[1], GOLD[2], sparkGlow]);
  const sparkA = 1 - smoothstep(-0.025, 0.025, starDist);
  col = blendOver(col, [GOLD[0], GOLD[1], GOLD[2], sparkA]);
  const sparkCoreA = 1 - smoothstep(0.015, 0.05, Math.hypot(px, py));
  col = blendOver(col, [WHITE[0], WHITE[1], WHITE[2], sparkCoreA * 0.9]);

  // Tiny subtle cyan border inset for standard non-maskable icons
  if (!maskable) {
    const dBox = Math.abs(sdRoundedBox(x, y, 0.96, 0.96, 0.22)) - 0.012;
    const borderA = (1 - smoothstep(-0.008, 0.012, dBox)) * 0.22;
    col = blendOver(col, [CYAN[0], CYAN[1], CYAN[2], borderA]);
  }

  return [col[0], col[1], col[2], 1];
}

function renderIcon(size, opts = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 192 ? 3 : 2;
  const invSamples = 1 / (samples * samples);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const c = sampleIcon(u, v, opts);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      a *= invSamples;
      const idx = (y * size + x) * 4;
      if (a > 0) {
        const denom = a * samples * samples;
        rgba[idx] = Math.round(clamp01(r / denom / 255) * 255);
        rgba[idx + 1] = Math.round(clamp01(g / denom / 255) * 255);
        rgba[idx + 2] = Math.round(clamp01(b / denom / 255) * 255);
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
      }
      rgba[idx + 3] = Math.round(clamp01(a) * 255);
    }
  }

  const outPath = path.join(OUT_DIR, opts.filename);
  const png = encodePNG(size, size, rgba);
  fs.writeFileSync(outPath, png);
  return { filename: opts.filename, size, bytes: png.length, path: outPath };
}

const targets = [
  { size: 180, filename: "apple-touch-icon.png" },
  { size: 192, filename: "icon-192.png" },
  { size: 512, filename: "icon-512.png" },
  { size: 512, filename: "icon-maskable-512.png", maskable: true },
  { size: 72, filename: "badge-72.png", badge: true },
];

const results = targets.map((t) => renderIcon(t.size, t));
for (const res of results) {
  console.log(`Generated ${res.filename} (${res.size}x${res.size}, ${res.bytes} bytes)`);
}
