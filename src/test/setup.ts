// Node 25+ defines a non-functional globalThis.localStorage stub when --localstorage-file
// has no valid path, shadowing jsdom's Storage implementation under Vitest 3.x.
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      const k = String(key);
      return store.has(k) ? (store.get(k) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };
}

function ensureWebStorage(prop: 'localStorage' | 'sessionStorage'): void {
  const current = (globalThis as Record<string, unknown>)[prop] as Partial<Storage> | undefined;
  if (
    current &&
    typeof current.getItem === 'function' &&
    typeof current.setItem === 'function' &&
    typeof current.removeItem === 'function' &&
    typeof current.clear === 'function'
  ) {
    return;
  }

  const winStorage =
    typeof window !== 'undefined'
      ? (window[prop] as Partial<Storage> | undefined)
      : undefined;
  const storage: Storage =
    winStorage && typeof winStorage.clear === 'function' && typeof winStorage.getItem === 'function'
      ? (winStorage as Storage)
      : createMemoryStorage();

  Object.defineProperty(globalThis, prop, {
    value: storage,
    configurable: true,
    writable: true,
    enumerable: true,
  });
  if (typeof window !== 'undefined' && window[prop] !== storage) {
    Object.defineProperty(window, prop, {
      value: storage,
      configurable: true,
      writable: true,
      enumerable: true,
    });
  }
}

ensureWebStorage('localStorage');
ensureWebStorage('sessionStorage');
