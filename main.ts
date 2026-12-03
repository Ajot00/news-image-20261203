// THE WORLD — Thursday 3 December 2026.
// A program that DRAWS the front page from baked-in data (content.json +
// atlas.bin/atlas.json) and writes /output/entry.png. Node 22 stdlib only,
// no network, deterministic: two runs write identical bytes.
//
// Atlas: Liberation Serif glyphs rasterised at build time by gen_atlas.py
// (PIL). main.ts blits glyph bitmaps, draws vector scenes, and encodes PNG
// with node:zlib. NEVER delete /output itself — write entry.png into it.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const PAPER = [247, 243, 234] as const;
const INK = [26, 26, 24] as const;
const RED = [163, 31, 31] as const;
const AMBER = [176, 106, 0] as const;
const MUTED = [90, 86, 78] as const;
const FAINT = [154, 149, 138] as const;
const SKY = [223, 233, 240] as const;
const SEA = [127, 168, 201] as const;
const CARD = [238, 233, 220] as const;

type RGB = readonly [number, number, number];
type Style = "R" | "B";

// ---------------------------------------------------------------- pixel buffer
const img = new Uint8Array(W * H * 3);
function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    img[i * 3] = c[0];
    img[i * 3 + 1] = c[1];
    img[i * 3 + 2] = c[2];
  }
}
function setPx(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  img[i] = c[0];
  img[i + 1] = c[1];
  img[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) setPx(xx, yy, c);
  }
}
function hline(x: number, y: number, w: number, c: RGB, t = 1): void {
  fillRect(x, y, w, t, c);
}
function vline(x: number, y: number, h: number, c: RGB, t = 1): void {
  fillRect(x, y, t, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  // Bresenham. Round inputs: fractional starts step by 1 and never land
  // exactly on the endpoint (infinite loop).
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPx(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
function circle(cx: number, cy: number, r: number, c: RGB): void {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) setPx(x, y, c);
    }
  }
}
function ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
  const r2 = r * r;
  const ri = Math.max(0, r - t);
  const ri2 = ri * ri;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2 && d2 >= ri2) setPx(x, y, c);
    }
  }
}
function polyFill(pts: [number, number][], c: RGB): void {
  // Scanline fill for a simple polygon.
  let minY = H;
  let maxY = 0;
  for (const [, y] of pts) {
    minY = Math.min(minY, Math.floor(y));
    maxY = Math.max(maxY, Math.ceil(y));
  }
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) setPx(x, y, c);
    }
  }
}

// ---------------------------------------------------------------- glyph atlas
interface Glyph {
  x: number;
  y: number;
  w: number;
  h: number;
  adv: number;
  bx: number;
  by: number;
}
let atlasW = 0;
let atlasH = 0;
let atlasPx = Buffer.alloc(0);
const glyphs = new Map<string, Glyph>();

function loadAtlas(dir: string): void {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "atlas.json"), "utf8"));
  atlasW = meta.atlas_w;
  atlasH = meta.atlas_h;
  atlasPx = fs.readFileSync(path.join(dir, "atlas.bin"));
  for (const [k, g] of Object.entries(meta.glyphs as Record<string, Glyph>)) {
    glyphs.set(k, g);
  }
}
function glyph(style: Style, size: number, ch: string): Glyph {
  const g = glyphs.get(`${style}|${size}|${ch}`);
  if (!g) throw new Error(`missing glyph ${style} ${size} ${JSON.stringify(ch)}`);
  return g;
}
function textWidth(text: string, style: Style, size: number): number {
  let w = 0;
  for (const ch of text) w += glyph(style, size, ch).adv;
  return w;
}
function drawText(
  x: number,
  baselineY: number,
  text: string,
  style: Style,
  size: number,
  c: RGB,
): void {
  let pen = Math.round(x);
  const by = Math.round(baselineY);
  for (const ch of text) {
    const g = glyph(style, size, ch);
    if (g.w > 0 && g.h > 0) {
      const ox = pen + g.bx;
      const oy = by + g.by;
      for (let gy = 0; gy < g.h; gy++) {
        for (let gx = 0; gx < g.w; gx++) {
          const cov = atlasPx[(g.y + gy) * atlasW + (g.x + gx)];
          if (cov === 0) continue;
          const px = ox + gx;
          const py = oy + gy;
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          const i = (py * W + px) * 3;
          const a = cov / 255;
          img[i] = Math.round(img[i] * (1 - a) + c[0] * a);
          img[i + 1] = Math.round(img[i + 1] * (1 - a) + c[1] * a);
          img[i + 2] = Math.round(img[i + 2] * (1 - a) + c[2] * a);
        }
      }
    }
    pen += g.adv;
  }
}
function drawTextCentered(
  cx: number,
  baselineY: number,
  text: string,
  style: Style,
  size: number,
  c: RGB,
): void {
  drawText(cx - textWidth(text, style, size) / 2, baselineY, text, style, size, c);
}

