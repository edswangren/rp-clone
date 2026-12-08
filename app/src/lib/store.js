// The one app state, persisted on every change, with undo. Components read it with useAppState() and
// change it only through act(). UI-only state (open sheet, calendar toggle, form drafts) stays in
// components or in ui/ stores, never in here.
import { useEffect, useReducer } from 'preact/hooks';
import * as APP from '../core/index.js';
import { storage } from './storage.js';
import { toast } from '../ui/toast.js';

const KEY = 'rpclone.state.v1';
const META = 'rpclone.meta.v1';
const UNDO_LIMIT = 30;

let state = load();
const undoStack = [];
const listeners = new Set();

function load() {
  try {
    const raw = storage.get(KEY);
    return raw ? APP.loadState(JSON.parse(raw)) : APP.emptyState();
  } catch (e) {
    console.error(e);
    return APP.emptyState();
  }
}

// changedAt stamps every real change, so the iOS shell can tell which of the phone and data-folder copies is newer.
function save() { state.changedAt = new Date().toISOString(); storage.set(KEY, JSON.stringify(state)); }

function notify() { listeners.forEach((fn) => fn()); }

export function getState() { return state; }

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Re-render the calling component whenever the state changes; returns the state. */
export function useAppState() {
  const [, bump] = useReducer((n) => n + 1, 0);
  useEffect(() => subscribe(bump), []);
  return state;
}

/**
 * Change the state: fn(state) mutates it through core functions. If fn returns a string (or throws), the
 * change is rolled back and the string shown as a toast. Otherwise the change is saved, pushed on the
 * undo stack and rendered. opts.undoToast: a message shown with an Undo button. Returns true when applied.
 */
export function act(fn, opts = {}) {
  const before = JSON.stringify(state);
  let err;
  try { err = fn(state); } catch (e) { err = e.message; }
  if (typeof err === 'string') {
    state = APP.loadState(JSON.parse(before));
    toast(err);
    notify();
    return false;
  }
  if (JSON.stringify(state) !== before) {
    undoStack.push(before);
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    save();
  }
  if (opts.undoToast) toast(opts.undoToast, { undo });
  notify();
  return true;
}

/** Replace the whole state (import), undoable. */
export function replaceState(next, message) {
  return act(() => { state = next; }, { undoToast: message });
}

export function canUndo() { return undoStack.length > 0; }

export function undo() {
  if (!undoStack.length) { toast('Nothing to undo.'); return; }
  state = APP.loadState(JSON.parse(undoStack.pop()));
  save();
  notify();
  toast('Undone.');
}

/** Small device-local settings that are not training data (e.g. last export date). */
export function getMeta() {
  try { return JSON.parse(storage.get(META)) || {}; } catch { return {}; }
}

export function setMeta(key, value) {
  const m = getMeta();
  m[key] = value;
  storage.set(META, JSON.stringify(m));
  notify();
}
