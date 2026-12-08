// The sticky top bar of a page: title (uppercase; `plain` for a large mixed-case page title), optional
// subtitle, optional back button (onBack) and right-side buttons. Children go on the right, e.g.
// <TopBar title="Settings" plain><button class="icon">…</button></TopBar>. `below` renders under the bar
// (the day screen's progress line).
import { Icon } from './icons.jsx';

export function TopBar({ title, sub, plain, onBack, children, below }) {
  return (
    <div class="top">
      <div class="bar">
        {onBack && <button class="icon back" aria-label="Back" onClick={onBack}><Icon name="back" /></button>}
        <div class="grow">
          <h1 class={plain ? 'plain' : undefined}>{title}</h1>
          {sub && <div class="sub">{sub}</div>}
        </div>
        {children}
      </div>
      {below}
    </div>
  );
}
