// recolor.js - builds the "After" preview by applying accepted/edited color
// fixes to the pixels of the original design. Pixels close to the old color
// move toward the new one (partially for anti-aliased edges), so text and
// shapes keep their shading. Modes:
//   box    only inside the suggestion's box (one line of text)
//   global everywhere in the design (a palette change)
//   flood  only the background connected to the edges (so text on it is safe)

import { hexToRgb } from './color.js';

const TOL = 70;

export function renderAfter(img, fixes, max = 2400) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  if (!fixes.length) return c;
  const im = ctx.getImageData(0, 0, w, h), d = im.data;

  for (const f of fixes) {
    const from = hexToRgb(f.from), to = hexToRgb(f.to);
    const delta = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const dist = (i) => Math.hypot(d[i] - from[0], d[i + 1] - from[1], d[i + 2] - from[2]);
    const shift = (i, wgt) => { d[i] += delta[0] * wgt; d[i + 1] += delta[1] * wgt; d[i + 2] += delta[2] * wgt; };

    if (f.mode === 'flood') {
      const mask = new Uint8Array(w * h), q = [];
      const tryPush = (x, y) => { const k = y * w + x; if (!mask[k] && dist(k * 4) < 40) { mask[k] = 1; q.push(k); } };
      for (let x = 0; x < w; x++) { tryPush(x, 0); tryPush(x, h - 1); }
      for (let y = 0; y < h; y++) { tryPush(0, y); tryPush(w - 1, y); }
      while (q.length) {
        const k = q.pop(), x = k % w, y = (k / w) | 0;
        if (x > 0) tryPush(x - 1, y); if (x < w - 1) tryPush(x + 1, y);
        if (y > 0) tryPush(x, y - 1); if (y < h - 1) tryPush(x, y + 1);
      }
      for (let k = 0; k < w * h; k++) if (mask[k]) shift(k * 4, 1);
      continue;
    }
    let x0 = 0, y0 = 0, x1 = w, y1 = h;
    if (f.mode === 'box' && f.box) {
      x0 = Math.max(0, Math.floor(f.box[0] * w) - 3); y0 = Math.max(0, Math.floor(f.box[1] * h) - 3);
      x1 = Math.min(w, Math.ceil((f.box[0] + f.box[2]) * w) + 3); y1 = Math.min(h, Math.ceil((f.box[1] + f.box[3]) * h) + 3);
    }
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4, dd = dist(i);
      if (dd < TOL) shift(i, 1 - (dd / TOL) ** 2);
    }
  }
  ctx.putImageData(im, 0, 0);
  return c;
}

// Fixes that are currently applied (accepted/edited) plus an optional draft
export function activeFixes(suggestions, draft) {
  const out = [];
  for (const s of suggestions) {
    if (s.fix?.type !== 'color') continue;
    let to = null;
    if (draft && draft.sid === s.id) to = draft.value;
    else if (s.status === 'accepted' || s.status === 'edited') to = s.applied;
    if (to) out.push({ from: s.fix.from, to, mode: s.fix.mode, box: s.fix.box });
  }
  return out;
}
