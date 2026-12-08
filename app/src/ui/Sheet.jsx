// Bottom sheets (drawers): one at a time, opened with openSheet(), dismissed by swiping down, tapping the
// backdrop, Escape, or closeSheet(). They have no close buttons; the grab handle shows they swipe away.
// Content components receive nothing special: call closeSheet() when an action finishes.
import { useEffect, useRef, useState } from 'preact/hooks';
import './Sheet.css';

let current = null; // { content, tall, id }
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(current));

/** Show a sheet. content: a vnode. opts.tall: a full-height sheet (history, info). */
export function openSheet(content, opts = {}) {
  current = { content, tall: !!opts.tall, id: Date.now() };
  emit();
}

export function closeSheet() {
  if (!current) return;
  current = null;
  emit();
}

export function isSheetOpen() { return !!current; }

const CLOSE_MS = 220;

/**
 * Whether a downward drag dismisses the sheet: far enough (a third of the sheet, at most 120px), or a
 * quick flick. dy: px dragged down; ms: drag duration; height: sheet height.
 */
export function shouldDismiss(dy, ms, height) {
  if (dy <= 0) return false;
  if (dy > Math.min(120, height / 3)) return true;
  return dy > 24 && dy / Math.max(ms, 1) > 0.6;
}

/** Renders the open sheet. Mount once, at the app root. */
export function SheetHost() {
  const [sheet, setSheet] = useState(current);
  const [shown, setShown] = useState(null); // the sheet on screen, kept during the close animation
  const [phase, setPhase] = useState('closed'); // opening | open | closing | closed
  useEffect(() => { listeners.add(setSheet); return () => listeners.delete(setSheet); }, []);

  useEffect(() => {
    if (sheet) {
      setShown(sheet);
      setPhase('opening');
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setPhase('open')));
      return () => cancelAnimationFrame(r);
    }
    if (!shown) return undefined;
    setPhase('closing');
    const t = setTimeout(() => { setShown(null); setPhase('closed'); }, CLOSE_MS);
    return () => clearTimeout(t);
  }, [sheet]);

  useEffect(() => {
    if (!sheet) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') closeSheet(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  if (!shown) return null;
  return <Panel key={shown.id} sheet={shown} phase={phase} />;
}

function Panel({ sheet, phase }) {
  const panel = useRef(null);
  const backdrop = useRef(null);
  useDragToDismiss(panel, backdrop);
  const open = phase === 'open';
  return (
    <div class={'sheet-root' + (open ? ' open' : '')}>
      <div class="sheet-backdrop" ref={backdrop} onClick={closeSheet} />
      <div class={'sheet' + (sheet.tall ? ' tall' : '')} ref={panel} role="dialog" aria-modal="true">
        <div class="sheet-grab" aria-hidden="true"><span /></div>
        {sheet.content}
      </div>
    </div>
  );
}

/**
 * Drag the sheet down to dismiss it: from the grab handle at any time, or from the content when it is
 * scrolled to the top. Touch events (iOS) and mouse (desktop). Listeners are non-passive so the drag
 * can stop the page from scrolling.
 */
function useDragToDismiss(panelRef, backdropRef) {
  useEffect(() => {
    const el = panelRef.current;
    let drag = null; // { y0, t0, dy, active }

    const begin = (y, target) => {
      const onHandle = !!target.closest('.sheet-grab');
      drag = { y0: y, t0: Date.now(), dy: 0, active: false, onHandle };
    };
    const move = (y, e) => {
      if (!drag) return;
      const dy = y - drag.y0;
      if (!drag.active) {
        // Start dragging the sheet only when pulling down and the content is at its top.
        if (dy > 4 && (drag.onHandle || el.scrollTop <= 0)) {
          drag.active = true;
          drag.y0 = y; // no jump
          el.style.transition = 'none';
        } else return;
      }
      if (e.cancelable) e.preventDefault();
      drag.dy = Math.max(0, y - drag.y0);
      el.style.transform = 'translateY(' + drag.dy + 'px)';
      if (backdropRef.current) backdropRef.current.style.opacity = String(Math.max(0, 1 - drag.dy / el.offsetHeight));
    };
    const end = () => {
      if (!drag) return;
      const d = drag;
      drag = null;
      if (!d.active) return;
      el.style.transition = '';
      if (backdropRef.current) backdropRef.current.style.opacity = '';
      if (shouldDismiss(d.dy, Date.now() - d.t0, el.offsetHeight)) {
        el.style.transform = 'translateY(100%)';
        closeSheet();
      } else {
        el.style.transform = '';
      }
    };

    const ts = (e) => begin(e.touches[0].clientY, e.target);
    const tm = (e) => move(e.touches[0].clientY, e);
    const md = (e) => { if (e.target.closest('.sheet-grab')) { begin(e.clientY, e.target); e.preventDefault(); } };
    const mm = (e) => move(e.clientY, e);
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('mousedown', md);
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', end);
    return () => {
      el.removeEventListener('touchstart', ts);
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('mousedown', md);
      window.removeEventListener('mousemove', mm);
      window.removeEventListener('mouseup', end);
    };
  }, []);
}
