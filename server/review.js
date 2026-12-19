// review.js - the review engine.
// Turns the measurements the browser takes from a design (colors, empty space,
// text boxes and their contrast) into suggestion cards. Two kinds of rules:
//   objective  - accessibility (WCAG contrast, text size) and the brand kit.
//                These do not depend on the theme, so they stay when the
//                designer switches themes.
//   subjective - theme fit (saturation, background lightness, number of
//                colors, empty space, texture), measured against the rubric
//                of the chosen theme.
// The AI never changes the design: every card waits for Accept, Edit or Dismiss.

const C = require('./color');

const pct = (v) => Math.round(v * 100) + '%';
const short = (t, n = 28) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
// pins sit just past the end of the line, so they don't cover the words
const center = (b) => ({ x: Math.min(0.97, b[0] + b[2] + 0.02), y: b[1] + b[3] / 2 });

// chroma = how colorful (0 grey .. 1 pure color); HSL saturation calls cream 'colorful', chroma doesn't
const chroma = (hex) => { const [r, g, b] = C.hexToRgb(hex); return (Math.max(r, g, b) - Math.min(r, g, b)) / 255; };

function accentsOf(f) {
  return (f.palette || [])
    .filter((p) => p.share >= 0.02 && chroma(p.hex) >= 0.15 && C.deltaE(p.hex, f.background) > 12)
    .slice(0, 8);
}

function themeMetrics(f, theme) {
  const acc = accentsOf(f);
  const total = acc.reduce((s, p) => s + p.share, 0) || 1;
  const avgSat = acc.length ? acc.reduce((s, p) => s + C.hsl(p.hex)[1] * p.share, 0) / total : 0;
  const bgL = C.hsl(f.background)[2];
  const out = (v, [a, b]) => (v < a ? a - v : v > b ? v - b : 0);
  const pen = {
    sat: acc.length ? out(avgSat, theme.sat) * 120 : theme.sat[0] > 0.3 ? 25 : 0,
    light: out(bgL, theme.light) * 100,
    colors: Math.max(0, acc.length - theme.maxColors) * 8,
    space: out(f.space, theme.space) * 80,
    texture: theme.texture ? Math.max(0, theme.texture - f.texture) * 150 : 0,
  };
  const total_pen = Object.values(pen).reduce((s, v) => s + v, 0);
  return { acc, avgSat, bgL, pen, fit: Math.round(C.clamp(100 - total_pen, 15, 100)) };
}

