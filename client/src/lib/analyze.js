// analyze.js - measures a design in the browser.
// Everything here runs on a <canvas>, so the image never needs a server-side
// image library. Output ("features") goes to the review engine:
//   palette     main colors and how much of the canvas each one covers (k-means)
//   background  the most common color along the edges
//   space       share of the canvas that is calm, empty background
//   texture     average edge energy (how gritty the surfaces are)
//   regions     text boxes with their text color, background color and WCAG
//               contrast. Boxes come from Azure AI Vision when it is set up;
//               otherwise from a heuristic that looks for small, busy,
//               two-tone patches that are probably text.

import { rgbToHex, hexToRgb, contrastRgb, deltaE } from './color.js';

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not open that image.'));
    img.src = src;
  });
}

function canvasOf(img, max) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { w, h, data: ctx.getImageData(0, 0, w, h).data, scale: s };
}

// ---------- palette (k-means in RGB) ----------
function palette({ data, w, h }) {
  const px = [];
  const step = Math.max(1, Math.floor((w * h) / 40000));
  for (let i = 0; i < w * h; i += step) px.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  const K = 9;
  // farthest-point initialisation for stable, distinct centers
  const cents = [px[Math.floor(px.length / 2)].slice()];
  const sample = px.filter((_, i) => i % 7 === 0);
  while (cents.length < K) {
    let best = null, bd = -1;
    for (const p of sample) {
      const d = Math.min(...cents.map((c) => (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2));
      if (d > bd) { bd = d; best = p; }
    }
    if (!best || bd < 30) break;
    cents.push(best.slice());
  }
  const assign = new Uint8Array(px.length);
  for (let it = 0; it < 10; it++) {
    const sum = cents.map(() => [0, 0, 0, 0]);
    px.forEach((p, i) => {
      let bi = 0, bd = Infinity;
      cents.forEach((c, k) => { const d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2; if (d < bd) { bd = d; bi = k; } });
      assign[i] = bi;
      const s = sum[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    });
    sum.forEach((s, k) => { if (s[3]) cents[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const counts = cents.map(() => 0);
  assign.forEach((k) => counts[k]++);
  let groups = cents.map((c, k) => ({ rgb: c, n: counts[k] })).filter((g) => g.n > 0);
  // merge near-identical colors (anti-aliasing creates in-between shades)
  groups.sort((a, b) => b.n - a.n);
  const merged = [];
  for (const g of groups) {
    const m = merged.find((x) => deltaE(x.rgb, g.rgb) < 10);
    if (m) m.n += g.n; else merged.push({ ...g });
  }
  return merged.sort((a, b) => b.n - a.n).map((g) => ({ hex: rgbToHex(...g.rgb), share: g.n / px.length }));
}

function background({ data, w, h }) {
  const buckets = new Map();
  const add = (x, y) => {
    const i = (y * w + x) * 4;
    const key = (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4);
    const b = buckets.get(key) || [0, 0, 0, 0];
    b[0] += data[i]; b[1] += data[i + 1]; b[2] += data[i + 2]; b[3]++;
    buckets.set(key, b);
  };
  for (let x = 0; x < w; x++) { add(x, 0); add(x, h - 1); }
  for (let y = 0; y < h; y++) { add(0, y); add(w - 1, y); }
  const top = [...buckets.values()].sort((a, b) => b[3] - a[3])[0];
  return [top[0] / top[3], top[1] / top[3], top[2] / top[3]];
}

function gradients({ data, w, h }) {
  const g = new Float32Array(w * h), gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    g[i] = Math.abs(gray[i + 1] - gray[i - 1]) + Math.abs(gray[i + w] - gray[i - w]);
  }
  return { g, gray };
}

// ---------- contrast inside a box, on the full-size canvas ----------
function measureBox(full, box) {
  const { data, w, h } = full;
  const x0 = Math.max(0, Math.floor(box[0] * w) - 2), y0 = Math.max(0, Math.floor(box[1] * h) - 2);
  const x1 = Math.min(w, Math.ceil((box[0] + box[2]) * w) + 2), y1 = Math.min(h, Math.ceil((box[1] + box[3]) * h) + 2);
  const px = [];
  const step = Math.max(1, Math.floor(((x1 - x0) * (y1 - y0)) / 20000));
  let k = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (k++ % step) continue;
    const i = (y * w + x) * 4;
    px.push([data[i], data[i + 1], data[i + 2], 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]]);
  }
  if (px.length < 8) return null;
  // 2-means on brightness: the bigger group is the background, the smaller one the ink
  let a = Math.min(...px.map((p) => p[3])), b = Math.max(...px.map((p) => p[3]));
  if (b - a < 4) return null;
  let A = [], B = [];
  for (let it = 0; it < 8; it++) {
    A = []; B = [];
    for (const p of px) (Math.abs(p[3] - a) <= Math.abs(p[3] - b) ? A : B).push(p);
    if (!A.length || !B.length) return null;
    a = A.reduce((s, p) => s + p[3], 0) / A.length;
    b = B.reduce((s, p) => s + p[3], 0) / B.length;
  }
  const [bgG, fgG] = A.length >= B.length ? [A, B] : [B, A];
  const mid = (a + b) / 2;
  let flips = 0;
  for (const fy of [0.35, 0.5, 0.65]) {
    const y = Math.min(h - 1, Math.round(y0 + (y1 - y0) * fy));
    let prev = null;
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4, v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] > mid;
      if (prev !== null && v !== prev) flips++;
      prev = v;
    }
  }
  flips /= 3;
  const mean = (list) => [0, 1, 2].map((c) => list.reduce((s, p) => s + p[c], 0) / list.length);
  const bg = mean(bgG);
  const bgL = bgG.reduce((s, p) => s + p[3], 0) / bgG.length;
  // use the ink pixels furthest from the background (skips anti-aliased edges)
  const ink = fgG.slice().sort((p, q) => Math.abs(q[3] - bgL) - Math.abs(p[3] - bgL)).slice(0, Math.max(3, Math.ceil(fgG.length * 0.35)));
  const fg = mean(ink);
  return { fg: rgbToHex(...fg), bg: rgbToHex(...bg), ratio: Math.round(contrastRgb(fg, bg) * 100) / 100, inkShare: fgG.length / px.length, flips, aspect: (x1 - x0) / Math.max(1, y1 - y0) };
}

// Rough device-pixel ratio guess so text size reads like CSS px
function dprGuess(w, h) {
  if (h > w * 1.5) return Math.min(3, Math.max(1, Math.round(w / 400)));
  return w > 2200 ? 2 : 1;
}

function heuristicRegions(small, full, bg) {
  const { w, h } = small;
  const { g, gray } = gradients(small);
  const cell = 6, cw = Math.ceil(w / cell), ch = Math.ceil(h / cell);
  const busy = new Uint8Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    let sum = 0, mn = 255, mx = 0, n = 0;
    for (let y = cy * cell; y < Math.min(h, cy * cell + cell); y++) for (let x = cx * cell; x < Math.min(w, cx * cell + cell); x++) {
      const i = y * w + x; sum += g[i]; mn = Math.min(mn, gray[i]); mx = Math.max(mx, gray[i]); n++;
    }
    if (sum / n > 5 && mx - mn > 10) busy[cy * cw + cx] = 1;
  }
  // 1) runs of busy cells along each row (letters in a line, small gaps allowed)
  const segs = [];
  for (let cy = 0; cy < ch; cy++) {
    let start = -1, gap = 0;
    for (let cx = 0; cx <= cw; cx++) {
      const on = cx < cw && busy[cy * cw + cx];
      if (on) { if (start < 0) start = cx; gap = 0; }
      else if (start >= 0 && ++gap > 2) { const end = cx - gap; if (end - start >= 2) segs.push({ x0: start, x1: end, y0: cy, y1: cy }); start = -1; gap = 0; }
    }
  }
  const toBox = (g) => [(g.x0 * cell) / w, (g.y0 * cell) / h, Math.min(1, ((g.x1 - g.x0 + 1) * cell) / w), Math.min(1, ((g.y1 - g.y0 + 1) * cell) / h)];
  // 2) stack runs from the row above when they overlap and have the same ink color,
  //    so a title and the subtitle right under it stay separate lines
  for (const sg of segs) sg.m = measureBox(full, toBox(sg));
  const groups = [];
  for (const sg of segs) {
    if (!sg.m) continue;
    const g = groups.find((g) => g.y1 === sg.y0 - 1 && Math.min(g.x1, sg.x1) - Math.max(g.x0, sg.x0) > 0.3 * (sg.x1 - sg.x0)
      && deltaE(hexToRgb(g.m.fg), hexToRgb(sg.m.fg)) < 14 && deltaE(hexToRgb(g.m.bg), hexToRgb(sg.m.bg)) < 14);
    if (g) { g.x0 = Math.min(g.x0, sg.x0); g.x1 = Math.max(g.x1, sg.x1); g.y1 = sg.y0; }
    else groups.push({ ...sg });
  }
  const out = groups.filter((g) => (g.y1 - g.y0 + 1) <= ch * 0.2 && (g.x1 - g.x0 + 1) * (g.y1 - g.y0 + 1) <= cw * ch * 0.12).map(toBox);
  const dpr = dprGuess(full.w / full.scale, full.h / full.scale);
  return out
    .map((box, i) => ({ box, m: measureBox(full, box), i }))
    .filter((r) => r.m && r.m.inkShare > 0.04 && r.m.inkShare < 0.6 && r.m.flips >= 6 && r.m.flips / r.m.aspect >= 1.2) // looks like letters, not a shape edge
    .sort((a, b) => a.m.ratio - b.m.ratio)
    .slice(0, 24)
    .map(({ box, m: { flips, aspect, ...m }, i }) => ({ id: 'h' + i, source: 'heuristic', box, ...m, heightPx: (box[3] * full.h / full.scale) / 1.3 / dpr }));
}

