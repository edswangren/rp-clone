// Key/value storage. In the iOS shell (ios/) it goes through the native bridge window.LiftNative, which
// keeps each key in a file in the app's Documents; in a browser, localStorage.
export const native = (typeof window !== 'undefined' && window.LiftNative) || null;

export const storage = native
  ? { get: (k) => native.get(k), set: (k, v) => native.set(k, v) }
  : { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
