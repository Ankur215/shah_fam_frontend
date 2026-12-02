// A "More" dropdown for extra actions in a detail toolbar. `items` is a list of
// [label, action] pairs; falsy entries are skipped so callers can add items
// conditionally. Picking an item closes the menu, as does clicking elsewhere.
import { useEffect, useRef } from 'react';

export default function MoreMenu({ items, disabled = false, label = 'More actions' }) {
  const menu = useRef(null);
  const actions = items.filter(Boolean);

  useEffect(() => {
    function dismiss(event) {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  if (!actions.length) return null;
  return <details className="nr-format-menu nr-note-more" ref={menu}>
    <summary aria-disabled={disabled} onClick={(event) => { if (disabled) event.preventDefault(); }}>More</summary>
    <div className="nr-format-options nr-note-more-options" aria-label={label}>
      {actions.map(([text, action]) => <button type="button" key={text} disabled={disabled} onClick={() => {
        menu.current.open = false;
        action();
      }}>{text}</button>)}
    </div>
  </details>;
}
