// The top bar of a page: title (uppercase; `plain` for a large mixed-case page title), optional
// subtitle, optional back button (onBack) and right-side buttons. Children go on the right, e.g.
// <TopBar title="Settings" plain><button class="icon">…</button></TopBar>. `below` renders under the bar
// (the day screen's progress line).
// The bar is position: fixed, not sticky: a pull-down past the top (iOS rubber band) then moves only the
// content under it, as in RP; a sticky bar would slide down with the page. A spacer keeps its height in the flow.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';

export function TopBar({ title, sub, plain, onBack, children, below }) {
  const ref = useRef(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el, { box: 'border-box' }); // border box: the safe-area padding can arrive after first layout
    return () => ro.disconnect();
  }, []);
  return (
    <div class="topspace" style={{ height: height + 'px' }}>
      <div class="top" ref={ref}>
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
    </div>
  );
}
