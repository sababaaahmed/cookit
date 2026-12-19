// api.js - small fetch wrapper. Errors carry the server's friendly message.
export async function api(path, { method = 'GET', body, form } = {}) {
  const res = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong.');
    err.status = res.status;
    if (res.status === 401 && path !== '/login' && path !== '/me') window.dispatchEvent(new Event('cookit:logout'));
    throw err;
  }
  return data;
}

export function timeAgo(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  const d = new Date(t);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
export const initials = (name = '?') => name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const AV = ['#7E3FC6', '#D7263D', '#E89112', '#1D5FB8', '#1E7A3C', '#B5446E'];
export const avatarColor = (name = '') => AV[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AV.length];
export const KIND = {
  brand: { label: 'Brand', color: '#D7263D', dark: '#B81E33' },
  team: { label: 'Team', color: '#7E3FC6', dark: '#6A2FA8' },
  personal: { label: 'Personal', color: '#F59E1B', dark: '#E89112' },
};
