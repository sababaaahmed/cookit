// server.js - cook.it (COM440 final project)
// Express + Socket.IO. Password login (first name + shared password, like the
// chat homework), JSON-file storage, design uploads, the review engine, optional
// Azure AI services and real-time team review.

require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const session = require('express-session');
const multer = require('multer');
const { Server } = require('socket.io');

const { db, save, id, UPLOAD_DIR } = require('./store');
const { review, fitNow, themeMetrics } = require('./review');
const azure = require('./azure');

const PORT = Number(process.env.PORT) || 8054;
const SHARED_PASSWORD = process.env.SHARED_PASSWORD || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
if (!SHARED_PASSWORD || !ADMIN_PASSWORD) console.warn('[cook.it] Set SHARED_PASSWORD and ADMIN_PASSWORD in .env - nobody can log in until you do.');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 },
});
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);

// ---------- helpers ----------
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const userKey = (name) => name.trim().toLowerCase();
const me = (req) => (req.session.userKey ? db.users[req.session.userKey] : null);
const str = (v, n = 80) => String(v ?? '').trim().slice(0, n);
const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : null);
const themeById = (tid) => db.themes.find((t) => t.id === tid) || db.themes[0];

function auth(req, res, next) {
  const u = me(req);
  if (!u || u.blocked) return res.status(401).json({ error: 'Please log in.' });
  u.lastActive = Date.now();
  save();
  req.user = u;
  next();
}
const editor = (req, res, next) => (req.user.role === 'viewer' ? res.status(403).json({ error: 'Viewers can look and comment, but not change things.' }) : next());
const admin = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only.' }));

function canSee(user, project) {
  return user.role === 'admin' || project.createdBy === user.key || project.kind !== 'personal' || (project.members || []).includes(user.key);
}
function designOr404(req, res) {
  const d = db.designs.find((x) => x.id === req.params.id);
  const p = d && db.projects.find((x) => x.id === d.projectId);
  if (!d || !p || !canSee(req.user, p)) { res.status(404).json({ error: 'Design not found.' }); return null; }
  return { d, p };
}
function publicDesign(d) {
  const p = db.projects.find((x) => x.id === d.projectId);
  const rev = d.review;
  const fits = d.features ? Object.fromEntries(db.themes.map((t) => [t.id, themeMetrics(d.features, t).fit])) : {};
  return {
    id: d.id, projectId: d.projectId, projectName: p?.name, name: d.name, version: d.version,
    createdBy: d.createdBy, createdAt: d.createdAt, width: d.width, height: d.height,
    caption: d.vision?.caption || null,
    visionUsed: !!d.vision?.lines,
    review: rev ? { ...rev, fit: fitNow(rev) } : null,
    fits,
  };
}
const room = (designId) => 'design:' + designId;

// ---------- auth ----------
app.post('/api/login', (req, res) => {
  const name = str(req.body.name, 24).replace(/[<>]/g, '');
  const asAdmin = !!req.body.admin;
  if (!name) return res.status(400).json({ error: 'Type your first name.' });
  const pw = asAdmin ? ADMIN_PASSWORD : SHARED_PASSWORD;
  if (!pw || !safeEq(req.body.password || '', pw)) return res.status(401).json({ error: asAdmin ? 'That is not the admin password.' : 'Wrong password. Ask your team or class for it.' });
  const key = userKey(name);
  const u = db.users[key] || (db.users[key] = { key, name, role: 'designer', createdAt: Date.now() });
  if (u.blocked) return res.status(403).json({ error: 'This account was turned off by an admin.' });
  if (asAdmin) u.role = 'admin';
  u.lastActive = Date.now();
  save();
  req.session.regenerate(() => {
    req.session.userKey = key;
    res.json({ ok: true });
  });
});
app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/me', auth, (req, res) => {
  res.json({
    user: { key: req.user.key, name: req.user.name, role: req.user.role },
    settings: db.settings,
    ai: { vision: azure.visionConfigured(), openai: azure.openaiConfigured() },
  });
});

// ---------- themes ----------
app.get('/api/themes', auth, (req, res) => res.json(db.themes));

// ---------- projects ----------
app.get('/api/projects', auth, (req, res) => {
  const list = db.projects.filter((p) => canSee(req.user, p)).map((p) => {
    const ds = db.designs.filter((d) => d.projectId === p.id);
    const reviewing = new Set(ds.flatMap((d) => [...(presence.get(d.id)?.values() || [])])).size;
    return { ...p, designCount: ds.length, reviewing, theme: themeById(p.themeId).name };
  });
  res.json(list.sort((a, b) => b.createdAt - a.createdAt));
});

