// Entry point: global styles, the app root, and two page-wide behaviours (persistent storage, field
// commits). Bundled by esbuild into one app.js (tools/build-site.js).
import { render } from 'preact';
import './styles/base.css';
import { App } from './views/App.jsx';

// Ask the browser not to evict our data (localStorage) under storage pressure.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// iOS keeps focus in an input when a button is tapped, so a set field's change (commit) would fire after
// the button's handler, or never. Blur the focused field first, in the capture phase, so its onChange
// commits before any click handler runs.
document.addEventListener('click', (e) => {
  const f = document.activeElement;
  if (f && f.classList && f.classList.contains('field') && f !== e.target) f.blur();
}, true);

render(<App />, document.getElementById('app'));

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
