// The app root: picks the view for the current route, renders the bottom tab bar (a swipe up on it pulls
// up the stopwatch; the small pill on its top edge hints at that), and hosts the sheet and toast layers. Each route's view gets a key, so its UI-only state (calendar toggle, form drafts)
// resets on navigation.
import { useEffect, useRef } from 'preact/hooks';
import { useAppState } from '../lib/store.js';
import { startNativeTimerSync } from '../lib/stopwatch.js';
import { href, useRoute } from '../lib/router.js';
import { Icon } from '../ui/icons.jsx';
import { SheetHost, closeSheet, usePullUpSheet } from '../ui/Sheet.jsx';
import { stopwatchSheet } from './Stopwatch.jsx';
import { Toast } from '../ui/Toast.jsx';
import { Today, Day } from './Day.jsx';
import { Mesos } from './Mesos.jsx';
import { NewMeso } from './NewMeso.jsx';
import { Settings } from './Settings.jsx';
import { Library } from './Library.jsx';

const TABS = [
  { id: 'today', label: 'Workout', icon: 'workout', href: href.today() },
  { id: 'mesos', label: 'Mesocycles', icon: 'folder', href: href.mesos() },
  { id: 'settings', label: 'Settings', icon: 'gear', href: href.settings() },
];

/** Which tab a route belongs to. */
const TAB_OF = { today: 'today', d: 'today', mesos: 'mesos', plan: 'mesos', new: 'mesos', settings: 'settings', library: 'settings' };

function View({ route }) {
  const a = route.args;
  switch (route.name) {
    case 'd': return <Day mesoId={a[0]} week={+a[1]} day={+a[2]} />;
    case 'mesos': case 'plan': return <Mesos />;
    case 'new': return <NewMeso sourceId={a[0] || null} />;
    case 'settings': return <Settings />;
    case 'library': return <Library />;
    default: return <Today />;
  }
}

export function App() {
  useAppState(); // every view reads getState(); re-render the tree on each change
  const route = useRoute();
  const key = route.name + '/' + route.args.join('/');
  useEffect(startNativeTimerSync, []);
  const tabs = useRef(null);
  usePullUpSheet(tabs, stopwatchSheet); // swipe up on the tab bar: the stopwatch

  useEffect(() => {
    if (route.name === 'plan') { location.replace(href.mesos()); return; } // old link (#/plan)
    closeSheet();
    window.scrollTo(0, 0);
  }, [key]);

  const tab = TAB_OF[route.name] || 'today';
  return (
    <>
      <main id="view"><View key={key} route={route} /></main>
      <nav id="tabs" ref={tabs}>
        <span class="tabpull" aria-hidden="true" />
        {TABS.map((t) => (
          <a href={t.href} class={t.id === tab ? 'on' : undefined}><Icon name={t.icon} />{t.label}</a>
        ))}
      </nav>
      <SheetHost />
      <Toast />
    </>
  );
}
