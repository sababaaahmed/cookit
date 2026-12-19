import { useState } from 'react';
import { api, KIND } from '../api.js';
import { useApp } from '../App.jsx';
import { Link, useRouter } from '../router.jsx';

const STEPS = ['Basics', 'Style theme', 'Rules (optional)'];
const KIND_TEXT = {
  personal: 'Your own work, judged against a style theme.',
  brand: 'Work for a company, checked against its brand rules.',
  team: 'Review together, live, with pinned notes.',
};

export default function NewProject() {
  const app = useApp();
  const { navigate } = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('personal');
  const [invite, setInvite] = useState('');
  const [themeId, setThemeId] = useState(app.themes[0]?.id);
  const [colors, setColors] = useState(['#D7263D']);
  const [minTextPx, setMinTextPx] = useState('');
  const [notes, setNotes] = useState('');
  const [level, setLevel] = useState('AA');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const next = () => {
    if (step === 0 && !name.trim()) { setError('Give the project a name first.'); return; }
    setError(''); setStep((s) => s + 1);
  };
  const create = async () => {
    if (!name.trim()) { setStep(0); setError('Give the project a name first.'); return; }
    setBusy(true);
    try {
      const p = await api('/projects', {
        method: 'POST',
        body: {
          name, kind, themeId,
          invite: kind === 'team' ? invite.split(',').map((s) => s.trim()).filter(Boolean) : [],
          brand: kind === 'brand' || colors.length > 1 || minTextPx ? { colors: kind === 'brand' ? colors : [], minTextPx, notes } : {},
          a11y: { level },
        },
      });
      navigate(`/upload?project=${p.id}`);
    } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <div className="wrap" style={{ maxWidth: 820 }}>
      <div className="meta">New project · about 30 seconds</div>
      <h1 className="big">Set up a project</h1>

      <ol style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, listStyle: 'none', padding: 0, margin: '28px 0 0' }} aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button onClick={() => (i < step || name.trim()) && setStep(i)} aria-current={i === step ? 'step' : undefined}
              style={{ width: '100%', textAlign: 'left', border: '1.5px solid var(--ink)', borderBottom: 'none', borderRadius: '8px 8px 0 0', padding: '8px 10px', background: i === step ? 'var(--ink)' : '#fff', color: i === step ? '#fff' : 'var(--ink)', cursor: 'pointer' }}>
              <span className="mono" style={{ fontSize: '.65rem', fontWeight: 700 }}>0{i + 1}{i < step ? ' ✓' : ''}</span><br /><b style={{ fontSize: '.85rem' }}>{s}</b>
            </button>
          </li>
        ))}
      </ol>

      <section className="card" style={{ borderRadius: '0 0 16px 16px' }} aria-live="polite">
        {step === 0 && (
          <>
            <label className="field">Project name
              <input className="input" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Tidewater Café" />
            </label>
            <fieldset style={{ border: 'none', padding: 0, margin: '20px 0 0' }}>
              <legend style={{ fontSize: '.875rem', fontWeight: 600 }}>What kind of project?</legend>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 8 }}>
                {Object.entries(KIND).map(([k, v]) => (
                  <label key={k} style={{ border: '1.5px solid var(--ink)', borderRadius: 12, padding: 14, cursor: 'pointer', boxShadow: kind === k ? '4px 4px 0 var(--ink)' : 'none', background: kind === k ? '#FFFDF7' : '#fff' }}>
                    <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
                    <b style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="dot" style={{ background: v.color }} />{v.label}{kind === k && <span className="sr-only"> (selected)</span>}</b>
                    <span style={{ display: 'block', fontSize: '.85rem', color: 'var(--muted)', marginTop: 4 }}>{KIND_TEXT[k]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {kind === 'team' && (
              <label className="field" style={{ marginTop: 16 }}>Invite teammates (first names, comma separated)
                <input className="input" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="Mina, Jae" />
              </label>
            )}
          </>
        )}

        {step === 1 && (
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontSize: '.875rem', fontWeight: 600 }}>Which style should the AI judge against? You can switch later.</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 10 }}>
              {app.themes.map((t) => (
                <label key={t.id} style={{ border: '1.5px solid var(--ink)', borderRadius: 12, padding: 14, cursor: 'pointer', boxShadow: themeId === t.id ? '4px 4px 0 var(--ink)' : 'none', background: themeId === t.id ? '#FFFDF7' : '#fff' }}>
                  <input type="radio" name="theme" checked={themeId === t.id} onChange={() => setThemeId(t.id)} className="sr-only" />
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <b>{t.name}{themeId === t.id && <span className="sr-only"> (selected)</span>}</b>
                    <span className="swatches">{t.swatch.map((c) => <span key={c} style={{ background: c }} />)}</span>
                  </span>
                  <span style={{ display: 'block', fontSize: '.85rem', color: 'var(--muted)', marginTop: 6 }}>{t.description}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {step === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <details open={kind === 'brand'} className="card" style={{ padding: 16 }}>
              <summary style={{ fontWeight: 700, cursor: 'pointer' }}>Brand rules {kind !== 'brand' && <span style={{ fontWeight: 400, color: 'var(--muted)' }}>(for Brand projects)</span>}</summary>
              <div style={{ marginTop: 12 }}>
                <span style={{ fontSize: '.875rem', fontWeight: 600 }}>Brand colors</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 6, alignItems: 'center' }}>
                  {colors.map((c, i) => (
                    <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: '1.5px solid var(--ink)', borderRadius: 10, padding: '4px 8px', background: '#fff' }}>
                      <input type="color" value={c} aria-label={`Brand color ${i + 1}`} onChange={(e) => setColors(colors.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)))} style={{ width: 32, height: 32, border: 'none', padding: 0, background: 'none' }} />
                      <span className="mono" style={{ fontSize: '.8rem' }}>{c}</span>
                      <button type="button" className="btn ghost sm" aria-label={`Remove ${c}`} onClick={() => setColors(colors.filter((_, j) => j !== i))}>×</button>
                    </span>
                  ))}
                  {colors.length < 6 && <button type="button" className="btn outline sm" onClick={() => setColors([...colors, '#1D5FB8'])}>+ Add color</button>}
                </div>
                <label className="field" style={{ marginTop: 14, maxWidth: 260 }}>Smallest allowed text (px)
                  <input className="input" type="number" min="8" max="40" value={minTextPx} onChange={(e) => setMinTextPx(e.target.value)} placeholder="12" />
                </label>
                <label className="field" style={{ marginTop: 14 }}>Other rules for your team (shown on the review)
                  <textarea className="input" maxLength={400} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Logo always top-left. Date is the hero." />
                </label>
              </div>
            </details>
            <details className="card" style={{ padding: 16 }} open>
              <summary style={{ fontWeight: 700, cursor: 'pointer' }}>Accessibility target</summary>
              <div role="radiogroup" aria-label="WCAG level" style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
                {[['AA', '4.5 : 1 for normal text. The usual legal standard.'], ['AAA', '7 : 1 for normal text. Stricter, best for long reading.']].map(([l, d]) => (
                  <label key={l} style={{ flex: '1 1 220px', border: '1.5px solid var(--ink)', borderRadius: 12, padding: 12, cursor: 'pointer', boxShadow: level === l ? '3px 3px 0 var(--ink)' : 'none' }}>
                    <input type="radio" name="level" checked={level === l} onChange={() => setLevel(l)} /> <b>WCAG {l}</b>
                    <span style={{ display: 'block', fontSize: '.85rem', color: 'var(--muted)', marginTop: 4 }}>{d}</span>
                  </label>
                ))}
              </div>
            </details>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
        {step === 0 ? <Link to="/" className="btn outline">Cancel</Link> : <button className="btn outline" onClick={() => setStep(step - 1)}>Back</button>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {step === 1 && <button className="btn ghost" onClick={create} disabled={busy}>Skip, start reviewing</button>}
          {step < 2 ? <button className="btn" onClick={next}>Next: {STEPS[step + 1].toLowerCase()}</button>
            : <button className="btn orange" onClick={create} disabled={busy}>{busy ? 'Creating…' : 'Create and drop a design'}</button>}
        </div>
      </div>
    </div>
  );
}
