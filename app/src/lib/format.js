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

/** ISO time -> '9:41 AM' when it is today, else 'Dec 5, 9:41 AM' ('' when missing). */
export function syncTime(iso, now = new Date()) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return '';
  const h = d.getHours(), m = d.getMinutes();
  const t = ((h + 11) % 12 + 1) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM');
  return d.toDateString() === now.toDateString() ? t : MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + t;
}

/** Days ago in words: 'today', 'yesterday', '9 days ago'. */
export function ago(days) { return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago'; }

/** Elapsed time: '0:42', '12:05', '1:02:09'. */
export function clock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  const p = (n) => (n < 10 ? '0' : '') + n;
  return h ? h + ':' + p(m) + ':' + p(s) : m + ':' + p(s);
}


/** Stopwatch time to the hundredth: '0:42.07', '12:05.90', '1:02:09.33'. */
export function clockCs(ms) {
  const t = Math.max(0, Math.floor(ms / 10));
  const cs = t % 100;
  return clock(Math.floor(t / 100) * 1000) + '.' + (cs < 10 ? '0' : '') + cs;
}

/** Hyphens that never break a line ("Glute-Focused" stays together). */
export function nobreak(s) { return String(s).replace(/-/g, '‑'); }

export function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
