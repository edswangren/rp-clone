// Display formatting.

/** Number for display: up to 2 decimals, '' for null. */
export function fmt(n) { return n == null ? '' : String(Math.round(n * 100) / 100); }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' -> 'Dec 5, 2026' ('' when not a date). */
export function longDate(s) {
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return p ? MONTHS[+p[2] - 1] + ' ' + +p[3] + ', ' + p[1] : '';
}

/** 'YYYY-MM-DD' -> 'Dec 5' ('' when not a date). */
export function shortDate(s) {
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return p ? MONTHS[+p[2] - 1] + ' ' + +p[3] : '';
}

/** Days ago in words: 'today', 'yesterday', '9 days ago'. */
export function ago(days) { return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago'; }

/** Hyphens that never break a line ("Glute-Focused" stays together). */
export function nobreak(s) { return String(s).replace(/-/g, '‑'); }

export function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
