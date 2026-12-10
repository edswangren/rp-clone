// Bottom sheets (drawers): one at a time, opened with openSheet(), dismissed by swiping down, tapping the
// backdrop, Escape, or closeSheet(). They have no close buttons; the grab handle shows they swipe away.
// Content components receive nothing special: call closeSheet() when an action finishes.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { scrollsSheet, shouldDismiss, startsPull } from './gestures.js';
import './Sheet.css';

let current = null; // { content, tall, id, pull }
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(current));

/** Show a sheet. content: a vnode. opts.tall: a full-height sheet (history, info). */
export function openSheet(content, opts = {}) {
  current = { content, tall: !!opts.tall, id: Date.now(), pull: !!opts.pull };
  emit();
}

export function closeSheet() {
  if (!current) return;
  current = null;
  pull = null;
  emit();
}

export function isSheetOpen() { return !!current; }

const CLOSE_MS = 220;
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

// Pulling a sheet up from below (the tab bar's swipe-up): the sheet follows the finger, then opens or drops back.
let pull = null; // { dy, panel, backdrop } while a pull is in progress

/** Opens a sheet under the finger: it follows pullSheetMove() until pullSheetEnd(). opts as openSheet's. */
export function pullSheet(content, opts = {}) {
  openSheet(content, { ...opts, pull: true });
  pull = { dy: 0, panel: null, backdrop: null };
}

/** dy: px the finger has moved up since the pull began. */
export function pullSheetMove(dy) {
  if (!pull) return;
  pull.dy = Math.max(0, dy);
  applyPull();
}

function applyPull() {
  const { panel, backdrop, dy } = pull;
  if (!panel) return; // not mounted yet: applied when it is
  const h = panel.offsetHeight;
  panel.style.transform = 'translateY(' + Math.max(0, h - dy) + 'px)';
  backdrop.style.opacity = String(Math.min(1, dy / h));
}

/**
 * Swiping up on `ref`'s element (the tab bar) pulls up the sheet `open()` returns: {content, opts}. Taps
 * still work; a pull cancels the tap.
 */
export function usePullUpSheet(ref, open) {
  useEffect(() => {
    const el = ref.current;
    let t = null; // { x0, y0, t0, pulling }
    const ts = (e) => {
      if (current || e.touches.length > 1) { t = null; return; }
      t = { x0: e.touches[0].clientX, y0: e.touches[0].clientY, t0: Date.now(), pulling: false };
    };
    const tm = (e) => {
      if (!t) return;
      const dx = e.touches[0].clientX - t.x0;
      const dy = e.touches[0].clientY - t.y0;
      if (!t.pulling) {
        if (!startsPull(dx, dy)) return;
        t.pulling = true;
        t.y0 = e.touches[0].clientY; // no jump
        t.t0 = Date.now();
        const s = open();
        pullSheet(s.content, s.opts);
      }
      if (e.cancelable) e.preventDefault();
      pullSheetMove(t.y0 - e.touches[0].clientY);
    };
    const te = (e) => {
      if (!t) return;
      const d = t;
      t = null;
      if (!d.pulling) return;
      if (e.cancelable) e.preventDefault(); // no click on the tab under the finger
      pullSheetEnd(Date.now() - d.t0);
    };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    el.addEventListener('touchcancel', te);
    return () => {
      el.removeEventListener('touchstart', ts);
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', te);
      el.removeEventListener('touchcancel', te);
    };
  }, []);
}

/** The finger lifted after `ms`: open the sheet if pulled far or fast enough, else let it drop back. */
export function pullSheetEnd(ms) {
  if (!pull) return;
  const p = pull;
  pull = null;
  const h = p.panel ? p.panel.offsetHeight : Infinity;
  if (!shouldDismiss(p.dy, ms, h)) {
    if (p.panel) {
      p.panel.style.transition = 'transform .22s ' + EASE;
      p.panel.style.transform = 'translateY(100%)';
      p.backdrop.style.transition = 'opacity .22s ease';
      p.backdrop.style.opacity = '0';
    }
    closeSheet();
    return;
  }
  if (p.panel) { // the root is already .open: drop the inline position and it animates to its place
    for (const el of [p.panel, p.backdrop]) el.style.cssText = '';
  }
  current = { ...current, pull: false };
  emit();
}

/** Renders the open sheet. Mount once, at the app root. */
export function SheetHost() {
  const [sheet, setSheet] = useState(current);
  const [shown, setShown] = useState(null); // the sheet on screen, kept during the close animation
  const [phase, setPhase] = useState('closed'); // opening | open | closing | closed
  useEffect(() => { listeners.add(setSheet); return () => listeners.delete(setSheet); }, []);

  useEffect(() => {
    if (sheet) {
      const same = shown && shown.id === sheet.id;
      setShown(sheet);
      if (sheet.pull) { setPhase('pull'); return undefined; }
      if (same) { setPhase('open'); return undefined; } // a pull that finished open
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
  const root = useRef(null);
  const panel = useRef(null);
  const backdrop = useRef(null);
  useDragToDismiss(panel, backdrop);
  useNoScrollThrough(root, panel);
  useLayoutEffect(() => { // a pulled sheet: follow the finger from its first frame
    if (!sheet.pull || !pull) return;
    pull.panel = panel.current;
    pull.backdrop = backdrop.current;
    pull.panel.style.transition = 'none';
    pull.backdrop.style.transition = 'none';
    applyPull();
  }, []);
  const open = phase === 'open' || phase === 'pull'; // while pulled, inline styles place it
  return (
    <div class={'sheet-root' + (open ? ' open' : '')} ref={root}>
      <div class="sheet-backdrop" ref={backdrop} onClick={closeSheet} />
      <div class={'sheet' + (sheet.tall ? ' tall' : '')} ref={panel} role="dialog" aria-modal="true">
        <div class="sheet-grab" aria-hidden="true"><span /></div>
        {sheet.content}
      </div>
    </div>
  );
}

/**
 * Keeps drags on an open sheet from scrolling the page under it. iOS hands a drag to the page whenever the
 * sheet can't scroll that way (a short sheet, like the stopwatch, never can); overscroll-behavior only covers
 * sheets that do scroll. So a touchmove is stopped unless it scrolls the sheet itself.
 */
function useNoScrollThrough(rootRef, panelRef) {
  useEffect(() => {
    const root = rootRef.current;
    let y = 0;
    const ts = (e) => { y = e.touches[0].clientY; };
    const tm = (e) => {
      const p = panelRef.current;
      const ny = e.touches[0].clientY;
      const dy = ny - y;
      y = ny;
      const inside = p.contains(e.target);
      if (e.cancelable && (!inside || !scrollsSheet(dy, p.scrollTop, p.scrollHeight, p.clientHeight))) e.preventDefault();
    };
    root.addEventListener('touchstart', ts, { passive: true });
    root.addEventListener('touchmove', tm, { passive: false });
    return () => {
      root.removeEventListener('touchstart', ts);
      root.removeEventListener('touchmove', tm);
    };
  }, []);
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
