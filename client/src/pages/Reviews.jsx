import { useEffect, useState } from 'react';
import { api, timeAgo, KIND } from '../api.js';
import { Link, useQuery, useRouter } from '../router.jsx';
import { useApp } from '../App.jsx';
import Icon from '../components/Icon.jsx';

// All designs, grouped by project. ?project=<id> shows one project.
export default function Reviews() {
  const app = useApp();
  const q = useQuery();
  const { navigate } = useRouter();
  const only = q.get('project');
  const [projects, setProjects] = useState(null);

  const load = async () => {
    const ps = await api('/projects');
    const full = await Promise.all(ps.filter((p) => !only || p.id === only).map((p) => api(`/projects/${p.id}`)));
    setProjects(full);
  };
  useEffect(() => { load().catch(() => setProjects([])); }, [only]);

  const delDesign = async (d) => {
    if (!confirm(`Delete “${d.name} v${d.version}”? This can't be undone.`)) return;
    await api(`/designs/${d.id}`, { method: 'DELETE' }).catch((e) => app.toast({ text: e.message }));
    load();
  };
  const delProject = async (p) => {
    if (!confirm(`Delete the project “${p.name}” and all its designs? This can't be undone.`)) return;
    await api(`/projects/${p.id}`, { method: 'DELETE' }).catch((e) => app.toast({ text: e.message }));
    navigate('/');
  };

  return (
    <div className="wrap">
      <div className="meta">{only ? 'Project' : 'Everything on the stove'}</div>
      <h1 className="big">{only && projects?.[0] ? projects[0].name : 'Reviews'}</h1>
      {only && <p><Link to="/reviews">← All reviews</Link></p>}
      {projects === null && <p className="meta">Loading…</p>}
      {projects?.length === 0 && <p className="lede">No projects yet. <Link to="/projects/new">Start one</Link>.</p>}
      {projects?.map((p) => (
        <section key={p.id} style={{ marginTop: 28 }} aria-labelledby={`p-${p.id}`}>
          <div className="row" style={{ borderBottom: '1.5px solid var(--ink)', paddingBottom: 6 }}>
            <h2 id={`p-${p.id}`} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="dot" style={{ background: KIND[p.kind].color }} />{p.name} <span className="meta">{KIND[p.kind].label}</span></h2>
            <span style={{ display: 'flex', gap: 8 }}>
              {app.user.role !== 'viewer' && <Link className="btn sm orange" to={`/upload?project=${p.id}`}>Drop a design</Link>}
              {only && (app.user.role === 'admin' || p.createdBy === app.user.key) && <button className="btn sm ghost" onClick={() => delProject(p)}>Delete project</button>}
            </span>
          </div>
          {p.designs.length === 0 ? <p style={{ color: 'var(--muted)' }}>No designs in this project yet.</p> : (
            <table className="table" style={{ marginTop: 6 }}>
              <thead><tr><th scope="col">Design</th><th scope="col">Theme fit</th><th scope="col">Tweaks</th><th scope="col">Uploaded</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {p.designs.map((d) => {
                  const s = d.review?.suggestions || [];
                  const open = s.filter((x) => x.status === 'open').length;
                  return (
                    <tr key={d.id}>
                      <th scope="row" style={{ fontWeight: 600 }}><Link to={`/review/${d.id}`}>{d.name} · v{d.version}</Link></th>
                      <td>{d.review ? <span className="mono">{d.review.fit}</span> : '–'}</td>
                      <td>{!d.review ? 'not cooked' : open ? <span className="hand hl" style={{ fontSize: '1.15rem' }}>{open} waiting</span> : '✓ all caught up'}</td>
                      <td>{timeAgo(d.createdAt)}</td>
                      <td style={{ textAlign: 'right' }}>{(app.user.role === 'admin' || d.createdBy === app.user.key) && <button className="icon-btn" aria-label={`Delete ${d.name} v${d.version}`} onClick={() => delDesign(d)}><Icon name="trash" /></button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      ))}
    </div>
  );
}