function build({ features: f, theme, project, settings }) {
  const level = project?.a11y?.level === 'AAA' ? 'AAA' : 'AA';
  const brand = project?.brand || {};
  const minPx = Number(brand.minTextPx) || (theme.id === 'compact' ? 11 : 12);
  const out = [];
  const add = (s) => out.push({ status: 'open', ...s });

  // ---------- Accessibility: contrast ----------
  const regions = (f.regions || []).filter((r) => r.fg && r.bg);
  const low = regions
    .map((r) => {
      const large = r.heightPx >= 24;
      const need = level === 'AAA' ? (large ? 4.5 : 7) : large ? 3 : 4.5;
      return { r, need, large };
    })
    .filter(({ r, need }) => r.ratio < need && r.ratio >= 1.05)
    .sort((a, b) => a.r.ratio - b.r.ratio)
    .slice(0, 4);
  for (const { r, need, large } of low) {
    const to = C.fixContrast(r.fg, r.bg, need + 0.3);
    const vision = r.source === 'vision';
    add({
      key: 'contrast:' + r.id,
      kind: 'accessibility', label: 'Accessibility',
      title: r.text ? `Make “${short(r.text)}” readable` : 'Possible low-contrast text',
      ruleWhy: `${large ? 'Large text' : 'Text'} needs ${need} : 1 contrast (WCAG ${level}). This ${vision ? 'line' : 'area'} is ${r.ratio.toFixed(1)} : 1 on the ${C.colorName(r.bg)}.`,
      themeWhy: `The fix keeps the same hue, so it still reads as ${theme.name}. Only the lightness changes.`,
      fix: { type: 'color', from: r.fg, to, box: r.box, mode: 'box', bg: r.bg, need },
      edit: 'color',
      fixText: `Change the ${vision ? 'text' : 'lighter marks'} to ${to} (${C.contrast(to, r.bg).toFixed(1)} : 1).`,
      confidence: vision ? 0.94 : r.ratio > 3.5 ? 0.62 : 0.72,
      effort: 'Easy fix',
      pin: center(r.box),
      note: vision ? `can't read this on the ${C.colorName(r.bg)}` : 'is this text? hard to read',
    });
  }

  // ---------- Accessibility: tiny text (needs real text boxes from Azure AI Vision) ----------
  regions
    .filter((r) => r.source === 'vision' && r.heightPx > 0 && r.heightPx < minPx)
    .sort((a, b) => a.heightPx - b.heightPx)
    .slice(0, 2)
    .forEach((r) => {
      const target = Math.max(minPx + 2, 14);
      add({
        key: 'size:' + r.id,
        kind: 'accessibility', label: 'Accessibility',
        title: r.text ? `Bump up “${short(r.text, 22)}”` : 'Bump up the tiny text',
        ruleWhy: `Body text should be at least ${minPx} px on a 1440 px wide screen. This line is about ${Math.round(r.heightPx)} px.`,
        themeWhy: theme.id === 'compact' ? 'Compact can be dense, but it still has to be legible.' : `${theme.name} doesn't need tiny type to look good.`,
        fix: { type: 'size', from: Math.round(r.heightPx), to: target, box: r.box },
        edit: 'size',
        fixText: `Set this text to ${target} px.`,
        confidence: 0.86, effort: 'Easy fix',
        pin: center(r.box), note: 'squint-level small',
      });
    });

  // ---------- Brand kit ----------
  const brandColors = (brand.colors || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const m = themeMetrics(f, theme);
  if (brandColors.length) {
    m.acc.slice(0, 3).forEach((p) => {
      const near = brandColors.map((b) => ({ b, d: C.deltaE(p.hex, b) })).sort((a, b) => a.d - b.d)[0];
      if (near.d > 20) {
        add({
          key: 'brand:' + p.hex,
          kind: 'brand', label: 'Brand rule',
          title: `Swap ${p.hex} for your brand ${near.b}`,
          ruleWhy: `Your brand kit allows ${brandColors.join(', ')}. ${p.hex} covers ${pct(p.share)} of the design and isn't one of them.`,
          themeWhy: `${near.b} is the closest brand color, so the mood of ${theme.name} stays about the same.`,
          fix: { type: 'color', from: p.hex, to: near.b, mode: 'global' },
          edit: 'color',
          fixText: `Recolor ${p.hex} to ${near.b} everywhere.`,
          confidence: C.clamp(0.7 + p.share, 0.7, 0.92), effort: 'Easy fix',
        });
      }
    });
  }

  // ---------- Theme fit ----------
  const gain = (v) => Math.max(3, Math.min(30, Math.round(v)));
  if (m.pen.sat > 2) {
    const top = m.acc[0];
    const wantMore = !top || m.avgSat < theme.sat[0];
    if (top) {
      const [h, , l] = C.hsl(top.hex);
      const target = wantMore ? Math.min(1, theme.sat[0] + 0.15) : theme.sat[1] - 0.1;
      const to = C.fromHsl(h, target, l);
      add({
        key: 'theme:sat', kind: 'theme', label: theme.name + ' theme',
        title: wantMore ? 'Turn up the color' : 'Calm the colors down',
        ruleWhy: `Average accent saturation is ${pct(m.avgSat)}.`,
        themeWhy: `${theme.name} wants saturation between ${pct(theme.sat[0])} and ${pct(theme.sat[1])}. ${theme.description}`,
        fix: { type: 'color', from: top.hex, to, mode: 'global' },
        edit: 'saturation',
        fixText: `Take the main accent ${top.hex} to ${to} (${pct(target)} saturation).`,
        confidence: 0.8, effort: 'Easy fix', gain: gain(m.pen.sat),
      });
    } else {
      add({
        key: 'theme:sat', kind: 'theme', label: theme.name + ' theme',
        title: 'Add a pop of color',
        ruleWhy: 'The design has no real accent color yet.',
        themeWhy: `${theme.name} is about color: ${theme.description}`,
        fix: { type: 'note' }, edit: 'note',
        fixText: `Pick one accent from the ${theme.name} palette (${theme.swatch.join(', ')}) for the main call to action.`,
        confidence: 0.7, effort: 'Medium', gain: gain(m.pen.sat),
      });
    }
  }
  if (m.pen.light > 2) {
    const [h, s] = C.hsl(f.background);
    const lighter = m.bgL < theme.light[0];
    const target = lighter ? theme.light[0] + 0.08 : theme.light[1] - 0.08;
    const to = C.fromHsl(h, s, target);
    add({
      key: 'theme:light', kind: 'theme', label: theme.name + ' theme',
      title: lighter ? 'Lighten the background' : 'Darken the background',
      ruleWhy: `The background ${f.background} is ${pct(m.bgL)} light.`,
      themeWhy: `${theme.name} backgrounds sit between ${pct(theme.light[0])} and ${pct(theme.light[1])} lightness.`,
      fix: { type: 'color', from: f.background, to, mode: 'flood' },
      edit: 'color',
      fixText: `Change the background to ${to}.`,
      confidence: 0.78, effort: 'Easy fix', gain: gain(m.pen.light),
    });
  }
  if (m.acc.length > theme.maxColors) {
    const small = m.acc[m.acc.length - 1];
    const into = m.acc.slice(0, -1).map((p) => ({ p, d: C.deltaE(p.hex, small.hex) })).sort((a, b) => a.d - b.d)[0].p;
    add({
      key: 'theme:colors', kind: 'theme', label: theme.name + ' theme',
      title: `Use one less color`,
      ruleWhy: `There are ${m.acc.length} accent colors. ${small.hex} only covers ${pct(small.share)}.`,
      themeWhy: `${theme.name} uses ${theme.maxColors === 1 ? 'one accent' : 'at most ' + theme.maxColors + ' accent colors'}.`,
      fix: { type: 'color', from: small.hex, to: into.hex, mode: 'global' },
      edit: 'color',
      fixText: `Merge ${small.hex} into ${into.hex}.`,
      confidence: 0.74, effort: 'Easy fix', gain: gain(m.pen.colors),
    });
  }
  if (m.pen.space > 3) {
    const tight = f.space < theme.space[0];
    add({
      key: 'theme:space', kind: 'theme', label: theme.name + ' theme',
      title: tight ? 'Give it room to breathe' : 'Fill the space a little',
      ruleWhy: `About ${pct(f.space)} of the canvas is empty.`,
      themeWhy: `${theme.name} likes ${pct(theme.space[0])} to ${pct(theme.space[1])} empty space.`,
      fix: { type: 'note' }, edit: 'note',
      fixText: tight ? 'Remove one element or increase the margins around the main block.' : 'Make the main element bigger or bring related items closer together.',
      confidence: 0.7, effort: 'Medium', gain: gain(m.pen.space),
    });
  }
  if (m.pen.texture > 3) {
    add({
      key: 'theme:texture', kind: 'theme', label: theme.name + ' theme',
      title: 'Add some grit',
      ruleWhy: 'The surfaces are very smooth and flat.',
      themeWhy: `${theme.name}: ${theme.description}`,
      fix: { type: 'note' }, edit: 'note',
      fixText: 'Try a paper, halftone or noise texture on the background.',
      confidence: 0.66, effort: 'Medium', gain: gain(m.pen.texture),
    });
  }

  const min = (settings?.minConfidence ?? 60) / 100;
  const shown = out.filter((s) => s.confidence >= min);
  return { suggestions: shown, hidden: out.length - shown.length, fitBase: m.fit };
}

// Re-run for a design. Objective cards keep their decisions across theme
// switches; decided theme cards are kept as history; open ones are replaced.
function review({ features, theme, project, settings, previous }) {
  const fresh = build({ features, theme, project, settings });
  fresh.suggestions.forEach((s) => { if (s.kind === 'theme') s.themeId = theme.id; });
  const prev = previous?.suggestions || [];
  const byKey = new Map(prev.map((s) => [s.key, s]));
  let n = prev.reduce((m, s) => Math.max(m, s.n || 0), 0);
  const switching = previous && previous.themeId !== theme.id;
  const list = [];
  for (const s of fresh.suggestions) {
    const old = byKey.get(s.key);
    if (old && s.kind !== 'theme') {
      list.push({ ...s, id: old.id, n: old.n, status: old.status, applied: old.applied, reason: old.reason, decidedBy: old.decidedBy, stayed: !!switching });
      byKey.delete(s.key);
    } else if (old && !switching) {
      list.push({ ...s, id: old.id, n: old.n, status: old.status, applied: old.applied, reason: old.reason, decidedBy: old.decidedBy });
      byKey.delete(s.key);
    } else {
      list.push({ ...s, id: s.key.replace(/[^a-z0-9]/gi, '').slice(0, 24) + '-' + (++n), n, fresh: !!switching });
    }
  }
  // keep earlier decisions the new run didn't produce (accepted/edited stay applied)
  for (const old of byKey.values()) {
    if (old.status === 'accepted' || old.status === 'edited' || (old.status === 'dismissed' && old.kind !== 'theme')) list.push({ ...old, stayed: false, fresh: false });
  }
  return { themeId: theme.id, fitBase: fresh.fitBase, hidden: fresh.hidden, suggestions: list };
}

function fitNow(rev) {
  if (!rev) return null;
  const g = rev.suggestions
    .filter((s) => s.kind === 'theme' && s.themeId === rev.themeId && (s.status === 'accepted' || s.status === 'edited'))
    .reduce((sum, s) => sum + (s.gain || 0), 0);
  return Math.min(100, rev.fitBase + g);
}

module.exports = { review, fitNow, themeMetrics };
