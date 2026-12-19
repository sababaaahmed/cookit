// store.js - tiny JSON-file database.
// Everything lives in data/db.json. Writes are batched and done atomically
// (write a temp file, then rename) so a crash never leaves half a file.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DEFAULT_THEMES } = require('./themes');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const EMPTY = () => ({
  users: {},        // key: lowercase name -> { name, role, createdAt, lastActive, blocked }
  projects: [],     // { id, name, kind, themeId, brand, a11y, members, createdBy, createdAt }
  designs: [],      // { id, projectId, name, file, mime, version, createdBy, createdAt, vision, review }
  comments: [],     // { id, designId, x, y, text, author, createdAt }
  events: [],       // decision log for the admin dashboard
  themes: DEFAULT_THEMES.map((t) => ({ ...t })),
  settings: { vision: true, openai: true, voice: true, minConfidence: 60 },
});

let db;
try {
  db = { ...EMPTY(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) };
} catch {
  db = EMPTY();
}

let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 150);
}
function flush() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
}
process.on('SIGINT', () => { flush(); process.exit(0); });
process.on('SIGTERM', () => { flush(); process.exit(0); });

const id = (n = 8) => crypto.randomBytes(n).toString('base64url');

module.exports = { db, save, flush, id, UPLOAD_DIR };
