// "Recently opened": the last few things opened on a page, remembered in this
// browser only (a display preference, like the chosen sort), so they are one
// tap away next time.
import { useCallback } from 'react';
import usePersistentState from './persistentState';
import GroupHeader from './GroupHeader';
import './FolderCards.css';

const KEEP = 6;
const isIdList = (value) => Array.isArray(value) && value.every((id) => Number.isInteger(id));

// Returns the remembered ids (newest first), a function to remember one, and
// one to forget them all.
export function useRecentlyOpened(key) {
  const [ids, setIds] = usePersistentState(key, [], isIdList);
  const remember = useCallback((id) => {
    if (!Number.isInteger(id)) return;
    setIds((current) => [id, ...current.filter((item) => item !== id)].slice(0, KEEP));
  }, [setIds]);
  const clear = useCallback(() => setIds([]), [setIds]);
  return [ids, remember, clear];
}

// `items` is everything on the page that may be shown (so something deleted
// or no longer shared simply drops out); `icon` draws each one's small badge.
export default function RecentlyOpened({ id, ids, items, onOpen, onClear, icon, limit = 4 }) {
  const shown = ids.map((itemId) => items.find((item) => item.id === itemId)).filter(Boolean).slice(0, limit);
  if (!shown.length) return null;
  return <section className="recent-group" aria-labelledby={id}>
    <GroupHeader id={id} title="Recently opened">
      <button type="button" className="selection-link" onClick={onClear}>Clear</button>
    </GroupHeader>
    <ul className="recent-list">
      {shown.map((item) => <li key={item.id}>
        <button type="button" className="recent-item" onClick={() => onOpen(item)} title={item.name}>
          <span className="recent-icon" aria-hidden="true">{icon(item)}</span>
          <span className="recent-name">{item.name}</span>
        </button>
      </li>)}
    </ul>
  </section>;
}
