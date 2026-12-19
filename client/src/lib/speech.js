// speech.js - voice commands and read-aloud with the browser Web Speech API.
// Commands: "accept 2", "edit 3", "dismiss 1", "undo", "read 2", "read all",
// "next", "previous", "before", "after". Works in Chrome and Edge.

const WORDS = { one: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (w) => (w == null ? null : /^\d+$/.test(w) ? Number(w) : WORDS[w] ?? null);

export const voiceSupported = () => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);

export function parseCommand(text) {
  const t = text.toLowerCase().replace(/[.,!?]/g, '').trim();
  let m;
  if ((m = t.match(/\b(accept|apply|edit|change|dismiss|skip|read)\s+(?:suggestion\s+|number\s+|tweak\s+)?(\w+)/))) {
    const verb = { apply: 'accept', change: 'edit', skip: 'dismiss' }[m[1]] || m[1];
    if (verb === 'read' && m[2] === 'all') return { verb: 'readAll' };
    const n = num(m[2]);
    if (n) return { verb, n };
  }
  if (/\bundo\b/.test(t)) return { verb: 'undo' };
  if (/\bread (all|everything)\b/.test(t)) return { verb: 'readAll' };
  if (/\bnext\b/.test(t)) return { verb: 'next' };
  if (/\b(previous|back)\b/.test(t)) return { verb: 'prev' };
  if (/\bbefore\b/.test(t)) return { verb: 'before' };
  if (/\bafter\b/.test(t)) return { verb: 'after' };
  return null;
}

export function listen(onCommand, onState) {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return null;
  const rec = new R();
  rec.lang = 'en-US';
  rec.continuous = true;
  rec.interimResults = false;
  let stopped = false;
  rec.onresult = (e) => {
    const said = e.results[e.results.length - 1][0].transcript;
    onCommand(parseCommand(said), said);
  };
  rec.onend = () => { if (!stopped) { try { rec.start(); } catch { /* already running */ } } else onState(false); };
  rec.onerror = (e) => { if (e.error === 'not-allowed') { stopped = true; onState(false, 'Microphone blocked'); } };
  rec.start();
  onState(true);
  return () => { stopped = true; rec.stop(); };
}

export function speak(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
}
export const stopSpeaking = () => window.speechSynthesis?.cancel();
