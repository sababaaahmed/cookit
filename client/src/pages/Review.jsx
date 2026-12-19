// Review.jsx - the review workspace: canvas (65%) + suggestion sidebar (35%).
// Every suggestion waits for the designer: Accept fix, Edit, or Dismiss.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, initials, avatarColor, timeAgo } from '../api.js';
import { useApp } from '../App.jsx';
import { Link } from '../router.jsx';
import { socket } from '../socket.js';
import { loadImage } from '../lib/analyze.js';
import { renderAfter, activeFixes } from '../lib/recolor.js';
import { contrast, hsl, hslToHex } from '../lib/color.js';
import { cook } from '../lib/pipeline.js';
import { listen, speak, stopSpeaking, voiceSupported } from '../lib/speech.js';
import Icon from '../components/Icon.jsx';

const REASONS = ["Doesn't fit my vision", 'Client asked for this', 'The AI is wrong here', "I'll fix it later"];
const CB = [['', 'Normal vision'], ['protanopia', 'Protanopia (red-blind)'], ['deuteranopia', 'Deuteranopia (green-blind)'], ['tritanopia', 'Tritanopia (blue-blind)'], ['achromatopsia', 'No color']];

export default function Review({ id }) {
  const app = useApp();
  const canEdit = app.user.role !== 'viewer';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [img, setImg] = useState(null);
  const [sel, setSel] = useState(null);
  const [tab, setTab] = useState('open');
  const [editing, setEditing] = useState(null); // { sid, value }
  const [view, setView] = useState('after');
  const [collapsing, setCollapsing] = useState(null);
  const [fading, setFading] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pending, setPending] = useState(null); // theme id waiting for confirmation
  const [busy, setBusy] = useState('');
  const [people, setPeople] = useState([]);
  const [voice, setVoice] = useState(false);
  const [heard, setHeard] = useState('');
  const [cb, setCb] = useState('');
  const [cbOpen, setCbOpen] = useState(false);
  const [noteMode, setNoteMode] = useState(false);
  const [draftNote, setDraftNote] = useState(null); // { x, y, text }
  const canvasRef = useRef(null);
  const stopVoice = useRef(null);

  const design = data?.design;
  const rev = design?.review;
  const sugs = rev?.suggestions || [];
  const theme = app.themes.find((t) => t.id === (rev?.themeId || data?.themeId)) || app.themes[0];
  const open = sugs.filter((s) => s.status === 'open').sort((a, b) => a.n - b.n);
  const dismissed = sugs.filter((s) => s.status === 'dismissed');
  const calls = sugs.filter((s) => s.status === 'accepted' || s.status === 'edited');
  const cur = sugs.find((s) => s.id === sel);

  // ---------- load + live updates ----------
  const load = useCallback(async () => {
    try {
      const d = await api(`/designs/${id}`);
      setData(d);
      const o = d.design.review?.suggestions.filter((s) => s.status === 'open').sort((a, b) => a.n - b.n);
      setSel((s) => s || o?.[0]?.id || null);
      setImg(await loadImage(`/api/designs/${id}/image`));
    } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const s = socket();
    const join = () => s.emit('join', id);
    join();
    s.on('connect', join);
    const onDesign = ({ design: d, summary, by, action }) => {
      setData((x) => x && { ...x, design: d, ...(summary !== undefined ? { summary } : {}) });
      if (by && by !== app.user.name && action) app.toast({ text: `${by} ${action === 'undo' ? 'undid' : action === 'dismiss' ? 'dismissed' : action + 'ed'} a tweak` });
    };
    s.on('review', onDesign);
    s.on('decision', onDesign);
    s.on('presence', setPeople);
    s.on('comment:add', (c) => setData((x) => x && !x.comments.some((y) => y.id === c.id) ? { ...x, comments: [...x.comments, c] } : x));
    s.on('comment:delete', (cid) => setData((x) => x && { ...x, comments: x.comments.filter((c) => c.id !== cid) }));
    return () => {
      s.emit('leave');
      ['connect', 'review', 'decision', 'presence', 'comment:add', 'comment:delete'].forEach((e) => s.off(e));
    };
  }, [id]);

  // ---------- draw before/after ----------
  const editSug = editing && sugs.find((x) => x.id === editing.sid);
  const draft = editSug?.fix?.type === 'color' && /^#[0-9A-F]{6}$/i.test(editing.value) ? { sid: editing.sid, value: editing.value } : null;
  const fixes = useMemo(() => activeFixes(sugs, draft), [sugs, draft?.value, draft?.sid]);
  useEffect(() => {
    if (!img || !canvasRef.current) return;
    const src = view === 'before' ? renderAfter(img, []) : renderAfter(img, fixes);
    const c = canvasRef.current;
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
  }, [img, fixes, view]);

  // ---------- decisions ----------
  const decide = async (s, action, extra = {}) => {
    try {
      const out = await api(`/designs/${id}/decide`, { method: 'POST', body: { sid: s.id, action, ...extra } });
      setData((x) => ({ ...x, design: out.design }));
      return out.design;
    } catch (e) { app.toast({ text: e.message }); return null; }
  };
  const nextOpen = (after) => {
    const rest = open.filter((x) => x.id !== after.id);
    return rest.find((x) => x.n > after.n) || rest[0] || null;
  };
  const accept = async (s) => {
    setEditing(null);
    if (await decide(s, 'accept')) { setSel(nextOpen(s)?.id || null); app.toast({ text: `Tweak ${s.n} accepted.`, actions: [{ label: 'Undo', run: () => decide(s, 'undo').then(() => setSel(s.id)) }] }); }
  };
  const startEdit = (s) => {
    setSel(s.id);
    setView('after');
    const v = s.fix?.type === 'color' ? (s.applied || s.fix.to) : s.fix?.type === 'size' ? (s.applied || s.fix.to) : (s.applied || s.fixText || '');
    setEditing({ sid: s.id, value: v });
  };
  const applyEdit = async (s) => {
    if (await decide(s, 'edit', { value: editing.value })) {
      setEditing(null); setSel(nextOpen(s)?.id || null);
      app.toast({ text: 'Your edit is in.', actions: [{ label: 'Undo', run: () => decide(s, 'undo').then(() => setSel(s.id)) }] });
    }
  };
  const dismiss = (s) => {
    setEditing(null);
    setCollapsing(s.id);
    setTimeout(async () => {
      const d = await decide(s, 'dismiss');
      setCollapsing(null);
      if (!d) return;
      setSel(nextOpen(s)?.id || null);
      const ask = () => app.toast({
        text: 'Why? (goes to the admin dashboard, anonymously)', reasons: REASONS,
        onReason: async (r) => { await decide(s, 'reason', { reason: r }); app.toast({ text: 'Thanks. That helps tune the themes.' }); },
      });
      app.toast({ text: 'Suggestion dismissed', actions: [{ label: 'Undo', run: () => decide(s, 'undo').then(() => setSel(s.id)) }, { label: 'Tell us why?', run: ask, keep: true }] });
    }, 360);
  };
  const undo = async (s) => { await decide(s, 'undo'); setSel(s.id); setTab('open'); };

  // ---------- theme switch ----------
  const switchTheme = async () => {
    const tid = pending;
    setPending(null);
    setFading(true);
    setBusy('Re-reading against the new theme…');
    await new Promise((r) => setTimeout(r, 380));
    try {
      const out = await api(`/designs/${id}/review`, { method: 'POST', body: { themeId: tid } });
      setData((x) => ({ ...x, design: out.design, summary: out.summary }));
      const first = out.design.review.suggestions.filter((s) => s.status === 'open').sort((a, b) => a.n - b.n)[0];
      setSel(first?.id || null);
      app.toast({ text: `Now judging against ${app.themes.find((t) => t.id === tid)?.name}. Your calls stayed.` });
    } catch (e) { app.toast({ text: e.message }); }
    setFading(false); setBusy('');
  };
  const recook = async () => {
    setBusy('Cooking…');
    try { await cook(id, data.themeId); await load(); } catch (e) { app.toast({ text: e.message }); }
    setBusy('');
  };

  // ---------- read aloud + voice ----------
  const readCard = (s) => s && speak(`Tweak ${s.n}. ${s.title}. ${s.ruleWhy} ${s.themeWhy} Suggested fix: ${s.fixText}`);
  const readAll = () => speak(open.length ? `${open.length} tweaks waiting. ` + open.map((s) => `${s.n}: ${s.title}.`).join(' ') : 'All caught up. Every change here was your call.');
  const byN = (n) => sugs.find((s) => s.n === n);
  const handlers = useRef({});
  handlers.current = { accept, startEdit, dismiss, readCard, readAll, undo, setView, setSel, open, cur, byN, calls, dismissed };
  const toggleVoice = () => {
    if (voice) { stopVoice.current?.(); stopVoice.current = null; setVoice(false); return; }
    stopVoice.current = listen((cmd, said) => {
      setHeard(said);
      const h = handlers.current;
      if (!cmd) return;
      const s = cmd.n ? h.byN(cmd.n) : h.cur;
      if (cmd.verb === 'accept' && s?.status === 'open') h.accept(s);
      else if (cmd.verb === 'edit' && s) h.startEdit(s);
      else if (cmd.verb === 'dismiss' && s?.status === 'open') h.dismiss(s);
      else if (cmd.verb === 'read') h.readCard(s);
      else if (cmd.verb === 'readAll') h.readAll();
      else if (cmd.verb === 'undo') { const last = [...h.calls, ...h.dismissed].sort((a, b) => b.n - a.n)[0]; if (last) h.undo(last); }
      else if (cmd.verb === 'next' || cmd.verb === 'prev') {
        const i = h.open.findIndex((x) => x.id === h.cur?.id);
        const j = cmd.verb === 'next' ? i + 1 : i - 1;
        if (h.open[(j + h.open.length) % h.open.length]) h.setSel(h.open[(j + h.open.length) % h.open.length].id);
      } else if (cmd.verb === 'before' || cmd.verb === 'after') h.setView(cmd.verb);
    }, (on, msg) => { setVoice(on); if (msg) app.toast({ text: msg }); });
  };
  useEffect(() => () => { stopVoice.current?.(); stopSpeaking(); }, []);

  // keyboard: J/K move, A accept, E edit, D dismiss, B before/after, R read
  useEffect(() => {
    const on = (e) => {
      if (e.target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const h = handlers.current;
      const i = h.open.findIndex((x) => x.id === h.cur?.id);
      const k = e.key.toLowerCase();
      if (k === 'j' || k === 'k') { const n = h.open[(i + (k === 'j' ? 1 : -1) + h.open.length) % h.open.length]; if (n) h.setSel(n.id); }
      else if (!canEdit) return;
      else if (k === 'a' && h.cur?.status === 'open') h.accept(h.cur);
      else if (k === 'e' && h.cur) h.startEdit(h.cur);
      else if (k === 'd' && h.cur?.status === 'open') h.dismiss(h.cur);
      else if (k === 'b') h.setView((v) => (v === 'after' ? 'before' : 'after'));
      else if (k === 'r') h.readCard(h.cur);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [canEdit]);

  // ---------- notes ----------
  const stageClick = (e) => {
    if (!noteMode) return;
    const r = e.currentTarget.getBoundingClientRect();
    setDraftNote({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, text: '' });
  };
  const saveNote = () => {
    if (draftNote?.text.trim()) socket().emit('comment:add', draftNote);
    setDraftNote(null); setNoteMode(false);
  };

  const download = () => {
    const c = renderAfter(img, activeFixes(sugs, null), 4000);
    c.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `${design.name} v${design.version} (cooked).png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  };

  if (error) return <div className="wrap"><h1 className="big">Couldn't open this design.</h1><p className="lede">{error} <Link to="/">Back to projects</Link></p></div>;
  if (!data) return <div className="wrap"><p className="meta">Loading the kitchen…</p></div>;

  const fit = rev?.fit ?? null;
  const pinFor = (s) => s.pin || null;
  const sizeBoxes = sugs.filter((s) => s.fix?.type === 'size' && (s.status === 'accepted' || s.status === 'edited' || editing?.sid === s.id));

  return (
    <>
      {/* ---------- slim top bar ---------- */}
      <div className="subbar">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '.9rem' }}><b>{design.projectName}</b> / {design.name} · v{design.version}</span>
          {rev && (
            <span style={{ position: 'relative' }}>
              <button className="pill" aria-haspopup="menu" aria-expanded={menu} onClick={() => canEdit && setMenu(!menu)} disabled={!canEdit}>
                THEME · {theme?.name.toUpperCase()} <Icon name="chevron" size={14} />
              </button>
              {menu && (
                <div className="theme-menu" role="menu">
                  {app.themes.map((t) => (
                    <button key={t.id} role="menuitem" aria-current={t.id === theme?.id} onClick={() => { setMenu(false); if (t.id !== theme?.id) setPending(t.id); }}>
                      <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="swatches">{t.swatch.map((c) => <span key={c} style={{ background: c }} />)}</span>{t.name}</span>
                      <span className="mono" style={{ fontSize: '.75rem', color: 'var(--muted)' }}>fit {design.fits?.[t.id] ?? '–'}</span>
                    </button>
                  ))}
                </div>
              )}
            </span>
          )}
          {rev && <span className="chip" title={design.visionUsed ? 'Text found by Azure AI Vision' : 'Azure AI Vision is not set up, so text areas were estimated in the browser'}>{design.visionUsed ? 'READ BY AZURE AI VISION' : 'TEXT ESTIMATED'}</span>}
          {fit != null && (
            <span className="pill" style={{ cursor: 'default' }} title="How well the design matches the theme's rubric. Accepted theme tweaks raise it.">
              Theme fit <span className="fitbar"><span style={{ width: fit + '%' }} /></span> {fit}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {app.settings.voice && (
            <button className="icon-btn" aria-pressed={voice} onClick={toggleVoice} disabled={!voiceSupported()} title={voiceSupported() ? 'Voice commands: “accept 2”, “dismiss 1”, “read 3”, “undo”' : 'Voice needs Chrome or Edge'} aria-label="Voice commands">
              <Icon name="mic" />
            </button>
          )}
          <button className="icon-btn" onClick={() => (cur ? readCard(cur) : readAll())} aria-label="Read the selected tweak aloud" title="Read aloud (R)"><Icon name="speaker" /></button>
          <button className="icon-btn" aria-pressed={app.hc} onClick={() => app.setHc(!app.hc)} aria-label="High contrast and large text" title="High contrast + large text"><Icon name="contrast" /></button>
          <span style={{ position: 'relative' }}>
            <button className="icon-btn" aria-pressed={!!cb} aria-haspopup="menu" aria-expanded={cbOpen} onClick={() => setCbOpen(!cbOpen)} aria-label="Color-blindness preview" title="Color-blindness preview"><Icon name="eye" /></button>
            {cbOpen && (
              <div className="theme-menu" role="menu" style={{ left: 'auto', right: 0 }}>
                {CB.map(([v, l]) => <button key={v} role="menuitemradio" aria-checked={cb === v} aria-current={cb === v} onClick={() => { setCb(v); setCbOpen(false); }}>{l}</button>)}
              </div>
            )}
          </span>
          <button className="icon-btn" onClick={download} disabled={!img} aria-label="Download the cooked version" title="Download the cooked version (PNG)"><Icon name="download" /></button>
          <span style={{ display: 'flex', marginLeft: 6 }} aria-label={`Here now: ${people.join(', ')}`}>
            {people.map((p) => <span key={p} className="avatar sm" title={p} style={{ background: avatarColor(p) }}>{initials(p)}</span>)}
          </span>
        </div>
      </div>
      {voice && <div className="meta" role="status" style={{ padding: '6px 40px', background: '#fff', borderBottom: '1px solid var(--line)' }}>listening · try “accept 2”, “edit 1”, “dismiss 3”, “read all”, “undo” {heard && <>· heard: “{heard}”</>}</div>}

      <div className="workspace">
        {/* ---------- canvas ---------- */}
        <section className="canvas-box" aria-label="Design canvas">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="meta">{noteMode ? 'click where the note goes' : 'canvas · click a pin'}</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button className={'btn sm ' + (noteMode ? '' : 'outline')} onClick={() => { setNoteMode(!noteMode); setDraftNote(null); }} aria-pressed={noteMode}><Icon name="note" size={16} /> {noteMode ? 'Cancel note' : 'Add note'}</button>
              <div className="seg" role="group" aria-label="Compare">
                <button aria-pressed={view === 'before'} onClick={() => setView('before')}>BEFORE</button>
                <button aria-pressed={view === 'after'} onClick={() => setView('after')}>AFTER</button>
              </div>
            </div>
          </div>
          {data.summary && <p className="hand" style={{ fontSize: '1.3rem', margin: '10px 4px 0', color: 'var(--link-dark)' }}>{data.summary}</p>}
          <div className="stage" onClick={stageClick} style={{ cursor: noteMode ? 'crosshair' : 'default', filter: cb ? `url(#cb-${cb})` : 'none' }}>
            <canvas ref={canvasRef} role="img" aria-label={`${design.name}${design.caption ? ': ' + design.caption : ''}, ${view === 'before' ? 'original' : 'with your accepted changes'}`} />
            {view === 'after' && sizeBoxes.map((s) => (
              <div key={s.id} className="size-box" style={{ left: s.fix.box[0] * 100 + '%', top: s.fix.box[1] * 100 + '%', width: s.fix.box[2] * 100 + '%', height: s.fix.box[3] * 100 + '%' }}>
                <span>→ {editing?.sid === s.id ? editing.value : s.applied} px</span>
              </div>
            ))}
            {open.filter(pinFor).map((s) => (
              <button key={s.id} className="pinbtn" style={{ left: s.pin.x * 100 + '%', top: s.pin.y * 100 + '%' }} aria-pressed={sel === s.id}
                aria-label={`Tweak ${s.n}: ${s.title}`} onClick={(e) => { e.stopPropagation(); setSel(s.id); setTab('open'); }}>{s.n}</button>
            ))}
            {cur?.pin && cur.status === 'open' && cur.note && (
              <div className="margin-note" aria-hidden="true" style={{ left: `${Math.min(cur.pin.x, 0.6) * 100}%`, ...(cur.pin.y > 0.8 ? { bottom: `calc(${(1 - cur.pin.y) * 100}% + 20px)` } : { top: `calc(${cur.pin.y * 100}% + 20px)` }) }}>
                <span className="meta" style={{ fontSize: '.6rem' }}>pin {cur.n} · ai</span>
                <div className="hand">{cur.note}</div>
              </div>
            )}
            {data.comments.map((c) => (
              <div key={c.id} className="comment-pin" style={{ left: c.x * 100 + '%', top: c.y * 100 + '%' }}>
                <small>{c.author.toUpperCase()}</small>{c.text}
                {(c.author === app.user.name || app.user.role === 'admin') && <button aria-label={`Delete note: ${c.text}`} onClick={(e) => { e.stopPropagation(); socket().emit('comment:delete', c.id); }}>×</button>}
              </div>
            ))}
            {draftNote && (
              <form className="comment-pin" style={{ left: draftNote.x * 100 + '%', top: draftNote.y * 100 + '%', padding: 6 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); saveNote(); }}>
                <input autoFocus aria-label="Note text" maxLength={200} value={draftNote.text} onChange={(e) => setDraftNote({ ...draftNote, text: e.target.value })}
                  onKeyDown={(e) => e.key === 'Escape' && setDraftNote(null)} placeholder="your note…" style={{ font: '600 1.1rem var(--hand)', border: 'none', background: 'transparent', outline: 'none', width: 170 }} />
              </form>
            )}
          </div>
          {!rev && (
            <div className="empty">
              <p className="lede" style={{ margin: '0 auto 12px' }}>This design hasn't been cooked yet.</p>
              {canEdit && <button className="btn orange" onClick={recook} disabled={!!busy}>{busy || 'Cook it'}</button>}
            </div>
          )}
          <p className="meta" style={{ marginTop: 12, fontWeight: 400 }}>keys: J/K move · A accept · E edit · D dismiss · B before/after · R read aloud</p>
        </section>

        {/* ---------- sidebar ---------- */}
        <section aria-label="Suggested tweaks" style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {pending && (
            <div className="banner" role="alertdialog" aria-label="Switch theme">
              <span style={{ fontWeight: 600 }}>Re-evaluate against {app.themes.find((t) => t.id === pending)?.name}? Your accepted changes will stay.</span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn sm" onClick={switchTheme}>Re-evaluate</button>
                <button className="btn sm outline" onClick={() => setPending(null)}>Keep {theme?.name}</button>
              </span>
            </div>
          )}
          {busy && <div className="meta" role="status">{busy}</div>}

          <div className="tabs" role="tablist">
            {[['open', `Suggested tweaks · ${open.length}`], ['dismissed', `Dismissed · ${dismissed.length}`], ['team', `Team · ${data.comments.length}`]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l.toUpperCase()}</button>
            ))}
          </div>

          <div className="tabpanel" role="tabpanel">
            {tab === 'open' && (
              <>
                {rev?.hidden > 0 && <p className="meta" style={{ margin: 0 }}>{rev.hidden} low-confidence tweak{rev.hidden > 1 ? 's' : ''} hidden by the admin's threshold</p>}
                {open.length === 0 && rev && (
                  <div className="card empty" style={{ padding: 24 }}>
                    <p className="hand" style={{ fontSize: '2rem', margin: 0 }}>All caught up.</p>
                    <p style={{ margin: '6px 0 14px' }}>Every change here was your call.</p>
                    <button className="btn outline" onClick={download}><Icon name="download" size={16} /> Download the cooked version</button>
                  </div>
                )}
                {open.map((s) => (
                  <Card key={s.id} s={s} theme={theme} open={sel === s.id} canEdit={canEdit}
                    className={(collapsing === s.id ? ' collapsed' : '') + (fading && s.kind === 'theme' ? ' fadeout' : '') + (s.fresh ? ' fadein' : '')}
                    onOpen={() => setSel(sel === s.id ? null : s.id)}
                    editing={editing?.sid === s.id ? editing : null} setEditing={setEditing}
                    onAccept={() => accept(s)} onEdit={() => startEdit(s)} onApply={() => applyEdit(s)} onCancel={() => setEditing(null)} onDismiss={() => dismiss(s)}
                    project={data.project}
                  />
                ))}
                {calls.length > 0 && (
                  <div style={{ marginTop: 10 }}>
                    <div className="meta">Your calls · {calls.length}</div>
                    {calls.sort((a, b) => a.n - b.n).map((s) => (
                      <div key={s.id} className="row" style={{ borderBottom: '1px solid var(--line)', fontSize: '.9rem' }}>
                        <span style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 }}>
                          <span className="num" style={{ background: 'var(--ok)' }}><Icon name="check" size={14} /></span>
                          <span style={{ minWidth: 0 }}>{s.title} <span className="meta" style={{ fontWeight: 400 }}>· {s.status === 'edited' ? 'your edit' : 'accepted'}{s.decidedBy && s.decidedBy !== app.user.name ? ' by ' + s.decidedBy : ''}</span></span>
                        </span>
                        {canEdit && <button className="btn ghost sm" onClick={() => undo(s)}>Undo</button>}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {tab === 'dismissed' && (dismissed.length === 0 ? <p style={{ color: 'var(--muted)' }}>Nothing dismissed. Dismiss anything that doesn't fit your vision.</p> :
              dismissed.map((s) => (
                <div key={s.id} className="sug" style={{ padding: '10px 14px' }}>
                  <div className="row">
                    <span><b>{s.title}</b><br /><span className="meta">{s.label}{s.reason ? ' · reason: ' + s.reason : ''}</span></span>
                    {canEdit && <button className="btn outline sm" onClick={() => undo(s)}>Bring back</button>}
                  </div>
                </div>
              )))}
            {tab === 'team' && (
              <>
                <p style={{ margin: 0, fontSize: '.9rem' }}>Here now: {people.length ? people.join(', ') : 'just you'}. Click <b>Add note</b>, then click the design to pin a note everyone sees live.</p>
                {data.comments.slice().reverse().map((c) => (
                  <div key={c.id} className="card" style={{ padding: 12 }}>
                    <span className="hand" style={{ fontSize: '1.3rem' }}>“{c.text}”</span>
                    <div className="meta">{c.author} · {timeAgo(c.createdAt)}</div>
                  </div>
                ))}
              </>
            )}
          </div>
          {data.project.brand?.notes && <p style={{ fontSize: '.85rem', color: 'var(--muted)' }}><b>Team rules:</b> {data.project.brand.notes}</p>}
        </section>
      </div>
    </>
  );
}

function Card({ s, theme, open, canEdit, className, onOpen, editing, setEditing, onAccept, onEdit, onApply, onCancel, onDismiss, project }) {
  const sure = Math.round(s.confidence * 100);
  const second = s.kind === 'brand' ? 'Brand kit' : `${theme?.name} theme`;
  return (
    <article className={'sug' + (open ? ' open' : '') + className} style={{ maxHeight: open ? 900 : 120 }} aria-labelledby={`t-${s.id}`}>
      <button className="head" onClick={onOpen} aria-expanded={open}>
        <span className="num">{s.n}</span>
        <span style={{ minWidth: 0 }}>
          <b id={`t-${s.id}`} style={{ fontSize: open ? '1.02rem' : '.92rem' }}>{s.title}</b>
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <span className={'badge ' + s.kind}>{s.label}</span>
            <span className="badge conf">{sure}% sure · {s.effort}</span>
          </span>
        </span>
      </button>
      {open && (
        <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {s.stayed && <span className="stayed">✓ Stayed the same: this is an objective check, not a style opinion.</span>}
          <p className="why"><b>WHY? · THE RULE</b>{s.ruleWhy}</p>
          <p className="why"><b>WHY? · {second.toUpperCase()}</b>{s.themeWhy}</p>
          {!editing && (
            <div className="fixbox">
              <div className="meta" style={{ fontSize: '.65rem' }}>Suggested fix</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                {s.fix?.type === 'color' && <><span className="dot" style={{ background: s.fix.from, border: '1px solid var(--ink)', width: 16, height: 16 }} />→<span className="dot" style={{ background: s.fix.to, border: '1px solid var(--ink)', width: 16, height: 16 }} /></>}
                <span>{s.fixText}</span>
              </div>
            </div>
          )}
          {editing && <EditControl s={s} theme={theme} project={project} value={editing.value} set={(v) => setEditing({ sid: s.id, value: v })} />}
          {canEdit && (editing ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" onClick={onApply}>Apply my edit</button>
              <button className="btn outline" onClick={onCancel}>Cancel</button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {s.fix?.type !== 'note' && <button className="btn" onClick={onAccept}>Accept fix</button>}
              {s.fix?.type === 'note' && <button className="btn" onClick={onAccept}>Got it, I'll do it</button>}
              <button className="btn outline" onClick={onEdit}>Edit</button>
              <button className="btn ghost" onClick={onDismiss}>Dismiss</button>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function EditControl({ s, theme, project, value, set }) {
  if (s.edit === 'color') {
    const quick = [...new Set([s.fix.to, ...(project.brand?.colors || []), ...(theme?.swatch || []), '#FFFFFF', '#1C1B19'])].slice(0, 8);
    const ratio = s.fix.bg && /^#[0-9A-F]{6}$/i.test(value) ? contrast(value, s.fix.bg) : null;
    return (
      <div className="fixbox" style={{ background: '#fff' }}>
        <div className="meta" style={{ fontSize: '.65rem' }}>Your color · previewing on the canvas</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
          <input type="color" value={/^#[0-9A-F]{6}$/i.test(value) ? value.toLowerCase() : '#000000'} onChange={(e) => set(e.target.value.toUpperCase())} aria-label="Pick a color" style={{ width: 44, height: 36, border: '1.5px solid var(--ink)', borderRadius: 8, padding: 2, background: '#fff' }} />
          <input className="input mono" style={{ width: 110, marginTop: 0, minHeight: 36 }} value={value} aria-label="Hex color" maxLength={7}
            onChange={(e) => { const v = e.target.value.toUpperCase(); if (/^#[0-9A-F]{0,6}$/.test(v)) set(v); }} />
          {ratio && <span className="chip" style={{ background: ratio >= s.fix.need ? '#DCEFE2' : '#FBE0E4' }}>{ratio.toFixed(1)} : 1 {ratio >= s.fix.need ? '✓ passes' : `✗ needs ${s.fix.need}`}</span>}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }} role="group" aria-label="Quick colors">
          {quick.map((c) => <button key={c} onClick={() => set(c)} aria-label={`Use ${c}`} title={c} style={{ width: 26, height: 26, borderRadius: 6, border: value === c ? '3px solid var(--ink)' : '1.5px solid var(--ink)', background: c, cursor: 'pointer' }} />)}
        </div>
      </div>
    );
  }
  if (s.edit === 'saturation') {
    const [h, sat, l] = hsl(value);
    return (
      <div className="fixbox" style={{ background: '#fff' }}>
        <label className="field">Saturation <span className="mono">{Math.round(sat * 100)}%</span>
          <input type="range" min="0" max="100" value={Math.round(sat * 100)} onChange={(e) => set(hslToHex(hsl(s.fix.from)[0], e.target.value / 100, hsl(s.fix.from)[2]))} style={{ width: '100%', accentColor: 'var(--ink)' }} />
        </label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="dot" style={{ background: s.fix.from, width: 18, height: 18 }} />→<span className="dot" style={{ background: value, width: 18, height: 18 }} /><span className="mono" style={{ fontSize: '.8rem' }}>{value}</span></div>
      </div>
    );
  }
  if (s.edit === 'size') {
    return (
      <div className="fixbox" style={{ background: '#fff' }}>
        <label className="field">Text size <span className="mono">{value} px</span>
          <input type="range" min="8" max="40" value={value} onChange={(e) => set(Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--ink)' }} />
        </label>
      </div>
    );
  }
  return (
    <label className="field">Your plan (saved with the review)
      <textarea className="input" value={value} maxLength={400} onChange={(e) => set(e.target.value)} />
    </label>
  );
}
