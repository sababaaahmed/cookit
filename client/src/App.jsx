// App.jsx - session, shared app state and page switching.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';
import { useRouter } from './router.jsx';
import { closeSocket } from './socket.js';
import Header from './components/Header.jsx';
import Toast from './components/Toast.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import NewProject from './pages/NewProject.jsx';
import Upload from './pages/Upload.jsx';
import Review from './pages/Review.jsx';
import Reviews from './pages/Reviews.jsx';
import Themes from './pages/Themes.jsx';
import Admin from './pages/Admin.jsx';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export default function App() {
  const { path, navigate } = useRouter();
  const [session, setSession] = useState(undefined); // undefined = loading, null = logged out
  const [themes, setThemes] = useState([]);
  const [toast, setToast] = useState(null);
  const [hc, setHc] = useState(() => localStorage.getItem('cookit-hc') === '1');

  useEffect(() => {
    document.documentElement.classList.toggle('hc', hc);
    localStorage.setItem('cookit-hc', hc ? '1' : '0');
  }, [hc]);

  const refresh = useCallback(async () => {
    try {
      const me = await api('/me');
      setSession(me);
      setThemes(await api('/themes'));
    } catch {
      setSession(null);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const out = () => { setSession(null); closeSocket(); };
    window.addEventListener('cookit:logout', out);
    return () => window.removeEventListener('cookit:logout', out);
  }, []);

  const logout = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    closeSocket();
    setSession(null);
    navigate('/login', { replace: true });
  };

  useEffect(() => {
    if (session === null && path !== '/login') navigate('/login', { replace: true });
    if (session && path === '/login') navigate('/', { replace: true });
  }, [session, path]);

  if (session === undefined) return <div className="paper" aria-busy="true" />;
  const ctx = { ...session, themes, setThemes, refresh, logout, toast: setToast, hc, setHc };

  let page;
  const m = path.match(/^\/review\/([\w-]+)/);
  if (!session || path === '/login') page = <Login onDone={refresh} />;
  else if (path === '/') page = <Dashboard />;
  else if (path === '/projects/new') page = <NewProject />;
  else if (path === '/upload') page = <Upload />;
  else if (m) page = <Review id={m[1]} key={m[1]} />;
  else if (path === '/reviews') page = <Reviews />;
  else if (path === '/themes') page = <Themes />;
  else if (path === '/admin' && session.user.role === 'admin') page = <Admin />;
  else page = <div className="wrap"><h1 className="big">Nothing cooking here.</h1><p className="lede">That page doesn't exist. <a href="/">Back to your projects</a>.</p></div>;

  return (
    <AppCtx.Provider value={ctx}>
      <a className="skip" href="#main">Skip to content</a>
      <div className="paper">
        <Header loggedIn={!!session && path !== '/login'} />
        <main id="main" tabIndex={-1}>{page}</main>
      </div>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </AppCtx.Provider>
  );
}
