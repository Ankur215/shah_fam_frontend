// Shared search + actions bar shown under a module's section tabs, so every
// module lays out its page the same way. Pass the module's buttons as children.
import './ModuleToolbar.css';
export default function ModuleToolbar({ searchLabel, searchPlaceholder, query, onQueryChange, children }) {
  return (
    <div className="module-toolbar">
      <label className="search-box module-toolbar-search">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input type="search" aria-label={searchLabel} placeholder={searchPlaceholder}
          value={query} onChange={(event) => onQueryChange(event.target.value)} />
      </label>
      <div className="module-toolbar-actions">{children}</div>
    </div>
  );
}
