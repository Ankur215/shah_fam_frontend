// The bar shown while picking several items at once (Documents, Restaurants):
// how many are picked, what to do with them, and Done to stop picking.
import './FolderCards.css';

export default function SelectionBar({ count, total, onSelectAll, onDone, children }) {
  return <div className="selection-bar" role="toolbar" aria-label="Selected items">
    <span className="selection-count" role="status">{count ? `${count} selected` : 'Pick the items to change'}</span>
    {total > count && <button type="button" className="selection-link" onClick={onSelectAll}>Select all {total}</button>}
    <span className="selection-actions">
      {count > 0 && children}
      <button type="button" className="secondary-button selection-done" onClick={onDone}>Done</button>
    </span>
  </div>;
}

// The tick box on an item while picking.
export function SelectBox({ label, checked, onChange }) {
  return <label className="select-box">
    <input type="checkbox" aria-label={label} checked={checked} onChange={onChange} />
  </label>;
}
