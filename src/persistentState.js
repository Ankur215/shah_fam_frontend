import { useEffect, useState } from 'react';

const PREFIX = 'shahFamily.';

// Like useState, but the value is remembered in this browser between visits.
// Use it only for display preferences (open tab, selected list, hide completed):
// storage can be unavailable (private windows, blocked site data), and then the
// value simply is not remembered. `isValid` rejects stale or malformed values.
export default function usePersistentState(key, initialValue, isValid = () => true) {
  const [value, setValue] = useState(() => {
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
