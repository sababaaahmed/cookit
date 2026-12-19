import { useApp } from '../App.jsx';
import { Link } from '../router.jsx';

const pct = (v) => Math.round(v * 100) + '%';

export default function Themes() {
  const app = useApp();
  return (
    <div className="wrap">
      <div className="meta">Style themes · the rubrics the AI judges with</div>
      <h1 className="big">Themes</h1>
      <p className="lede">There is no single “good design”. Pick the style you are going for and cook.it measures your design against that rubric, plus accessibility rules that never change.
        {app.user.role === 'admin' && <> Admins can edit rubrics in <Link to="/admin">Admin</Link>.</>}</p>
      <div className="grid-2" style={{ marginTop: 24 }}>
        {app.themes.map((t) => (
          <article key={t.id} className="card">
            <div className="row"><h2>{t.name}</h2><span className="swatches">{t.swatch.map((c) => <span key={c} style={{ background: c, width: 22, height: 22 }} />)}</span></div>
            <p style={{ color: 'var(--body)', lineHeight: 1.5 }}>{t.description}</p>
            <table className="table" style={{ fontSize: '.85rem' }}>
              <tbody>
                <tr><th scope="row">Accent saturation</th><td className="mono">{pct(t.sat[0])} – {pct(t.sat[1])}</td></tr>
                <tr><th scope="row">Background lightness</th><td className="mono">{pct(t.light[0])} – {pct(t.light[1])}</td></tr>
                <tr><th scope="row">Accent colors</th><td className="mono">up to {t.maxColors}</td></tr>
                <tr><th scope="row">Empty space</th><td className="mono">{pct(t.space[0])} – {pct(t.space[1])}</td></tr>
                {t.texture > 0 && <tr><th scope="row">Texture</th><td className="mono">at least {pct(t.texture)}</td></tr>}
              </tbody>
            </table>
          </article>
        ))}
      </div>
    </div>
  );
}
