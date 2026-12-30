import { useSyncExternalStore } from 'react';

/** A small shared state: read it with get(), change it with set(), follow it in components with use(). */
export function createStore<T extends object>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  const subscribe = (f: () => void) => {
    subs.add(f);
    return () => subs.delete(f);
  };
  return {
    get: () => state,
    set(change: Partial<T>) {
      state = { ...state, ...change };
      for (const f of subs) f();
    },
    /** Calls `f` after every change. */
    follow: subscribe,
    /** `pick` must return a value that stays the same object until it really changes. */
    use: <R>(pick: (s: T) => R): R => useSyncExternalStore(subscribe, () => pick(state)),
  };
}

let closed = false;

/** What only this device keeps, like an unfinished form. Storage can be blocked, which must not break the app. */
export const local = {
  read<T>(key: string): T | null {
    try {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  write(key: string, value: unknown) {
    if (closed) return;
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* blocked or full: the form still works, it just cannot be restored */
    }
  },
  /** Removes these keys at sign-out. Nothing is written after that until the page is loaded again, not even by a lookup that still runs. */
  close(...keys: string[]) {
    for (const key of keys) this.write(key, null);
    closed = true;
  },
};
