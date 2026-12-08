// Key/value storage. In the iOS shell (ios/) it goes through the native bridge window.LiftNative, which
// keeps each key in a file in the app's Documents; in a browser, localStorage.
export const native = (typeof window !== 'undefined' && window.LiftNative) || null;

export const storage = native
  ? { get: (k) => native.get(k), set: (k, v) => native.set(k, v) }
  : { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };

// Data folder (iOS shell only; no-ops on the web). The state file is also kept in a folder the user picks
// (iCloud Drive, Google Drive, ...). storageInfo() is {folder: display path | null, lastSync: ISO | null,
// error: string | null}, or null on the web.
export const pickFolder = () => native?.pickFolder?.();
export const forgetFolder = () => native?.forgetFolder?.();
export const storageInfo = () => native?.storage || null;

/** Calls fn(info) whenever the folder status changes; returns an unsubscribe function. */
export function onStorageChange(fn) {
  if (!native || typeof window === 'undefined') return () => {};
  const handler = (e) => fn(e.detail);
  window.addEventListener('liftstorage', handler);
  return () => window.removeEventListener('liftstorage', handler);
}