// Word-level wrap. Returns lines of words; each word keeps its style/size.
interface Word {
  t: string;
  s: Style;
  size: number;
  c: RGB;
  w: number;
}
function wrapWords(words: Word[], maxW: number): Word[][] {
  const lines: Word[][] = [];
  let cur: Word[] = [];
  let curW = 0;
  for (const wd of words) {
    const spaceW = cur.length > 0 ? textWidth(" ", wd.s, wd.size) : 0;
    if (cur.length > 0 && curW + spaceW + wd.w > maxW) {
      lines.push(cur);
      cur = [wd];
      curW = wd.w;
    } else {
      cur.push(wd);
      curW += spaceW + wd.w;
    }
  }
  if (cur.length > 0) lines.push(cur);
  return lines;
}
function wordsOf(text: string, s: Style, size: number, c: RGB): Word[] {
  return text
    .split(" ")
    .filter((t) => t.length > 0)
    .map((t) => ({ t, s, size, c, w: textWidth(t, s, size) }));
}
function drawWrappedLines(
  x: number,
  firstBaseline: number,
  leading: number,
  lines: Word[][],
): void {
  let y = firstBaseline;
  for (const lineWords of lines) {
    let pen = x;
    for (let i = 0; i < lineWords.length; i++) {
      const wd = lineWords[i];
      drawText(pen, y, wd.t, wd.s, wd.size, wd.c);
      pen += wd.w;
      if (i + 1 < lineWords.length) pen += textWidth(" ", wd.s, wd.size);
    }
    y += leading;
  }
}
function wrapText(
  x: number,
  firstBaseline: number,
  leading: number,
  text: string,
  s: Style,
  size: number,
  c: RGB,
  maxW: number,
): number {
  const lines = wrapWords(wordsOf(text, s, size, c), maxW);
  drawWrappedLines(x, firstBaseline, leading, lines);
  return lines.length;
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}
function encodePNG(): Buffer {
  // Per-row filter choice: pick the filter with the smallest sum of |signed|.
  const raw = Buffer.alloc((W * 3 + 1) * H);
  const prev = Buffer.alloc(W * 3);
  for (let y = 0; y < H; y++) {
    const row = Buffer.from(img.subarray(y * W * 3, (y + 1) * W * 3));
    let bestF = 0;
    let bestScore = Infinity;
    let bestRow: Buffer | null = null;
    for (let f = 0; f < 5; f++) {
      const out = Buffer.alloc(W * 3);
      for (let i = 0; i < W * 3; i++) {
        const left = i >= 3 ? row[i - 3] : 0;
        const up = prev[i];
        const upLeft = i >= 3 ? prev[i - 3] : 0;
        let pred = 0;
        if (f === 1) pred = left;
        else if (f === 2) pred = up;
        else if (f === 3) pred = (left + up) >> 1;
        else if (f === 4) {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        }
        out[i] = (row[i] - pred) & 0xff;
      }
      let score = 0;
      for (let i = 0; i < W * 3; i++) {
        const v = out[i];
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        bestF = f;
        bestRow = out;
      }
    }
    raw[y * (W * 3 + 1)] = bestF;
    (bestRow as Buffer).copy(raw, y * (W * 3 + 1) + 1);
    row.copy(prev);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- scenes
// Each scene draws inside the box (x, y, w, h). Muted newsprint palette.
function sceneTanker(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, Math.round(h * 0.55), SKY);
  fillRect(x, y + Math.round(h * 0.55), w, h - Math.round(h * 0.55), SEA);
  circle(x + w * 0.82, y + h * 0.22, Math.round(h * 0.16), [245, 215, 110]);
  // Smoke from the bow fire.
  circle(x + w * 0.2, y + h * 0.28, Math.round(h * 0.1), [120, 120, 118]);
  circle(x + w * 0.24, y + h * 0.18, Math.round(h * 0.13), [140, 140, 138]);
  circle(x + w * 0.29, y + h * 0.1, Math.round(h * 0.09), [160, 160, 158]);
  // Fire at the bow.
  polyFill(
    [
      [x + w * 0.16, y + h * 0.62],
      [x + w * 0.2, y + h * 0.38],
      [x + w * 0.24, y + h * 0.62],
    ],
    [230, 120, 30],
  );
  polyFill(
    [
      [x + w * 0.19, y + h * 0.62],
      [x + w * 0.22, y + h * 0.48],
      [x + w * 0.24, y + h * 0.62],
    ],
    [245, 190, 60],
  );
  // Hull.
  const hy = y + Math.round(h * 0.58);
  polyFill(
    [
      [x + w * 0.08, hy],
      [x + w * 0.92, hy],
      [x + w * 0.84, hy + Math.round(h * 0.3)],
      [x + w * 0.16, hy + Math.round(h * 0.3)],
    ],
    [43, 58, 74],
  );
  fillRect(x + w * 0.55, hy - Math.round(h * 0.18), Math.round(w * 0.2), Math.round(h * 0.18), [240, 238, 230]);
  fillRect(x + w * 0.6, hy - Math.round(h * 0.3), Math.round(w * 0.05), Math.round(h * 0.12), [43, 58, 74]);
  // Waves.
  for (let i = 0; i < 3; i++) {
    const wy = y + h - 4 - i * 5;
    for (let wx = x + 4; wx < x + w - 8; wx += 14) {
      hline(wx, wy, 8, [220, 230, 238]);
    }
  }
}
function sceneKyiv(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [232, 221, 201]);
  circle(x + w * 0.8, y + h * 0.24, Math.round(h * 0.18), [240, 200, 120]);
  // Smoke column.
  circle(x + w * 0.3, y + h * 0.3, Math.round(h * 0.12), [150, 148, 142]);
  circle(x + w * 0.33, y + h * 0.16, Math.round(h * 0.15), [165, 163, 157]);
  circle(x + w * 0.37, y + h * 0.05, Math.round(h * 0.1), [180, 178, 172]);
  // Skyline silhouettes.
  const base = y + h;
  const bldgs: [number, number, number][] = [
    [0.02, 0.42, 0.12],
    [0.16, 0.55, 0.1],
    [0.28, 0.38, 0.12],
    [0.42, 0.62, 0.1],
    [0.54, 0.48, 0.12],
    [0.68, 0.58, 0.1],
    [0.8, 0.4, 0.12],
    [0.9, 0.5, 0.1],
  ];
  for (const [fx, fh, fw] of bldgs) {
    fillRect(x + w * fx, base - h * fh, w * fw, h * fh, [58, 58, 58]);
  }
  // Church dome.
  circle(x + w * 0.48, base - h * 0.62, Math.round(h * 0.1), [58, 58, 58]);
  vline(x + w * 0.48, base - h * 0.86, Math.round(h * 0.14), [58, 58, 58]);
  // Lit windows.
  for (let i = 0; i < 14; i++) {
    const wx = x + w * (0.05 + ((i * 37) % 88) / 100);
    const wy = base - h * (0.2 + ((i * 23) % 35) / 100);
    fillRect(wx, wy, 2, 3, [245, 200, 90]);
  }
}
function sceneNepal(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  circle(x + w * 0.82, y + h * 0.2, Math.round(h * 0.15), [245, 215, 110]);
  const base = y + h;
  polyFill(
    [
      [x + w * 0.0, base],
      [x + w * 0.28, y + h * 0.18],
      [x + w * 0.56, base],
    ],
    [138, 154, 168],
  );
  polyFill(
    [
      [x + w * 0.24, y + h * 0.3],
      [x + w * 0.28, y + h * 0.18],
      [x + w * 0.32, y + h * 0.3],
    ],
    [250, 250, 248],
  );
  polyFill(
    [
      [x + w * 0.38, base],
      [x + w * 0.62, y + h * 0.05],
      [x + w * 0.86, base],
    ],
    [107, 124, 140],
  );
  polyFill(
    [
      [x + w * 0.58, y + h * 0.2],
      [x + w * 0.62, y + h * 0.05],
      [x + w * 0.66, y + h * 0.2],
    ],
    [250, 250, 248],
  );
  polyFill(
    [
      [x + w * 0.68, base],
      [x + w * 0.86, y + h * 0.3],
      [x + w * 1.0, base],
    ],
    [160, 175, 188],
  );
}
function sceneCapitol(x: number, y: number, w: number, h: number): void {
  // Dark silhouette on pale sky: reads instantly even at 34px tall.
  fillRect(x, y, w, h, [230, 226, 216]);
  const base = y + h;
  const DARK: [number, number, number] = [74, 74, 68];
  // Dome + drum.
  circle(x + w * 0.5, base - h * 0.5, Math.round(h * 0.3), DARK);
  fillRect(x + w * 0.44, base - h * 0.52, w * 0.12, h * 0.52, DARK);
  // Main block.
  fillRect(x + w * 0.26, base - h * 0.5, w * 0.48, h * 0.5, DARK);
  // Wings.
  fillRect(x + w * 0.14, base - h * 0.3, w * 0.12, h * 0.3, DARK);
  fillRect(x + w * 0.74, base - h * 0.3, w * 0.12, h * 0.3, DARK);
  // White column gaps on the body.
  for (let i = 0; i < 5; i++) {
    fillRect(x + w * (0.33 + i * 0.075), base - h * 0.42, 2, Math.round(h * 0.3), [230, 226, 216]);
  }
  // Steps.
  hline(x + w * 0.2, base - h * 0.06, w * 0.6, DARK, 2);
  // Flag.
  vline(x + w * 0.5, y + h * 0.02, Math.round(h * 0.22), INK, 1);
  fillRect(x + w * 0.5, y + h * 0.02, Math.round(w * 0.07), Math.round(h * 0.13), RED);
}
function sceneBallot(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [238, 240, 230]);
  // Ballot paper sliding into the slot, with an outline so it reads.
  const paper: [number, number][] = [
    [x + w * 0.4, y + h * 0.06],
    [x + w * 0.6, y + h * 0.06],
    [x + w * 0.58, y + h * 0.44],
    [x + w * 0.42, y + h * 0.44],
  ];
  polyFill(paper, [255, 255, 253]);
  for (let i = 0; i < 4; i++) {
    line(paper[i][0], paper[i][1], paper[(i + 1) % 4][0], paper[(i + 1) % 4][1], MUTED);
  }
  line(x + w * 0.45, y + h * 0.18, x + w * 0.55, y + h * 0.18, MUTED);
  line(x + w * 0.45, y + h * 0.26, x + w * 0.55, y + h * 0.26, MUTED);
  // Check mark on the paper (drawn twice for weight).
  line(x + w * 0.46, y + h * 0.32, x + w * 0.49, y + h * 0.38, RED);
  line(x + w * 0.49, y + h * 0.38, x + w * 0.55, y + h * 0.28, RED);
  line(x + w * 0.46, y + h * 0.33, x + w * 0.49, y + h * 0.39, RED);
  line(x + w * 0.49, y + h * 0.39, x + w * 0.55, y + h * 0.29, RED);
  // Box, bigger.
  fillRect(x + w * 0.28, y + h * 0.44, w * 0.44, h * 0.5, [138, 47, 47]);
  fillRect(x + w * 0.28, y + h * 0.44, w * 0.44, Math.round(h * 0.07), [110, 35, 35]);
  hline(x + w * 0.36, y + h * 0.46, w * 0.28, [40, 30, 30], 2);
}
function sceneBitcoin(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [240, 230, 200]);
  const cx = x + w * 0.5;
  const cy = y + h * 0.52;
  const r = Math.round(h * 0.38);
  circle(cx, cy, r, [232, 163, 61]);
  ring(cx, cy, r, 3, [192, 127, 31]);
  drawTextCentered(cx, cy + Math.round(h * 0.14), "B", "B", 26, [255, 255, 255]);
  // Down arrow — the day's direction. Kept in the lower half of the scene
  // so it never collides with the REPORTED chip at the top right.
  const ax = x + w * 0.88;
  line(ax, y + h * 0.56, ax, y + h * 0.8, RED);
  polyFill(
    [
      [ax - 6, y + h * 0.76],
      [ax + 6, y + h * 0.76],
      [ax, y + h * 0.88],
    ],
    RED,
  );
  drawTextCentered(ax, y + h * 0.97, "-14%", "B", 12, RED);
}
const SCENES: Record<string, (x: number, y: number, w: number, h: number) => void> = {
  tanker: sceneTanker,
  kyiv: sceneKyiv,
  nepal: sceneNepal,
  capitol: sceneCapitol,
  ballot: sceneBallot,
  bitcoin: sceneBitcoin,
};