app.post('/api/projects', auth, editor, (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 60);
  if (!name) return res.status(400).json({ error: 'Give the project a name.' });
  const kind = ['personal', 'brand', 'team'].includes(b.kind) ? b.kind : 'personal';
  const p = {
    id: id(), name, kind,
    themeId: themeById(b.themeId).id,
    brand: {
      colors: (Array.isArray(b.brand?.colors) ? b.brand.colors : []).map(hex).filter(Boolean).slice(0, 6),
      minTextPx: Math.min(40, Math.max(0, Number(b.brand?.minTextPx) || 0)) || null,
      notes: str(b.brand?.notes, 400),
    },
    a11y: { level: b.a11y?.level === 'AAA' ? 'AAA' : 'AA' },
    members: (Array.isArray(b.invite) ? b.invite : []).map((n) => userKey(str(n, 24))).filter(Boolean).slice(0, 20),
    createdBy: req.user.key, createdAt: Date.now(),
  };
  db.projects.push(p);
  save();
  res.json(p);
});

app.delete('/api/projects/:id', auth, (req, res) => {
  const p = db.projects.find((x) => x.id === req.params.id);
  if (!p || !(req.user.role === 'admin' || p.createdBy === req.user.key)) return res.status(404).json({ error: 'Not found.' });
  for (const d of db.designs.filter((x) => x.projectId === p.id)) fs.rm(path.join(UPLOAD_DIR, d.file), () => {});
  db.designs = db.designs.filter((x) => x.projectId !== p.id);
  db.projects = db.projects.filter((x) => x.id !== p.id);
  save();
  res.json({ ok: true });
});

app.get('/api/projects/:id', auth, (req, res) => {
  const p = db.projects.find((x) => x.id === req.params.id);
  if (!p || !canSee(req.user, p)) return res.status(404).json({ error: 'Not found.' });
  const designs = db.designs.filter((d) => d.projectId === p.id).sort((a, b) => b.createdAt - a.createdAt).map(publicDesign);
  res.json({ ...p, designs });
});

// ---------- designs ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, id(12) + ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' }[file.mimetype] || '')),
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.mimetype)),
});

app.post('/api/projects/:id/designs', auth, editor, (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'That file is over 20 MB.' : 'Upload failed.' });
    const p = db.projects.find((x) => x.id === req.params.id);
    if (!p || !canSee(req.user, p)) { if (req.file) fs.rm(req.file.path, () => {}); return res.status(404).json({ error: 'Project not found.' }); }
    if (!req.file) return res.status(400).json({ error: 'Use a PNG, JPG, WEBP or GIF image.' });
    const name = str(req.body.name || req.file.originalname.replace(/\.[^.]+$/, ''), 60) || 'Untitled';
    const version = db.designs.filter((d) => d.projectId === p.id && d.name === name).length + 1;
    const d = { id: id(), projectId: p.id, name, file: req.file.filename, mime: req.file.mimetype, version, createdBy: req.user.key, createdAt: Date.now(), themeId: themeById(req.body.themeId || p.themeId).id };
    db.designs.push(d);
    save();
    res.json(publicDesign(d));
  });
});

app.get('/api/designs/:id', auth, (req, res) => {
  const r = designOr404(req, res);
  if (!r) return;
  res.json({
    design: publicDesign(r.d),
    project: r.p,
    themeId: r.d.review?.themeId || r.d.themeId || r.p.themeId,
    summary: r.d.summary || null,
    comments: db.comments.filter((c) => c.designId === r.d.id),
  });
});

app.get('/api/designs/:id/image', auth, (req, res) => {
  const r = designOr404(req, res);
  if (!r) return;
  res.type(r.d.mime).sendFile(path.join(UPLOAD_DIR, path.basename(r.d.file)));
});

app.delete('/api/designs/:id', auth, (req, res) => {
  const r = designOr404(req, res);
  if (!r) return;
  if (!(req.user.role === 'admin' || r.d.createdBy === req.user.key)) return res.status(403).json({ error: 'Only the uploader can delete this.' });
  fs.rm(path.join(UPLOAD_DIR, path.basename(r.d.file)), () => {});
  db.designs = db.designs.filter((x) => x.id !== r.d.id);
  db.comments = db.comments.filter((c) => c.designId !== r.d.id);
  save();
  res.json({ ok: true });
});

