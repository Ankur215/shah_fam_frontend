// The Notebook's Reminders tab: every notebook's reminders in one place, by view
// (Today, Scheduled, All, Flagged, Completed), with the sort and filters
// of the Reminders tab. Today also keeps what was done today, with a count of
// how much is done. Scheduled groups by day and names each reminder's notebook;
// the other views group by notebook.
import { useState } from 'react';
import EmptyState from './EmptyState';
import usePersistentState from './persistentState';
import { NoteReminderLines } from './NotebookReminderBlock';
import { NO_FILTERS, ReminderFilters, ViewTools } from './ReminderFilters';
import { dueToday } from './notebookDocument';
import {
  SMART_VIEWS, SORT_OPTIONS, applyReminderFilters, groupSmartView, inSmartView, matchesReminderSearch, sortReminders,
  tagCounts,
} from './reminderDates';

// Overdue reminders lead Today (and Scheduled), so there is no Overdue view.
const VIEWS = SMART_VIEWS.filter((view) => view.key !== 'overdue');
const EMPTY = {
  today: 'Nothing due today.',
  scheduled: 'No reminders with a date.',
  all: 'No open reminders.',
  flagged: 'No flagged reminders.',
  completed: 'No completed reminders.',
};

// Whether a reminder is in a view: Today keeps reminders done today (struck
// through, last), the other views are the Reminders tab's.
function inView(key, item, now) {
  return key === 'today' ? dueToday(item, now) : inSmartView(key, item, now);
}

function byNotebook(notebooks, items, viewKey, sort) {
  // Completed reminders, sorted "by due date", show the latest done first.
  const order = viewKey === 'completed' && sort === 'due' ? 'completed' : sort;
  return [...notebooks].sort((a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)))
    .map((notebook) => ({
      key: `notebook-${notebook.id}`, title: notebook.title, notebookId: notebook.id,
      items: sortReminders(items.filter((item) => item.notebook_id === notebook.id), order)
        .sort((a, b) => Number(a.is_completed) - Number(b.is_completed)),
    }))
    .filter((group) => group.items.length);
}

export default function NotebookRemindersView({ reminders, notebooks, context, query, now, onOpen }) {
  const [viewKey, setViewKey] = usePersistentState('notebook.remindersView', 'today',
    (value) => VIEWS.some((view) => view.key === value));
  const [sort, setSort] = usePersistentState('notebook.remindersSort', 'due',
    (value) => SORT_OPTIONS.some(([key]) => key === value));
  const [filters, setFilters] = useState(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const titles = new Map(notebooks.map((notebook) => [notebook.id, notebook.title]));
  const findText = filters.text.trim().toLowerCase();
  const matching = applyReminderFilters(reminders, filters).filter((item) => titles.has(item.notebook_id)
    && matchesReminderSearch(item, findText) && matchesReminderSearch(item, query));
  const items = matching.filter((item) => inView(viewKey, item, now));
  // The chips count what is still open, so Today's count leaves out what is done.
  const openCount = (key) => matching.filter((item) => inView(key, item, now) && !item.is_completed).length;
  const doneToday = viewKey === 'today' ? items.filter((item) => item.is_completed).length : 0;
  const groups = viewKey === 'scheduled'
    ? groupSmartView('scheduled', items, { now, sort })
    : byNotebook(notebooks, items, viewKey, sort);
  const activeCount = [filters.text.trim(), filters.tag, filters.priority].filter(Boolean).length;

  return <section className="content-panel nr-section nb-reminders" aria-labelledby="nb-reminders-heading">
    <div className="panel-heading"><h2 id="nb-reminders-heading">Reminders</h2>
      {viewKey === 'today' && items.length > 0 && <span className="nb-today-summary">{doneToday} of {items.length} done</span>}
    </div>
    <div className="nb-reminder-views" role="group" aria-label="Reminder views">
      {VIEWS.map((view) => <button type="button" key={view.key} aria-pressed={viewKey === view.key}
        className="nr-chip" onClick={() => setViewKey(view.key)}>
        {view.label} ({view.key === 'completed'
          ? matching.filter((item) => item.is_completed).length : openCount(view.key)})
      </button>)}
    </div>
    <ViewTools sort={sort} onSort={setSort} manual={false} filtersOpen={filtersOpen}
      onToggleFilters={() => setFiltersOpen(!filtersOpen)} activeCount={activeCount} onClear={() => setFilters(NO_FILTERS)} />
    {filtersOpen && <ReminderFilters filters={filters} setFilters={setFilters} tags={tagCounts(reminders)}
      lists={[]} showList={false} showStatus={false} />}
    {groups.length ? groups.map((group) => <section key={group.key} className="nr-note-reminders nb-today-group"
      aria-label={group.title}>
      <div className="nr-note-reminders-head">
        <span className="nr-note-reminders-title">{group.title}</span>
        {group.notebookId && <button type="button" aria-label={`Open ${group.title}`}
          onClick={() => onOpen(group.notebookId)}>Open ›</button>}
      </div>
      <ul className="nr-lines" aria-label={`${group.title} reminders`}>
        <NoteReminderLines items={group.items} context={context} canReorder={false}
          placeOf={group.notebookId ? undefined : (item) => titles.get(item.notebook_id)} />
      </ul>
    </section>)
      : <EmptyState icon="✓" color="green" title={query || activeCount ? 'No reminder matches.' : EMPTY[viewKey]} />}
  </section>;
}
