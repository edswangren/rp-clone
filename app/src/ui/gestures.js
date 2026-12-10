// Pure rules for the sheet gestures in Sheet.jsx (no DOM), tested in gestures.test.js.

/**
 * Whether a drag moves a sheet all the way (dismisses it when dragging down, opens it when pulling it up):
 * far enough (a third of the sheet, at most 120px), or a quick flick. dy: px dragged; ms: drag duration;
 * height: sheet height.
 */
export function shouldDismiss(dy, ms, height) {
  if (dy <= 0) return false;
  if (dy > Math.min(120, height / 3)) return true;
  return dy > 24 && dy / Math.max(ms, 1) > 0.6;
}

/** Whether a touch that moved (dx, dy) px from where it began is a pull up: mostly upward, past a small slop. */
export function startsPull(dx, dy) { return dy < -8 && -dy > Math.abs(dx); }

/**
 * Whether a finger move of dy px (positive = down) scrolls a sheet with these scroll metrics. When it can't
 * (a sheet too short to scroll, or already at that end), iOS would scroll the page under the sheet instead.
 */
export function scrollsSheet(dy, scrollTop, scrollHeight, clientHeight) {
  if (scrollHeight <= clientHeight + 1) return false;
  if (dy > 0) return scrollTop > 0; // finger down: content scrolls toward its top
  if (dy < 0) return scrollTop + clientHeight < scrollHeight - 1;
  return true;
}
