import { useEffect, useState } from 'react';
import { api, timeAgo, initials, avatarColor, KIND } from '../api.js';
import { Link } from '../router.jsx';
import { useApp } from '../App.jsx';
import { socket } from '../socket.js';

export function Folder({ p }) {
  const k = KIND[p.kind];
  return (
    <Link to={`/reviews?project=${p.id}`} className="folder" aria-label={`${p.name}, ${k.label} project, ${p.designCount} designs`}>
      <span className="tab" style={{ background: k.color }} />
      <div className="body" style={{ background: k.color }}>
        <span className="sheet" style={{ left: 16, width: '42%', transform: 'rotate(-3deg)' }} />
        {p.designCount > 1 && <span className="sheet" style={{ left: '38%', width: '46%', transform: 'rotate(2deg)' }} />}
        <div className="meta" style={{ color: k.color === '#F59E1B' ? 'var(--ink)' : '#fff' }}>{k.label} · {p.designCount} design{p.designCount === 1 ? '' : 's'}</div>
        <div className="name" style={{ color: k.color === '#F59E1B' ? 'var(--ink)' : '#fff' }}>{p.name}</div>
        <div style={{ fontSize: '.8rem', color: k.color === '#F59E1B' ? 'var(--ink)' : '#fff' }}>
          {p.reviewing ? `${p.reviewing} reviewing now · ` : ''}{p.kind === 'brand' && p.brand?.colors?.length ? 'Brand kit · ' : ''}{p.theme}
        </div>
      </div>
    </Link>
  );
}

export default function Dashboard() {
  const app = useApp();
  const [projects, setProjects] = useState(null);
  const [recent, setRecent] = useState({ reviews: [], notes: [], live: [] });
  const load = () => {
    api('/projects').then(setProjects).catch(() => setProjects([]));
    api('/recent').then(setRecent).catch(() => {});
  };
  useEffect(() => {
    load();
    socket();
    const t = setInterval(() => api('/recent').then(setRecent).catch(() => {}), 15000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="wrap" style={{ display: 'flex', flexWrap: 'wrap', gap: 28 }}>
      <div style={{ flex: '999 1 640px', minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div className="meta">Hey {app.user.name} · what are we cooking?</div>
            <h1 className="big">Your projects</h1>
          </div>
          {app.user.role !== 'viewer' && <Link to="/projects/new" className="btn">+ New project</Link>}
        </div>

        {projects === null ? <p className="meta" style={{ marginTop: 24 }}>Loading…</p> : projects.length === 0 ? (
          <div className="card empty" style={{ marginTop: 24 }}>
            <p className="hand" style={{ fontSize: '2rem', margin: 0 }}>empty kitchen.</p>
            <p className="lede" style={{ margin: '8px auto 16px' }}>Make a project for a brand, a team or just yourself, then drop your first design in.</p>
            <Link to="/projects/new" className="btn orange">Start a project</Link>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 20, marginTop: 24 }}>
            {projects.map((p) => <Folder key={p.id} p={p} />)}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 40 }}>
          <h2>Recent reviews</h2>
          <Link to="/reviews">See all</Link>
        </div>
        {recent.reviews.length === 0 ? <p style={{ color: 'var(--muted)' }}>Nothing reviewed yet.</p> : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 20, marginTop: 14 }}>
            {recent.reviews.slice(0, 6).map((r) => (
              <Link key={r.id} to={`/review/${r.id}`} className="card" style={{ padding: 16, textDecoration: 'none', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 130 }}>
                <span className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span className="dot" style={{ background: KIND[r.kind].color }} />{KIND[r.kind].label} · {r.project}</span>
                <b style={{ fontSize: '1rem' }}>{r.name} · v{r.version}</b>
                {r.open ? <span className="hand hl" style={{ fontSize: '1.15rem', width: 'fit-content', color: 'var(--link-dark)' }}>{r.open} tweak{r.open > 1 ? 's' : ''} waiting</span>
                  : r.decided ? <span className="chip" style={{ width: 'fit-content', background: '#DCEFE2', borderColor: '#14532D', color: '#14532D' }}>✓ All caught up</span>
                  : <span className="hand" style={{ fontSize: '1.15rem', color: 'var(--muted)' }}>not cooked yet</span>}
                <span className="meta" style={{ marginTop: 'auto' }}>{timeAgo(r.at)}{r.reviewers.length ? ' · ' + r.reviewers.map(initials).join(', ') + ' reviewing' : r.decided ? ` · ${r.decided} calls` : ''}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <aside style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <section className="card" style={{ padding: 18 }} aria-labelledby="live-h">
          <div className="meta" id="live-h">Live now</div>
          {recent.live.length === 0 ? <p style={{ fontSize: '.9rem', color: 'var(--muted)', margin: '10px 0 0' }}>Nobody is reviewing right now.</p> :
            recent.live.map((l, i) => (
              <Link key={i} to={`/review/${l.designId}`} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, color: 'var(--ink)', textDecoration: 'none', fontSize: '.9rem' }}>
                <span className="avatar" style={{ width: 28, height: 28, fontSize: '.7rem', background: avatarColor(l.name) }}>{initials(l.name)}</span>{l.name} · {l.design}
              </Link>
            ))}
        </section>
        <section className="card" style={{ padding: 18 }} aria-labelledby="notes-h">
          <div className="meta" id="notes-h">Recent notes</div>
          {recent.notes.length === 0 ? <p style={{ fontSize: '.9rem', color: 'var(--muted)', margin: '10px 0 0' }}>Team notes pinned on designs show up here.</p> :
            recent.notes.map((n) => (
              <Link key={n.id} to={`/review/${n.designId}`} style={{ display: 'block', marginTop: 12, textDecoration: 'none', color: 'var(--ink)' }}>
                <span className="hand" style={{ fontSize: '1.3rem' }}>“{n.text}”</span>
                <div className="meta">{initials(n.author)} · {n.design}</div>
              </Link>
            ))}
        </section>
        {app.user.role !== 'viewer' && (
          <Link to="/upload" className="card" style={{ background: 'var(--yellow)', padding: 18, boxShadow: '4px 5px 0 var(--ink)', textDecoration: 'none', color: 'var(--ink)' }}>
            <b style={{ fontSize: '1.2rem', letterSpacing: '-.02em' }}>got a new one?</b>
            <div style={{ fontSize: '.85rem' }}>Drop it in and let it cook →</div>
          </Link>
        )}
      </aside>
    </div>
  );
}
