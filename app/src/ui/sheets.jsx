// Ready-made sheets: menu(), confirm(), prompt(). None has a Cancel button: swiping the sheet away
// (or tapping the backdrop) cancels. For anything else, build a component and openSheet(<It />) it.
import { useEffect, useRef } from 'preact/hooks';
import { closeSheet, openSheet } from './Sheet.jsx';

/** items: [{ label, fn, danger, disabled }]; falsy items are skipped, so `cond && {...}` works. */
export function menu(title, items) {
  openSheet(<Menu title={title} items={items.filter(Boolean)} />);
}

function Menu({ title, items }) {
  return (
    <div class="menu">
      {title && <h3>{title}</h3>}
      {items.map((it) => (
        <button class={'opt' + (it.danger ? ' danger' : '')} disabled={it.disabled}
          onClick={() => { closeSheet(); it.fn(); }}>{it.label}</button>
      ))}
    </div>
  );
}

/** A one-option menu for destructive actions: swipe away to cancel. */
export function confirm(title, label, fn) {
  menu(title, [{ label, danger: true, fn }]);
}

/** Ask for one value. opts: { numeric, placeholder, okLabel }. fn(value) runs on Save or Enter. */
export function prompt(title, value, fn, opts = {}) {
  openSheet(<Prompt title={title} value={value} fn={fn} opts={opts} />);
}

function Prompt({ title, value, fn, opts }) {
  const input = useRef(null);
  useEffect(() => { input.current.focus(); input.current.select(); }, []);
  const save = () => { const v = input.current.value; closeSheet(); fn(v); };
  return (
    <div class="prompt">
      <h3>{title}</h3>
      <input ref={input} value={value == null ? '' : value} placeholder={opts.placeholder || ''}
        inputmode={opts.numeric ? 'decimal' : undefined} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      <div class="actions"><button class="btn primary" onClick={save}>{opts.okLabel || 'Save'}</button></div>
    </div>
  );
}