// ---------------------------------------------------------------- world map
// Coarse land mask: 60 cols (6 deg lon) x 20 rows (7 deg lat, centres 80..-53).
// Ranges [startCol, endCol] inclusive per row.
const MAP_ROWS: [number, number][][] = [
  [[12, 15], [21, 25], [32, 34], [42, 52]],
  [[2, 5], [7, 15], [20, 25], [38, 56]],
  [[2, 5], [6, 19], [26, 27], [30, 34], [36, 58]],
  [[8, 20], [29, 30], [30, 35], [35, 59]],
  [[9, 20], [28, 36], [36, 59]],
  [[9, 21], [28, 35], [36, 52], [51, 53]],
  [[9, 21], [28, 36], [36, 40], [42, 50], [51, 53]],
  [[10, 15], [28, 35], [35, 40], [41, 44], [45, 47]],
  [[11, 15], [27, 35], [35, 39], [41, 44], [45, 48]],
  [[14, 16], [27, 28], [28, 35], [41, 43], [45, 48]],
  [[16, 20], [27, 36], [45, 53]],
  [[17, 21], [28, 37], [45, 54]],
  [[17, 23], [28, 36], [45, 54]],
  [[18, 23], [29, 35], [51, 53]],
  [[18, 23], [31, 35], [48, 55]],
  [[18, 22], [32, 35], [48, 55]],
  [[18, 20], [32, 35], [49, 55], [57, 59]],
  [[17, 19], [57, 59]],
  [[17, 19]],
  [[18, 18]],
];

