import { useEffect, useState } from 'react';
import { api, timeAgo } from '../api.js';
import { useApp } from '../App.jsx';

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
const COLORS = { accepted: '#1C1B19', edited: '#1D5FB8', dismissed: '#E5DCC6' };

export default function Admin() {
  const app = useApp();
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState(app.settings);
  const [editing, setEditing] = useState(null); // theme being edited

  const load = () => {
    api('/admin/stats').then(setStats);
    api('/admin/users').then(setUsers);
  };
  useEffect(load, []);

  const saveSettings = async () => {
    const s = await api('/admin/settings', { method: 'PUT', body: settings });
    setSettings(s);
    await app.refresh();
    app.toast({ text: 'Settings saved.' });
  };
  const setUser = async (u, body) => {
    try { await api(`/admin/users/${encodeURIComponent(u.key)}`, { method: 'PATCH', body }); load(); }
    catch (e) { app.toast({ text: e.message }); }
  };
  const saveTheme = async (t) => {
    try {
      if (t.id) await api(`/admin/themes/${t.id}`, { method: 'PUT', body: t });
      else await api('/admin/themes', { method: 'POST', body: t });
      app.setThemes(await api('/themes'));
      setEditing(null);
      app.toast({ text: `Theme “${t.name}” saved.` });
    } catch (e) { app.toast({ text: e.message }); }
  };
  const delTheme = async (t) => {
    if (!confirm(`Delete the ${t.name} theme?`)) return;
    try { await api(`/admin/themes/${t.id}`, { method: 'DELETE' }); app.setThemes(await api('/themes')); setEditing(null); }
    catch (e) { app.toast({ text: e.message }); }
  };

  const T = stats?.totals;
  const decided = T ? T.accepted + T.edited + T.dismissed : 0;
  const maxReason = Math.max(1, ...(stats?.reasons || []).map((r) => r.n));

  return (
    <div className="wrap">
      <div className="meta">Admin · all time</div>
      <h1 className="big">Who's really cooking</h1>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20, marginTop: 28 }}>
        {[['accepted', 'Accepted as-is'], ['edited', 'Edited first'], ['dismissed', 'Dismissed']].map(([k, l]) => (
          <div key={k} className="card" style={{ padding: '20px 24px' }}>
            <div className="meta" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="dot" style={{ background: COLORS[k], border: '1px solid var(--ink)' }} />{l}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 6 }}>
              <span className="kpi" style={{ color: k === 'edited' ? 'var(--link-dark)' : 'var(--ink)' }}>{pct(T?.[k] || 0, decided)}%</span>
              <span style={{ color: 'var(--muted)' }}>{T?.[k] ?? 0} tweak{(T?.[k] ?? 0) === 1 ? '' : 's'}</span>
            </div>
          </div>
        ))}
      </div>
      {T && <p className="meta" style={{ marginTop: 10, fontWeight: 400 }}>{decided} decision{decided === 1 ? '' : 's'} on {stats.designs} design{stats.designs === 1 ? '' : 's'} · {T.open} still open</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, marginTop: 20 }}>
        <div style={{ flex: '999 1 600px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 28 }}>
          <section className="card" aria-labelledby="kind-h">
            <h2 id="kind-h">By kind of tweak</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '130px minmax(0,1fr) 130px', gap: 16, alignItems: 'center', marginTop: 20 }}>
              <span /><span /><span className="meta" style={{ textAlign: 'right' }}>acc / edit / dism</span>
              {stats?.byKind.map((k) => {
                const t = k.accepted + k.edited + k.dismissed;
                return [
                  <span key={k.kind + 'l'}>{k.label}</span>,
                  <div key={k.kind + 'b'} className="bar3" role="img" aria-label={`${k.label}: ${k.accepted} accepted, ${k.edited} edited, ${k.dismissed} dismissed`}>
                    {['accepted', 'edited', 'dismissed'].map((s) => <div key={s} style={{ width: pct(k[s], t) + '%', background: COLORS[s] }} />)}
                  </div>,
                  <span key={k.kind + 'n'} className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{k.accepted} · {k.edited} · {k.dismissed}</span>,
                ];
              })}
            </div>
            {stats && (() => {
              const worst = stats.byKind.map((k) => ({ ...k, r: k.dismissed / Math.max(1, k.accepted + k.edited + k.dismissed) })).sort((a, b) => b.r - a.r)[0];
              return worst && worst.dismissed > 0 ? <p className="hand" style={{ fontSize: '1.4rem', margin: '16px 0 0' }}>{worst.label} tweaks get dismissed the most ({Math.round(worst.r * 100)}%). Worth tuning.</p> : null;
            })()}
          </section>

          <section className="card" aria-labelledby="why-h">
            <h2 id="why-h">Why people dismissed</h2>
            <p style={{ margin: '4px 0 0', fontSize: '.85rem', color: 'var(--muted)' }}>From the optional “Tell us why?” in the review toast · {T?.dismissed ?? 0} dismissal{T?.dismissed === 1 ? '' : 's'}, {stats?.dismissedWithReason ?? 0} with a reason</p>
            {stats?.reasons.length ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 200px) minmax(0,1fr) 40px', gap: '12px 16px', alignItems: 'center', marginTop: 16 }}>
                {stats.reasons.map((r) => [
                  <span key={r.reason + 'l'}>{r.reason}</span>,
                  <div key={r.reason + 'b'} style={{ height: 14, background: '#F1EADB', borderRadius: 99 }}><div style={{ width: (r.n / maxReason) * 100 + '%', height: '100%', background: 'var(--ink)', borderRadius: 99 }} /></div>,
                  <span key={r.reason + 'n'} className="mono" style={{ fontWeight: 700, textAlign: 'right' }}>{r.n}</span>,
                ])}
              </div>
            ) : <p style={{ color: 'var(--muted)' }}>No reasons yet.</p>}
          </section>

          <section className="card" aria-labelledby="people-h">
            <h2 id="people-h">People</h2>
            <p style={{ fontSize: '.85rem', color: 'var(--muted)', margin: '4px 0 0' }}>Accounts appear the first time someone logs in with the shared password. Viewers can look and comment, not change.</p>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ marginTop: 12 }}>
                <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Projects</th><th scope="col">Last active</th><th scope="col">Access</th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.key}>
                      <th scope="row" style={{ fontWeight: 600 }}>{u.name}{u.online && <span className="chip" style={{ marginLeft: 8, background: '#DCEFE2' }}>online</span>}</th>
                      <td>
                        {u.key === app.user.key ? <span className="chip" style={{ background: 'var(--ink)', color: '#fff' }}>admin (you)</span> : (
                          <select className="input" style={{ marginTop: 0, minHeight: 36, width: 'auto' }} value={u.role} aria-label={`Role for ${u.name}`} onChange={(e) => setUser(u, { role: e.target.value })}>
                            <option value="designer">Designer</option><option value="viewer">Viewer</option><option value="admin">Admin</option>
                          </select>
                        )}
                      </td>
                      <td>{u.projects}</td>
                      <td>{u.lastActive ? timeAgo(u.lastActive) : '–'}</td>
                      <td>{u.key !== app.user.key && <button className="btn sm outline" onClick={() => setUser(u, { blocked: !u.blocked })}>{u.blocked ? 'Turn on' : 'Turn off'}</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 28 }}>
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }} aria-labelledby="ai-h">
            <h2 id="ai-h">AI settings</h2>
            <label className="row">
              <span>Azure AI Vision (text + caption)<br /><span className="meta" style={{ fontWeight: 400 }}>{app.ai.vision ? 'keys found' : 'add keys to .env to turn on'}</span></span>
              <input type="checkbox" className="switch" checked={settings.vision && app.ai.vision} disabled={!app.ai.vision} onChange={(e) => setSettings({ ...settings, vision: e.target.checked })} />
            </label>
            <label className="row">
              <span>Azure OpenAI written tweaks<br /><span className="meta" style={{ fontWeight: 400 }}>{app.ai.openai ? 'keys found' : 'add keys to .env to turn on'}</span></span>
              <input type="checkbox" className="switch" checked={settings.openai && app.ai.openai} disabled={!app.ai.openai} onChange={(e) => setSettings({ ...settings, openai: e.target.checked })} />
            </label>
            <label className="row"><span>Voice commands</span>
              <input type="checkbox" className="switch" checked={settings.voice} onChange={(e) => setSettings({ ...settings, voice: e.target.checked })} />
            </label>
            <label style={{ display: 'block' }}>Hide tweaks below <b>{settings.minConfidence}% sure</b>
              <input type="range" min="0" max="95" step="5" value={settings.minConfidence} onChange={(e) => setSettings({ ...settings, minConfidence: Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: 10, accentColor: 'var(--ink)' }} />
            </label>
            <button className="btn" onClick={saveSettings}>Save settings</button>
          </section>

          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-labelledby="th-h">
            <div className="row"><h2 id="th-h">Themes</h2><button className="btn ghost sm" onClick={() => setEditing({ name: '', description: '', swatch: ['#1C1B19', '#FF5A1F', '#F6F0E1'], sat: [0.2, 0.7], light: [0.1, 0.95], space: [0.2, 0.6], maxColors: 4, texture: 0 })}>+ New theme</button></div>
            {app.themes.map((t) => (
              <div key={t.id} className="row" style={{ border: '1.5px solid var(--ink)', borderRadius: 12, padding: '6px 6px 6px 14px' }}>
                <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span className="swatches">{t.swatch.map((c) => <span key={c} style={{ background: c }} />)}</span>{t.name}</span>
                <button className="btn ghost sm" onClick={() => setEditing({ ...t })}>Edit rubric</button>
              </div>
            ))}
          </section>
        </aside>
      </div>

      {editing && <ThemeEditor t={editing} set={setEditing} onSave={saveTheme} onDelete={delTheme} />}
    </div>
  );
}

