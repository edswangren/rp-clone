// Hash routes: #/ (today), #/d/<meso>/<week>/<day>, #/mesos, #/new/<sourceMeso?>, #/settings, #/library.
import { useEffect, useState } from 'preact/hooks';

/** The current route: { name, args } ('#/d/m1/2/3' -> { name: 'd', args: ['m1', '2', '3'] }). */
export function parseRoute(hash = location.hash) {
  const p = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { name: p[0] || 'today', args: p.slice(1) };
}

/** Link targets. Build every href with these, so routes live in one place. */
export const href = {
  today: () => '#/',
  day: (mesoId, week, day) => '#/d/' + encodeURIComponent(mesoId) + '/' + week + '/' + day,
  mesos: () => '#/mesos',
  newMeso: (sourceId) => '#/new/' + (sourceId ? encodeURIComponent(sourceId) : ''),
  settings: () => '#/settings',
  library: () => '#/library',
};

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function back(fallback) {
  if (history.length > 1) history.back(); else go(fallback);
}

/** Re-render on navigation; returns the current route. */
export function useRoute() {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    const on = () => setRoute(parseRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