// Text + caption from Azure AI Vision (cached per design)
app.post('/api/designs/:id/vision', auth, editor, async (req, res) => {
  const r = designOr404(req, res);
  if (!r) return;
  if (r.d.vision) return res.json(r.d.vision);
  if (!db.settings.vision || !azure.visionConfigured()) return res.json({ lines: null, reason: azure.visionConfigured() ? 'off' : 'not configured' });
  try {
    const buf = fs.readFileSync(path.join(UPLOAD_DIR, path.basename(r.d.file)));
    r.d.vision = await azure.analyzeImage(buf);
    save();
    res.json(r.d.vision);
  } catch (e) {
    console.error('[vision]', e.message);
    res.json({ lines: null, reason: 'error' });
  }
});

// Run (or re-run) the review against a theme
app.post('/api/designs/:id/review', auth, editor, async (req, res) => {
  const r = designOr404(req, res);
  if (!r) return;
  const f = req.body.features;
  if (f) {
    if (!hex(f.background) || !Array.isArray(f.palette)) return res.status(400).json({ error: 'Bad measurements.' });
    r.d.features = {
      width: Number(f.width) || 0, height: Number(f.height) || 0,
      background: hex(f.background),
      palette: f.palette.slice(0, 12).map((p) => ({ hex: hex(p.hex), share: Number(p.share) || 0 })).filter((p) => p.hex),
      space: Math.min(1, Math.max(0, Number(f.space) || 0)),
      texture: Math.min(1, Math.max(0, Number(f.texture) || 0)),
      regions: (Array.isArray(f.regions) ? f.regions : []).slice(0, 60).map((g, i) => ({
        id: str(g.id || i, 20), text: g.text ? str(g.text, 120) : null, source: g.source === 'vision' ? 'vision' : 'heuristic',
        box: (g.box || []).slice(0, 4).map((v) => Math.min(1, Math.max(0, Number(v) || 0))),
        fg: hex(g.fg), bg: hex(g.bg), ratio: Number(g.ratio) || 1, heightPx: Number(g.heightPx) || 0,
      })),
    };
    r.d.width = r.d.features.width; r.d.height = r.d.features.height;
  }
  if (!r.d.features) return res.status(400).json({ error: 'Measure the design first.' });
  const theme = themeById(req.body.themeId || r.d.review?.themeId || r.d.themeId || r.p.themeId);
  const rev = review({ features: r.d.features, theme, project: r.p, settings: db.settings, previous: r.d.review });
  r.d.summary = null;
  if (db.settings.openai && azure.openaiConfigured()) {
    try {
      const open = rev.suggestions.filter((s) => s.status === 'open');
      const ai = await azure.explain({ theme, caption: r.d.vision?.caption, suggestions: open });
      for (const s of rev.suggestions) if (ai.why[s.id]) s.themeWhy = ai.why[s.id];
      r.d.summary = ai.summary;
      rev.aiWritten = true;
    } catch (e) {
      console.error('[openai]', e.message);
    }
  }
  r.d.review = rev;
  r.d.reviewedAt = Date.now();
  save();
  const out = publicDesign(r.d);
  io.to(room(r.d.id)).emit('review', { design: out, summary: r.d.summary, by: req.user.name });
  res.json({ design: out, summary: r.d.summary });
});

// Accept / Edit / Dismiss / Undo / add a reason
app.post('/api/designs/:id/decide', auth, editor, (req, res) => {
  const r = designOr404(req, res);
  if (!r || !r.d.review) return r && res.status(400).json({ error: 'No review yet.' });
  const s = r.d.review.suggestions.find((x) => x.id === req.body.sid);
  if (!s) return res.status(404).json({ error: 'Suggestion not found.' });
  const action = req.body.action;
  if (action === 'accept') { s.status = 'accepted'; s.applied = s.fix?.to ?? null; s.reason = null; }
  else if (action === 'edit') {
    const v = req.body.value;
    if (s.fix?.type === 'color' && !hex(v)) return res.status(400).json({ error: 'Pick a color.' });
    s.status = 'edited';
    s.applied = s.fix?.type === 'color' ? hex(v) : s.fix?.type === 'size' ? Math.min(96, Math.max(6, Number(v) || s.fix.to)) : str(v, 400);
    s.reason = null;
  } else if (action === 'dismiss') { s.status = 'dismissed'; s.applied = null; }
  else if (action === 'undo') { s.status = 'open'; s.applied = null; s.reason = null; }
  else if (action === 'reason') { if (s.status !== 'dismissed') return res.status(400).json({ error: 'Only dismissed tweaks take a reason.' }); s.reason = str(req.body.reason, 60); }
  else return res.status(400).json({ error: 'Unknown action.' });
  s.decidedBy = action === 'undo' ? null : req.user.name;
  s.fresh = false; s.stayed = false;
  db.events.push({ at: Date.now(), user: req.user.key, designId: r.d.id, sid: s.id, kind: s.kind, action, reason: s.reason || null });
  if (db.events.length > 5000) db.events.splice(0, db.events.length - 5000);
  save();
  const out = publicDesign(r.d);
  io.to(room(r.d.id)).emit('decision', { design: out, sid: s.id, action, by: req.user.name });
  res.json({ design: out });
});

