import { useEffect, useState } from 'react';

const PREFIX = 'shahFamily.';

// Like useState, but the value is remembered in this browser between visits.
// Use it only for display preferences (open tab, selected list, hide completed):
// storage can be unavailable (private windows, blocked site data), and then the
// value simply is not remembered. `isValid` rejects stale or malformed values.
// With `startFresh`, the remembered value is ignored at first (but the value is
// still remembered from then on).
export default function usePersistentState(key, initialValue, isValid = () => true, startFresh = false) {
  const [value, setValue] = useState(() => {
    if (startFresh) return initialValue;
    try {
      const stored = window.localStorage.getItem(PREFIX + key);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (isValid(parsed)) return parsed;
      }
    } catch {
      // Storage unavailable or value unreadable: fall back to the default.
    }
    return initialValue;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Storage unavailable: the choice lasts until the page is reloaded.
    }
  }, [key, value]);

  return [value, setValue];
}

// Forgets every remembered value whose key starts with `keyPrefix`, e.g. the
// recently viewed items of everyone who signed in on this browser.
export function forgetPersistentStates(keyPrefix) {
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index));
    keys.filter((key) => key?.startsWith(PREFIX + keyPrefix)).forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Storage unavailable: nothing was remembered, so there is nothing to forget.
  }
}