function Range({ label, v, set }) {
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
      <legend style={{ fontWeight: 600, fontSize: '.875rem' }}>{label}: <span className="mono">{Math.round(v[0] * 100)}% – {Math.round(v[1] * 100)}%</span></legend>
      <div style={{ display: 'flex', gap: 12 }}>
        <input type="range" min="0" max="100" value={Math.round(v[0] * 100)} aria-label={`${label} minimum`} onChange={(e) => set([Math.min(+e.target.value / 100, v[1]), v[1]])} style={{ flex: 1, accentColor: 'var(--ink)' }} />
        <input type="range" min="0" max="100" value={Math.round(v[1] * 100)} aria-label={`${label} maximum`} onChange={(e) => set([v[0], Math.max(+e.target.value / 100, v[0])])} style={{ flex: 1, accentColor: 'var(--ink)' }} />
      </div>
    </fieldset>
  );
}

function ThemeEditor({ t, set, onSave, onDelete }) {
  const up = (k) => (v) => set({ ...t, [k]: v });
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="te-h" style={{ position: 'fixed', inset: 0, background: 'rgba(28,27,25,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 40 }} onKeyDown={(e) => e.key === 'Escape' && set(null)}>
      <div className="card" style={{ width: 'min(560px, 100%)', maxHeight: '92vh', overflow: 'auto', boxShadow: '8px 10px 0 var(--ink)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2 id="te-h">{t.id ? `Edit ${t.name}` : 'New theme'}</h2>
        <label className="field">Name<input className="input" autoFocus value={t.name} maxLength={30} onChange={(e) => up('name')(e.target.value)} /></label>
        <label className="field">Description (the AI reads this)<textarea className="input" value={t.description} maxLength={300} onChange={(e) => up('description')(e.target.value)} /></label>
        <div><span style={{ fontWeight: 600, fontSize: '.875rem' }}>Swatch</span>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            {t.swatch.map((c, i) => <input key={i} type="color" value={c.toLowerCase()} aria-label={`Swatch color ${i + 1}`} onChange={(e) => up('swatch')(t.swatch.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)))} style={{ width: 44, height: 36, border: '1.5px solid var(--ink)', borderRadius: 8 }} />)}
          </div>
        </div>
        <Range label="Accent saturation" v={t.sat} set={up('sat')} />
        <Range label="Background lightness" v={t.light} set={up('light')} />
        <Range label="Empty space" v={t.space} set={up('space')} />
        <label className="field">Max accent colors: <span className="mono">{t.maxColors}</span>
          <input type="range" min="1" max="10" value={t.maxColors} onChange={(e) => up('maxColors')(+e.target.value)} style={{ width: '100%', accentColor: 'var(--ink)' }} />
        </label>
        <label className="field">Minimum texture (0 = don't check): <span className="mono">{Math.round(t.texture * 100)}%</span>
          <input type="range" min="0" max="40" value={Math.round(t.texture * 100)} onChange={(e) => up('texture')(+e.target.value / 100)} style={{ width: '100%', accentColor: 'var(--ink)' }} />
        </label>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          {t.id ? <button className="btn ghost" onClick={() => onDelete(t)}>Delete theme</button> : <span />}
          <span style={{ display: 'flex', gap: 10 }}>
            <button className="btn outline" onClick={() => set(null)}>Cancel</button>
            <button className="btn" onClick={() => onSave(t)} disabled={!t.name.trim()}>Save rubric</button>
          </span>
        </div>
      </div>
    </div>
  );
}