export async function analyzeDesign(img, vision) {
  const small = canvasOf(img, 360);
  const full = canvasOf(img, 2000);
  const bgRgb = background(small);
  const pal = palette(small);
  const { g } = gradients(small);
  // empty space: calm cells that are close to the background color
  const cell = 12;
  let calm = 0, cells = 0, energy = 0;
  for (let cy = 0; cy + cell <= small.h; cy += cell) for (let cx = 0; cx + cell <= small.w; cx += cell) {
    let sum = 0, dist = 0;
    for (let y = cy; y < cy + cell; y++) for (let x = cx; x < cx + cell; x++) {
      const i = y * small.w + x; sum += g[i];
      dist += Math.abs(small.data[i * 4] - bgRgb[0]) + Math.abs(small.data[i * 4 + 1] - bgRgb[1]) + Math.abs(small.data[i * 4 + 2] - bgRgb[2]);
    }
    const n = cell * cell;
    cells++; energy += sum / n;
    if (sum / n < 5 && dist / n < 45) calm++;
  }
  const W = img.naturalWidth, H = img.naturalHeight;
  let regions;
  if (vision?.lines?.length) {
    const vw = vision.width || W, vh = vision.height || H;
    const dpr = dprGuess(W, H);
    regions = vision.lines.slice(0, 60).map((l, i) => {
      const box = [l.box[0] / vw, l.box[1] / vh, l.box[2] / vw, l.box[3] / vh];
      return { id: 'v' + i, source: 'vision', text: l.text, box, ...(measureBox(full, box) || {}), heightPx: (l.box[3] * (H / vh)) / 1.3 / dpr };
    }).filter((r) => r.fg);
  } else {
    regions = heuristicRegions(small, full, bgRgb);
  }
  return {
    width: W, height: H,
    background: rgbToHex(...bgRgb),
    palette: pal.slice(0, 10),
    space: cells ? calm / cells : 0,
    texture: Math.min(1, energy / cells / 60),
    regions,
  };
}
