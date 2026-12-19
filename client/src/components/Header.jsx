import { useState, useRef, useEffect } from 'react';
import { Link } from '../router.jsx';
import { useApp } from '../App.jsx';
import { initials, avatarColor } from '../api.js';

export default function Header({ loggedIn }) {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  if (!loggedIn) {
    return (
      <header className="top">
        <span className="logo"><img src="/cookit-logo.svg" alt="cook.it" /></span>
        <span style={{ fontSize: '.85rem', color: 'var(--muted)' }}>New here? Ask your team or class for the password.</span>
      </header>
    );
  }
  const u = app.user;
  return (
    <header className="top">
      <div className="left">
        <Link to="/" className="logo" aria-label="cook.it home"><img src="/cookit-logo.svg" alt="cook.it" /></Link>
        <nav aria-label="Main">
          <Link to="/" data-nav="1">Projects</Link>
          <Link to="/reviews" data-nav="1">Reviews</Link>
          <Link to="/themes" data-nav="1">Themes</Link>
          {u.role === 'admin' && <Link to="/admin" data-nav="1">Admin</Link>}
        </nav>
      </div>
      <div className="right" ref={ref} style={{ position: 'relative' }}>
        {u.role !== 'viewer' && <Link to="/upload" className="btn orange">Drop a design</Link>}
        <button className="avatar" style={{ background: avatarColor(u.name) }} aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${u.name}`} onClick={() => setOpen((o) => !o)}>
          {initials(u.name)}
        </button>
        {open && (
          <div className="menu" role="menu">
            <div style={{ padding: '8px 12px 10px' }}><b>{u.name}</b><div className="meta" style={{ marginTop: 2 }}>{u.role}</div></div>
            <button role="menuitemcheckbox" aria-checked={app.hc} onClick={() => app.setHc(!app.hc)}>
              {app.hc ? '✓ ' : ''}High contrast + large text
            </button>
            <button role="menuitem" onClick={app.logout}>Log out</button>
          </div>
        )}
      </div>
    </header>
  );
}
