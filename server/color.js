// color.js - color math used by the review engine (WCAG contrast, HSL, Lab).

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();

function luminance([r, g, b]) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const la = luminance(hexToRgb(a)), lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function hslToRgb([h, s, l]) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
const hsl = (hex) => rgbToHsl(hexToRgb(hex));
const fromHsl = (h, s, l) => rgbToHex(...hslToRgb([h, clamp(s, 0, 1), clamp(l, 0, 1)]));

function toLab([r, g, b]) {
  const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const [R, G, B] = [f(r), f(g), f(b)];
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const g3 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = g3(x); y = g3(y); z = g3(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function deltaE(a, b) {
  const [l1, a1, b1] = toLab(hexToRgb(a)), [l2, a2, b2] = toLab(hexToRgb(b));
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

// Smallest lightness change to `fg` (same hue) that reaches `target` contrast on `bg`.
function fixContrast(fg, bg, target) {
  const [h, s, l] = hsl(fg);
  let best = null;
  for (const dir of [-1, 1]) {
    for (let step = 0; step <= 100; step++) {
      const nl = l + dir * step / 100;
      if (nl < 0 || nl > 1) break;
      const c = fromHsl(h, s, nl);
      if (contrast(c, bg) >= target) {
        if (!best || step < best.step) best = { step, color: c };
        break;
      }
    }
  }
  if (best) return best.color;
  return contrast('#FFFFFF', bg) > contrast('#111111', bg) ? '#FFFFFF' : '#111111';
}

// Plain-language color name, for "on the teal" style explanations.
function colorName(hex) {
  const [h, s, l] = hsl(hex);
  if (l > 0.93) return 'white';
  if (l < 0.1) return 'black';
  if (s < 0.12) return l > 0.65 ? 'light grey' : l < 0.35 ? 'dark grey' : 'grey';
  const names = [[15, 'red'], [40, 'orange'], [65, 'yellow'], [150, 'green'], [190, 'teal'], [250, 'blue'], [290, 'purple'], [335, 'pink'], [360, 'red']];
  const base = names.find(([max]) => h < max)[1];
  const tone = l > 0.75 ? 'light ' : l < 0.3 ? 'dark ' : '';
  return tone + base;
}

module.exports = { clamp, hexToRgb, rgbToHex, contrast, hsl, fromHsl, deltaE, fixContrast, colorName };
