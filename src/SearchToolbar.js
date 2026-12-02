// The row under the Notes / Reminders / Habits tabs: a search box on the left,
// the result count and the section's actions (buttons) on the right.
export default function SearchToolbar({
  label, placeholder, value, onChange, disabled = false, showSearch = true, resultCount = null, hidden = false, children,
}) {
  return <div className="members-panel nr-search-panel" hidden={hidden}>
    <div className="member-toolbar nr-search-toolbar">
      {showSearch ? <label className="search-box">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input type="search" aria-label={label} placeholder={placeholder} value={value} disabled={disabled}
          onChange={(event) => onChange(event.target.value)} />
      </label> : <span />}
      <div className="nr-search-actions">
        {resultCount !== null && <span className="member-count">{resultCount} {resultCount === 1 ? 'result' : 'results'}</span>}
        {children}
      </div>
    </div>
  </div>;
}
