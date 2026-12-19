import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ onDone }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('/login', { method: 'POST', body: { name, password, admin } });
      await onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="wrap" style={{ display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'center', justifyContent: 'space-between', paddingTop: 56 }}>
      <div style={{ flex: '1 1 420px', minWidth: 0 }}>
        <div className="meta">cook.it · design reviews where you stay the chef</div>
        <h1 style={{ font: '900 clamp(3rem, 7vw, 5.25rem)/0.95 Inter', letterSpacing: '-.05em', margin: '12px 0 0' }}>let him cook.</h1>
        <p className="hand" style={{ fontSize: '2.2rem', color: 'var(--link)', margin: '8px 0 0' }}>(him = you)</p>
        <p className="lede">Drop a design, get notes pinned to the exact spot, checked against your style theme or brand kit. The AI suggests. Every final call is yours.</p>
        <div aria-hidden="true" style={{ marginTop: 32, maxWidth: 380 }}>
          {[['01 · Vibrant', 'BRAND · 004'], ['02 · Pastel', 'TEAM · 003']].map(([a, b], i) => (
            <div key={a} style={{ marginLeft: i * 10, marginTop: i ? -4 : 0 }}>
              <span className="drawer-tab" style={{ marginLeft: 26 }}>{a}</span>
              <div style={{ background: '#fff', border: '1.5px solid var(--ink)', borderRadius: '8px 8px 0 0', height: 26, display: 'flex', justifyContent: 'flex-end', padding: '4px 12px' }}>
                <span className="mono" style={{ fontSize: '.65rem', fontWeight: 700, background: 'var(--ink)', color: '#fff', padding: '2px 8px', borderRadius: 4, height: 'fit-content' }}>{b}</span>
              </div>
            </div>
          ))}
          <div style={{ background: '#fff', border: '1.5px solid var(--ink)', padding: '16px 18px' }}>
            <span className="hand" style={{ fontSize: '1.4rem', color: 'var(--link)' }}>“move the logo top-left”</span>
          </div>
          <div style={{ background: '#EDE3CC', border: '1.5px solid var(--ink)', borderTop: 'none', height: 64, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="btn orange sm" style={{ pointerEvents: 'none' }}>cook.it</span>
          </div>
        </div>
      </div>

      <form onSubmit={submit} className="card" style={{ flex: '0 1 400px', boxShadow: '6px 7px 0 var(--ink)', padding: 28 }} aria-labelledby="login-h">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2 id="login-h" style={{ fontSize: '1.5rem' }}>Log in</h2>
          <span className="meta">card 001</span>
        </div>
        <p style={{ fontSize: '.9rem', color: 'var(--muted)', margin: '8px 0 18px' }}>Use the password your team or class shared with you.</p>
        <label className="field">First name
          <input className="input" autoComplete="given-name" required maxLength={24} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field" style={{ marginTop: 14 }}>Password
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, fontSize: '.9rem', minHeight: 32 }}>
          <input type="checkbox" className="switch" checked={admin} onChange={(e) => setAdmin(e.target.checked)} /> Sign in as admin
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" style={{ width: '100%', marginTop: 16 }} disabled={busy}>{busy ? 'Heating up…' : 'Start cooking'}</button>
        <p style={{ fontSize: '.8rem', color: 'var(--muted)', marginTop: 16 }}>Voice commands, read-aloud and a high-contrast mode are built in.</p>
      </form>
    </div>
  );
}