// ---------------------------------------------------------------- content
interface Featured {
  kicker: string;
  headline: string;
  text: string;
  tag: string;
  scene: string;
}
interface Brief {
  region: string;
  headline: string;
  tag: string;
}
interface Content {
  masthead: string;
  dateline: string;
  subline: string;
  stats: { n: string; label: string }[];
  mapHeading: string;
  timelineHeading: string;
  timeline: { t: string; x: string }[];
  pins: { n: number; place: string; lon: number; lat: number }[];
  featured: Featured[];
  briefs: Brief[];
  sports: { header: string; line: string }[];
  datecheckHeading: string;
  datecheckNote: string;
  datecheck: string[];
  sources: string;
  footer: string;
}

const MX = 24; // margin
const CW = 976; // content width
const COLS_X = [24, 344, 664];
const COL_W = 312;

function chip(x: number, y: number, text: string, bg: RGB, fg: RGB): number {
  const w = textWidth(text, "B", 10) + 12;
  fillRect(x, y, w, 15, bg);
  drawText(x + 6, y + 11, text, "B", 10, fg);
  return w;
}

function main(): void {
  const t0 = Date.now();
  const dir = process.argv[2] || path.dirname(process.argv[1]);
  const content: Content = JSON.parse(fs.readFileSync(path.join(dir, "content.json"), "utf8"));
  loadAtlas(dir);
  console.error(`stage load ${Date.now() - t0}ms`);
  fillAll(PAPER);

  // ---- masthead
  drawTextCentered(512, 54, content.masthead, "B", 58, INK);
  drawTextCentered(
    512,
    72,
    `${content.dateline}  —  ${content.subline}`,
    "B",
    13,
    INK,
  );
  hline(MX, 80, CW, INK, 2);
  hline(MX, 84, CW, INK, 1);

  // ---- stat strip
  for (let i = 0; i < 3; i++) {
    const s = content.stats[i];
    const cx = COLS_X[i] + COL_W / 2;
    drawTextCentered(cx, 128, s.n, "B", 46, INK);
    // Labels are one line each (verified in content.json).
    drawTextCentered(cx, 146, s.label, "B", 12, INK);
    if (i < 2) vline(COLS_X[i] + COL_W + 4, 100, 48, FAINT, 1);
  }
  hline(MX, 154, CW, RED, 1);

  // ---- map + timeline band
  drawText(MX, 172, "01 — " + content.mapHeading, "B", 13, RED);
  drawText(576, 172, "02 — " + content.timelineHeading, "B", 13, RED);
  // Map panel: pale tint + ink border so the map reads as a panel.
  fillRect(20, 180, 548, 82, [238, 240, 232]);
  hline(20, 180, 548, INK, 1);
  hline(20, 261, 548, INK, 1);
  vline(20, 180, 82, INK, 1);
  vline(567, 180, 82, INK, 1);
  // Dot-matrix map: x 24..560 (lon -180..180), y 188..258 (lat 84..-56).
  for (let r = 0; r < MAP_ROWS.length; r++) {
    for (const [c0, c1] of MAP_ROWS[r]) {
      for (let c = c0; c <= c1; c++) {
        fillRect(MX + Math.round(c * 8.93) + 1, 184 + Math.round(r * 3.5) + 1, 5, 2, FAINT);
      }
    }
  }
  // Pins: red disc with the white number inside it.
  for (const p of content.pins) {
    const px = MX + ((p.lon + 180) / 360) * 536;
    const py = 184 + ((84 - p.lat) / 140) * 70;
    circle(px, py, 6, RED);
    const num = String(p.n);
    drawText(
      px - textWidth(num, "B", 10) / 2,
      py + 4,
      num,
      "B",
      10,
      [255, 255, 255],
    );
  }
  // Legend under the map.
  const legend = content.pins.map((p) => `${p.n} ${p.place}`).join("  ·  ");
  drawText(MX, 274, legend, "R", 11, INK);
  // Timeline: red vertical rule with a dot per entry.
  vline(570, 186, 86, RED, 2);
  let ty = 194;
  for (const e of content.timeline) {
    circle(571, ty - 4, 3, RED);
    drawText(582, ty, e.t, "B", 12, INK);
    drawText(582 + textWidth(e.t + "  ", "B", 12), ty, e.x, "R", 12, INK);
    ty += 14;
  }

  // ---- hero row (featured 0..2)
  drawText(MX, 292, "03 — TOP STORIES", "B", 13, RED);
  const heroY = 300;
  const heroH = 32;
  for (let i = 0; i < 3; i++) {
    const f = content.featured[i];
    const x = COLS_X[i];
    SCENES[f.scene](x, heroY, COL_W, heroH);
    chip(x, heroY, f.kicker, RED, [255, 255, 255]);
    const tagW = textWidth(f.tag, "B", 10) + 12;
    chip(x + COL_W - tagW, heroY, f.tag, INK, [255, 255, 255]);
    const hLines = wrapText(x, 360, 26, f.headline, "B", 26, INK, COL_W);
    if (hLines !== 2) throw new Error(`hero ${i} headline wraps to ${hLines} lines`);
    const tLines = wrapText(x, 406, 16, f.text, "R", 13, INK, COL_W);
    if (tLines !== 1) throw new Error(`hero ${i} text wraps to ${tLines} lines`);
  }

  // ---- card row (featured 3..5)
  const cardY = 418;
  const cardH = 28;
  for (let i = 0; i < 3; i++) {
    const f = content.featured[3 + i];
    const x = COLS_X[i];
    SCENES[f.scene](x, cardY, COL_W, cardH);
    chip(x, cardY, f.kicker, RED, [255, 255, 255]);
    const tagW = textWidth(f.tag, "B", 10) + 12;
    chip(x + COL_W - tagW, cardY, f.tag, INK, [255, 255, 255]);
    const hLines = wrapText(x, 468, 20, f.headline, "B", 17, INK, COL_W);
    if (hLines !== 1) throw new Error(`card ${i} headline wraps to ${hLines} lines`);
    const tLines = wrapText(x, 486, 15, f.text, "R", 12, INK, COL_W);
    if (tLines !== 1) throw new Error(`card ${i} text wraps to ${tLines} lines`);
  }

  // ---- briefs heading
  hline(MX, 496, CW, INK, 1);
  drawText(MX, 508, "04 — THE DAY, REGION BY REGION", "B", 13, RED);
  // Tag legend with coloured squares (red = REPORTED, amber = CLAIM).
  const repW = textWidth("REPORTED", "B", 11);
  const claimW = textWidth("CLAIM", "B", 11);
  let lx = 1000 - (8 + 4 + repW + 16 + 8 + 4 + claimW);
  fillRect(lx, 499, 8, 8, RED);
  drawText(lx + 12, 508, "REPORTED", "B", 11, MUTED);
  lx += 12 + repW + 16;
  fillRect(lx, 499, 8, 8, AMBER);
  drawText(lx + 12, 508, "CLAIM", "B", 11, MUTED);

  // ---- briefs: TWO wide columns, 18px bold — the 300px gate.
  // Font test (rendered at 300px): 12px = mush, 16px = weak, 18px = reads,
  // 20px = clear. 18px in a 480px column fits every headline on one line.
  // Region labels are INLINE: the first brief of each region carries a red
  // "REGION · " prefix plus a short red tick above the group — no separate
  // header lines, which is what buys the vertical room for 18px type.
  const BRIEF_X = [24, 520];
  const BRIEF_W = 480;
  const BRIEF_LEAD = 19;
  const regions: { name: string; items: Brief[] }[] = [];
  for (const b of content.briefs) {
    let r = regions.find((g) => g.name === b.region);
    if (!r) {
      r = { name: b.region, items: [] };
      regions.push(r);
    }
    r.items.push(b);
  }
  interface Block {
    header: string;
    lines: Word[][];
  }
  const blocks: Block[] = regions.map((r) => {
    const lines: Word[][] = [];
    r.items.forEach((b, bi) => {
      const spans: Word[] = [];
      if (bi === 0) {
        spans.push({
          t: r.name,
          s: "B" as Style,
          size: 18,
          c: RED,
          w: textWidth(r.name, "B", 18),
        });
        spans.push({
          t: "·",
          s: "B" as Style,
          size: 18,
          c: RED,
          w: textWidth("·", "B", 18),
        });
      }
      spans.push(...wordsOf(b.headline, "B", 18, INK));
      spans.push({
        t: "·",
        s: "B" as Style,
        size: 11,
        c: RED,
        w: textWidth("·", "B", 11),
      });
      spans.push({
        t: b.tag,
        s: "B" as Style,
        size: 11,
        c: b.tag === "CLAIM" ? AMBER : RED,
        w: textWidth(b.tag, "B", 11),
      });
      const wrapped = wrapWords(spans, BRIEF_W);
      if (wrapped.length !== 1) {
        throw new Error(`brief wraps to ${wrapped.length} lines: ${b.headline}`);
      }
      lines.push(...wrapped);
    });
    return { header: r.name, lines };
  });
  const colH = [0, 0];
  const colBlocks: Block[][] = [[], []];
  for (const b of blocks) {
    let ci = 0;
    if (colH[1] < colH[ci]) ci = 1;
    colBlocks[ci].push(b);
    colH[ci] += b.lines.length * BRIEF_LEAD;
  }
  const maxColH = Math.max(...colH);
  if (maxColH > 361) {
    throw new Error(`briefs overflow: column heights ${colH.join(",")} > 361`);
  }
  let briefsEnd = 526;
  for (let ci = 0; ci < 2; ci++) {
    let y = 526;
    for (const b of colBlocks[ci]) {
      for (const ln of b.lines) {
        let px = BRIEF_X[ci];
        for (let k = 0; k < ln.length; k++) {
          drawText(px, y, ln[k].t, ln[k].s, ln[k].size, ln[k].c);
          px += ln[k].w + (k + 1 < ln.length ? textWidth(" ", ln[k].s, ln[k].size) : 0);
        }
        y += BRIEF_LEAD;
      }
    }
    briefsEnd = Math.max(briefsEnd, y);
  }

  // ---- sports rows (full width), flow from the briefs block
  let sy = briefsEnd + 14;
  for (const s of content.sports) {
    drawText(MX, sy, s.header, "B", 11, RED);
    drawText(MX, sy + 13, s.line, "R", 13, INK);
    sy += 27;
  }

  // ---- date-check band
  hline(MX, sy + 8, CW, INK, 1);
  drawText(MX, sy + 20, content.datecheckHeading, "B", 11, RED);
  drawText(
    1000 - textWidth(content.datecheckNote, "R", 11),
    sy + 20,
    content.datecheckNote,
    "R",
    11,
    MUTED,
  );
  const dcCols = [MX, 512];
  for (let i = 0; i < content.datecheck.length; i++) {
    const col = i < 2 ? 0 : 1;
    const row = i % 2;
    const y = sy + 33 + row * 12;
    const prefix = "NOT 3 DEC: ";
    drawText(dcCols[col], y, prefix, "B", 11, RED);
    drawText(
      dcCols[col] + textWidth(prefix, "B", 11),
      y,
      content.datecheck[i],
      "R",
      11,
      INK,
    );
  }

  // ---- footer
  const footRuleY = sy + 50;
  hline(MX, footRuleY, CW, INK, 1);
  const footY = footRuleY + 12;
  if (footY > 1021) throw new Error(`footer overflows: baseline ${footY}`);
  drawTextCentered(
    512,
    footY,
    `${content.sources}  —  ${content.footer}`,
    "R",
    11,
    MUTED,
  );

  // ---- encode + write (never delete /output itself)
  console.error(`stage layout ${Date.now() - t0}ms`);
  const png = encodePNG();
  console.error(`stage encode ${Date.now() - t0}ms`);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  const sha = crypto.createHash("sha256").update(png).digest("hex");
  const totalStories =
    content.featured.length + content.briefs.length + content.sports.length;
  const regionCount = new Set([
    ...content.briefs.map((b) => b.region),
    "SPORT",
  ]).size;
  console.log(`wrote ${outPath}`);
  console.log(`sha256 ${sha}`);
  console.log(`size ${png.length} bytes (limit 1048576)`);
  console.log(`stories ${totalStories}, regions ${regionCount}`);
  console.log(`column heights ${colH.join(",")} (limit 361)`);
}

main();
