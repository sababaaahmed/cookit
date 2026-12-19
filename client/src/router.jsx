// router.jsx - a tiny client-side router (history API), enough for six pages.
import { createContext, useContext, useEffect, useState } from 'react';

const RouterCtx = createContext(null);

export function Router({ children }) {
  const [loc, setLoc] = useState(() => ({ path: location.pathname, search: location.search }));
  useEffect(() => {
    const on = () => setLoc({ path: location.pathname, search: location.search });
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const navigate = (to, { replace } = {}) => {
    history[replace ? 'replaceState' : 'pushState'](null, '', to);
    setLoc({ path: location.pathname, search: location.search });
    window.scrollTo(0, 0);
  };
  return <RouterCtx.Provider value={{ ...loc, navigate }}>{children}</RouterCtx.Provider>;
}
export const useRouter = () => useContext(RouterCtx);
export const useQuery = () => new URLSearchParams(useRouter().search);

export function Link({ to, children, ...rest }) {
  const { navigate, path } = useRouter();
  return (
    <a
      href={to}
      aria-current={rest['data-nav'] && (to === '/' ? path === '/' : path.startsWith(to)) ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
