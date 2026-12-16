// The filter panel and the sort / Filter / Clear row above a list of reminders,
// shared by the Reminders tab and the Notebook's Reminders view.
import { useId } from 'react';
import { PRIORITIES, SORT_OPTIONS } from './reminderDates';

export const NO_FILTERS = { text: '', tag: '', priority: '', listId: null, status: '' };

export function ReminderFilters({ filters, setFilters, tags, lists, showList, showStatus }) {
  const set = (changes) => setFilters({ ...filters, ...changes });
  return <div className="nr-filters" role="group" aria-label="Reminder filters">
    <label>Find<input type="search" value={filters.text} placeholder="Title, notes, tag…"
      onChange={(event) => set({ text: event.target.value })} /></label>
    <label>Tag<select value={filters.tag} onChange={(event) => set({ tag: event.target.value })}>
      <option value="">Any tag</option>
      {tags.map(({ tag, count }) => <option key={tag} value={tag}>#{tag} ({count})</option>)}
    </select></label>
    <label>Priority<select value={filters.priority} onChange={(event) => set({ priority: event.target.value })}>
      <option value="">Any priority</option>
      {PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
    </select></label>
    {showList && <label>List<select value={filters.listId ?? ''}
      onChange={(event) => set({ listId: event.target.value ? Number(event.target.value) : null })}>
      <option value="">Any list</option>
      {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
    </select></label>}
    {showStatus && <label>Status<select value={filters.status} onChange={(event) => set({ status: event.target.value })}>
      <option value="">Open and completed</option>
      <option value="open">Open</option>
      <option value="completed">Completed</option>
    </select></label>}
  </div>;
}

// Sort choice, the Filter toggle, and Clear filters, shown under a list's title.
export function ViewTools({ sort, onSort, manual, filtersOpen, onToggleFilters, activeCount, onClear }) {
  const sortId = useId();
  return <div className="nr-view-tools">
    <label htmlFor={sortId} className="nr-view-tools-label">Sort</label>
    <select id={sortId} aria-label="Sort by" value={sort} onChange={(event) => onSort(event.target.value)}>
      {manual && <option value="manual">Manual order</option>}
      {SORT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
    <button type="button" className="nr-chip" aria-expanded={filtersOpen} onClick={onToggleFilters}>
      Filter{activeCount ? ` (${activeCount})` : ''}
    </button>
    {activeCount > 0 && <button type="button" className="nr-link" onClick={onClear}>Clear filters</button>}
  </div>;
}