// Dashboard feed: recent reviews and recent team notes
app.get('/api/recent', auth, (req, res) => {
  const visible = new Set(db.projects.filter((p) => canSee(req.user, p)).map((p) => p.id));
  const designs = db.designs.filter((d) => visible.has(d.projectId)).sort((a, b) => (b.reviewedAt || b.createdAt) - (a.reviewedAt || a.createdAt)).slice(0, 6);
  const reviews = designs.map((d) => {
    const p = db.projects.find((x) => x.id === d.projectId);
    const sug = d.review?.suggestions || [];
    return {
      id: d.id, name: d.name, version: d.version, project: p.name, kind: p.kind,
      open: sug.filter((s) => s.status === 'open').length,
      decided: sug.filter((s) => s.status !== 'open').length,
      notes: db.comments.filter((c) => c.designId === d.id).length,
      at: d.reviewedAt || d.createdAt,
      reviewers: [...new Set(presence.get(d.id)?.values() || [])],
    };
  });
  const ids = new Set(db.designs.filter((d) => visible.has(d.projectId)).map((d) => d.id));
  const notes = db.comments.filter((c) => ids.has(c.designId)).slice(-4).reverse().map((c) => ({
    ...c, design: db.designs.find((d) => d.id === c.designId)?.name,
  }));
  const live = [...presence.entries()].filter(([did]) => ids.has(did)).flatMap(([did, m]) => [...new Set(m.values())].map((name) => ({ name, design: db.designs.find((d) => d.id === did)?.name, designId: did })));
  res.json({ reviews, notes, live });
});

// ---------- admin ----------
app.get('/api/admin/stats', auth, admin, (req, res) => {
  const all = db.designs.flatMap((d) => d.review?.suggestions || []);
  const count = (list, st) => list.filter((s) => s.status === st).length;
  const kinds = { accessibility: 'Contrast & size', brand: 'Brand rule', theme: 'Theme fit' };
  const byKind = Object.entries(kinds).map(([k, label]) => {
    const l = all.filter((s) => s.kind === k);
    return { kind: k, label, accepted: count(l, 'accepted'), edited: count(l, 'edited'), dismissed: count(l, 'dismissed') };
  });
  const reasons = {};
  for (const s of all) if (s.status === 'dismissed' && s.reason) reasons[s.reason] = (reasons[s.reason] || 0) + 1;
  res.json({
    totals: { accepted: count(all, 'accepted'), edited: count(all, 'edited'), dismissed: count(all, 'dismissed'), open: count(all, 'open') },
    byKind,
    reasons: Object.entries(reasons).map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    dismissedWithReason: all.filter((s) => s.status === 'dismissed' && s.reason).length,
    designs: db.designs.length,
  });
});

app.get('/api/admin/users', auth, admin, (req, res) => {
  res.json(Object.values(db.users).map((u) => ({
    ...u, projects: db.projects.filter((p) => p.createdBy === u.key).length, online: onlineNames().has(u.name),
  })).sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0)));
});
app.patch('/api/admin/users/:key', auth, admin, (req, res) => {
  const u = db.users[req.params.key];
  if (!u) return res.status(404).json({ error: 'No such user.' });
  if (u.key === req.user.key) return res.status(400).json({ error: "You can't change your own account here." });
  if (['admin', 'designer', 'viewer'].includes(req.body.role)) u.role = req.body.role;
  if (typeof req.body.blocked === 'boolean') u.blocked = req.body.blocked;
  save();
  res.json(u);
});

app.put('/api/admin/settings', auth, admin, (req, res) => {
  const b = req.body || {};
  for (const k of ['vision', 'openai', 'voice']) if (typeof b[k] === 'boolean') db.settings[k] = b[k];
  if (b.minConfidence != null) db.settings.minConfidence = Math.min(95, Math.max(0, Math.round(Number(b.minConfidence) || 0)));
  save();
  res.json(db.settings);
});

