import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../App.jsx';
import { Link, useQuery } from '../router.jsx';
import { cook } from '../lib/pipeline.js';
import Icon from '../components/Icon.jsx';

const STEPS = [
  { key: 'upload', label: 'Preheating the pixels…' },
  { key: 'vision', label: 'Asking the text what it says…' },
  { key: 'measure', label: 'Measuring contrast with a very tiny ruler…' },
  { key: 'review', label: 'Seasoning with your theme…' },
  { key: 'done', label: "Not touching anything. You're the chef." },
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default function Upload() {
  const app = useApp();
  const q = useQuery();
  const [projects, setProjects] = useState(null);
  const [projectId, setProjectId] = useState(q.get('project') || '');
  const [themeId, setThemeId] = useState('');
  const [over, setOver] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | cooking | done
  const [step, setStep] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const shown = useRef(0);

  useEffect(() => {
    api('/projects').then((ps) => {
      setProjects(ps);
      const p = ps.find((x) => x.id === projectId) || ps[0];
      if (p) { setProjectId(p.id); setThemeId(p.themeId); }
    });
  }, []);
  const project = projects?.find((p) => p.id === projectId);

  // advance the joke list, but never faster than ~0.9 s per step (it's a bit)
  const chain = useRef(Promise.resolve());
  const goTo = (key) => {
    const i = STEPS.findIndex((s) => s.key === key);
    chain.current = chain.current.then(async () => {
      while (shown.current < i) { await wait(900); shown.current = Math.min(STEPS.length - 1, shown.current + 1); setStep(shown.current); }
    });
    return chain.current;
  };

  const start = async (file) => {
    setError('');
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { setError('Use a PNG, JPG, WEBP or GIF. For a PDF, take a screenshot first.'); return; }
    if (file.size > 20 * 1024 * 1024) { setError('That file is over 20 MB.'); return; }
    let pid = projectId;
    try {
      if (!pid) {
        const p = await api('/projects', { method: 'POST', body: { name: 'My designs', kind: 'personal', themeId: themeId || app.themes[0]?.id } });
        pid = p.id;
      }
      shown.current = 0; chain.current = Promise.resolve(); setStep(0); setPhase('cooking');
      const form = new FormData();
      form.append('file', file);
      form.append('themeId', themeId);
      const d = await api(`/projects/${pid}/designs`, { method: 'POST', form });
      const stepper = (k) => goTo(k);
      const out = await cook(d.id, themeId, stepper);
      await goTo('done');
      await wait(700);
      setResult(out.design);
      setPhase('done');
    } catch (e) {
      setError(e.message || 'Something burned. Try again?');
      setPhase('idle');
    }
  };
  const demo = async () => {
    const blob = await fetch('/demo-jazz-night.png').then((r) => r.blob());
    start(new File([blob], 'Jazz Night poster.png', { type: 'image/png' }));
  };

  const open = result?.review?.suggestions.filter((s) => s.status === 'open').length ?? 0;

  return (
    <div className="wrap" style={{ display: 'flex', flexWrap: 'wrap', gap: 40, alignItems: 'center', overflow: 'hidden' }}>
      <div style={{ flex: '1 1 380px', minWidth: 0 }}>
        <div className="meta">Step 1 of 1 · no recipe needed</div>
        <h1 style={{ font: '900 clamp(3rem, 6vw, 5.25rem)/0.92 Inter', letterSpacing: '-.05em', margin: '12px 0 0' }}>
          drop it in.<br />
          <span style={{ background: 'var(--orange)', padding: '0 10px', border: '1.5px solid var(--ink)', display: 'inline-block', transform: 'rotate(-1.5deg)', marginTop: 8 }}>let it cook.</span>
        </h1>
        <p className="lede" style={{ marginTop: 22 }}>Poster, screen, screenshot, flyer. We read it, check it against your theme and brand kit, then hand you tweaks. You decide what stays.</p>
        {projects && projects.length > 0 && (
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 8 }}>
            <label className="field">Project
              <select className="input" value={projectId} onChange={(e) => { setProjectId(e.target.value); setThemeId(projects.find((p) => p.id === e.target.value)?.themeId); }} disabled={phase !== 'idle'}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="field">Theme
              <select className="input" value={themeId} onChange={(e) => setThemeId(e.target.value)} disabled={phase !== 'idle'}>
                {app.themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          </div>
        )}
        {projects && projects.length === 0 && <p style={{ fontSize: '.9rem' }}>No project yet, so this goes into “My designs”. Or <Link to="/projects/new">set one up first</Link>.</p>}
        <p className="meta" style={{ marginTop: 16 }}>PNG · JPG · WEBP · GIF · up to 20 MB</p>
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      <div className="pan-scene" style={{ flex: '1 1 540px', minWidth: 0, position: 'relative', height: 700, maxWidth: 620 }}>
        {phase === 'idle' && (
          <>
            <img src="/pan.png" alt="" aria-hidden="true" style={{ position: 'absolute', left: 20, top: 0, width: 480, transform: over ? 'rotate(-4deg) scale(1.03)' : 'none', transformOrigin: '45% 55%', transition: 'transform .2s', filter: 'drop-shadow(8px 10px 0 rgba(28,27,25,.18))', pointerEvents: 'none' }} />
            <label className="pan-drop" style={{ left: 110, top: 195, width: 300, height: 300, padding: 24 }}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); start(e.dataTransfer.files[0]); }}>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={(e) => start(e.target.files[0])} />
              <Icon name="upload" size={54} style={{ color: '#FFB38A' }} />
              <span style={{ font: '800 1.75rem Inter', letterSpacing: '-.02em' }}>{over ? 'yes, right there' : 'drop your design'}</span>
              <span style={{ fontSize: '1.05rem', fontWeight: 600 }}>or click to choose a file</span>
            </label>
            <div className="sticker" style={{ left: 0, top: 40, background: 'var(--yellow)', transform: 'rotate(-6deg)' }}>no gatekeeping</div>
            <div className="sticker" style={{ left: 400, top: 250, background: 'var(--hl)', transform: 'rotate(5deg)' }}>AI suggests, you decide</div>
            <div className="hand" style={{ position: 'absolute', left: 470, top: 420, fontSize: '1.75rem', lineHeight: 1, color: 'var(--link)', transform: 'rotate(-8deg)', width: 130 }}>screenshots welcome too</div>
            <div className="sticker" style={{ left: 0, top: 636, background: '#fff', transform: 'rotate(3deg)' }}>contrast · brand kit · theme fit</div>
            <button className="btn outline" style={{ position: 'absolute', left: 300, top: 630 }} onClick={demo}>No file? Try the Jazz Night poster</button>
          </>
        )}

        {phase === 'cooking' && (
          <div role="status" aria-live="polite" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, paddingTop: 10 }}>
            <div className="wob" style={{ position: 'relative', width: 300, height: 345 }} aria-hidden="true">
              {[95, 130, 165].map((l, i) => (
                <svg key={l} className={'steam' + (i ? ' d' + (i + 1) : '')} width="30" height="60" viewBox="0 0 30 60" style={{ position: 'absolute', left: l, top: -6 }}>
                  <path d="M15 58c-10-10 10-18 0-28s10-18 0-28" fill="none" stroke="#57524A" strokeWidth="3" strokeLinecap="round" />
                </svg>
              ))}
              <img src="/pan.png" alt="" style={{ position: 'absolute', left: 30, top: 30, width: 250 }} />
            </div>
            <div style={{ font: '800 2rem Inter', letterSpacing: '-.02em', textAlign: 'center', maxWidth: 520 }}>{STEPS[Math.min(step, STEPS.length - 1)].label}</div>
            <div style={{ width: '100%', maxWidth: 460, height: 14, background: '#fff', border: '1.5px solid var(--ink)', borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${((step + 1) / STEPS.length) * 100}%`, background: 'var(--orange)', transition: 'width .6s ease' }} />
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, fontSize: '.95rem', width: '100%', maxWidth: 460 }}>
              {STEPS.map((s, i) => (
                <li key={s.key} style={{ display: 'flex', gap: 10, color: i <= step ? 'var(--ink)' : 'var(--muted)' }}>
                  <span className="mono" style={{ width: 22, fontWeight: 700 }}>{i < step ? '✓' : i === step ? '→' : '·'}</span>{s.label}
                </li>
              ))}
            </ul>
          </div>
        )}

        {phase === 'done' && result && (
          <div className="card" style={{ position: 'absolute', left: 20, right: 20, top: 120, padding: 32, boxShadow: '8px 10px 0 var(--ink)', textAlign: 'center' }}>
            <div className="meta">{result.projectName} · {result.name} · v{result.version}</div>
            <div style={{ font: '900 4.5rem/1 Inter', letterSpacing: '-.05em', marginTop: 8 }}>served.</div>
            <p className="lede" style={{ margin: '12px auto' }}>
              {open ? <>{open} tweak{open > 1 ? 's' : ''} waiting for you. Theme fit <b>{result.review.fit}</b>/100.</> : <>No tweaks needed. Theme fit <b>{result.review.fit}</b>/100.</>}
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 16 }}>
              <Link to={`/review/${result.id}`} className="btn">See the tweaks →</Link>
              <button className="btn outline" onClick={() => { setPhase('idle'); setResult(null); }}>Drop another</button>
            </div>
            <p className="hand" style={{ fontSize: '1.6rem', color: 'var(--link)', margin: '18px 0 0' }}>he cooked. (that's you, btw)</p>
          </div>
        )}
      </div>
    </div>
  );
}
