// Toast messages (bottom, above the tabs). toast(msg) or toast(msg, { undo: fn }) for an Undo button.
import { useEffect, useState } from 'preact/hooks';

let current = null; // { msg, undo, id }
let timer = null;
const listeners = new Set();

export function toast(msg, opts = {}) {
  current = { msg, undo: opts.undo || null, id: Date.now() };
  clearTimeout(timer);
  timer = setTimeout(hideToast, opts.undo ? 5000 : 2500);
  listeners.forEach((fn) => fn(current));
}

export function hideToast() {
  current = null;
  listeners.forEach((fn) => fn(current));
}

export function useToast() {
  const [t, setT] = useState(current);
  useEffect(() => { listeners.add(setT); return () => listeners.delete(setT); }, []);
  return t;
}