function cleanTheme(b, base = {}) {
  const range = (v, d) => (Array.isArray(v) ? [Math.min(1, Math.max(0, +v[0] || 0)), Math.min(1, Math.max(0, +v[1] || 0))].sort((a, c) => a - c) : d);
  return {
    ...base,
    name: str(b.name ?? base.name, 30) || 'Untitled',
    description: str(b.description ?? base.description, 300),
    swatch: (Array.isArray(b.swatch) ? b.swatch.map(hex).filter(Boolean) : base.swatch || ['#1C1B19', '#FF5A1F', '#F6F0E1']).slice(0, 4),
    sat: range(b.sat, base.sat || [0, 1]),
    light: range(b.light, base.light || [0, 1]),
    space: range(b.space, base.space || [0.2, 0.6]),
    maxColors: Math.min(10, Math.max(1, Math.round(+(b.maxColors ?? base.maxColors) || 4))),
    texture: Math.min(1, Math.max(0, +(b.texture ?? base.texture) || 0)),
  };
}
app.post('/api/admin/themes', auth, admin, (req, res) => {
  const t = cleanTheme(req.body || {});
  t.id = t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) + '-' + id(3);
  db.themes.push(t);
  save();
  res.json(t);
});
app.put('/api/admin/themes/:id', auth, admin, (req, res) => {
  const i = db.themes.findIndex((t) => t.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'No such theme.' });
  db.themes[i] = cleanTheme(req.body || {}, db.themes[i]);
  save();
  res.json(db.themes[i]);
});
app.delete('/api/admin/themes/:id', auth, admin, (req, res) => {
  if (db.themes.length <= 1) return res.status(400).json({ error: 'Keep at least one theme.' });
  db.themes = db.themes.filter((t) => t.id !== req.params.id);
  save();
  res.json({ ok: true });
});

// ---------- front end ----------
const DIST = path.join(__dirname, '..', 'dist');
app.use(express.static(DIST, { index: false }));
app.get(/^\/(?!api\/|socket\.io\/).*/, (req, res) => {
  const index = path.join(DIST, 'index.html');
  if (fs.existsSync(index)) res.sendFile(index);
  else res.status(503).send('Front end not built yet. Run: npm run build');
});

// ---------- real-time team review ----------
const presence = new Map(); // designId -> Map(socketId -> name)
const online = new Map();   // socketId -> name
const onlineNames = () => new Set(online.values());
const emitPresence = (did) => io.to(room(did)).emit('presence', [...new Set(presence.get(did)?.values() || [])]);

io.on('connection', (socket) => {
  const sess = socket.request.session;
  const u = sess?.userKey && db.users[sess.userKey];
  if (!u || u.blocked) return socket.disconnect(true);
  online.set(socket.id, u.name);
  let current = null;

  const leave = () => {
    if (!current) return;
    socket.leave(room(current));
    presence.get(current)?.delete(socket.id);
    emitPresence(current);
    current = null;
  };

  socket.on('join', (designId) => {
    const d = db.designs.find((x) => x.id === designId);
    const p = d && db.projects.find((x) => x.id === d.projectId);
    if (!d || !p || !canSee(u, p)) return;
    leave();
    current = designId;
    socket.join(room(designId));
    if (!presence.has(designId)) presence.set(designId, new Map());
    presence.get(designId).set(socket.id, u.name);
    emitPresence(designId);
  });
  socket.on('leave', leave);

  socket.on('comment:add', (c) => {
    if (!current || !c) return;
    const text = str(c.text, 200);
    if (!text) return;
    const note = { id: id(), designId: current, x: Math.min(1, Math.max(0, +c.x || 0)), y: Math.min(1, Math.max(0, +c.y || 0)), text, author: u.name, createdAt: Date.now() };
    db.comments.push(note);
    save();
    io.to(room(current)).emit('comment:add', note);
  });
  socket.on('comment:delete', (cid) => {
    const c = db.comments.find((x) => x.id === cid);
    if (!c || c.designId !== current || (c.author !== u.name && u.role !== 'admin')) return;
    db.comments = db.comments.filter((x) => x.id !== cid);
    save();
    io.to(room(current)).emit('comment:delete', cid);
  });

  socket.on('disconnect', () => { leave(); online.delete(socket.id); });
});

server.listen(PORT, () => console.log(`cook.it running on http://localhost:${PORT}`));
