// The Reminders workspace: smart lists (Today, Scheduled, ...) and "My Lists"
// on the left, the chosen list on the right, plus the list dialogs.
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import FormDialog from './FormDialog';
import { ActionIconButton } from './icons';
import ShareDialog from './Sharing';
import usePersistentState from './persistentState';
import EmptyState from './EmptyState';
import MoreMenu from './MoreMenu';
import { NewReminderLine, ReminderLine } from './ReminderLine';
import {
  PRIORITIES, SMART_VIEWS, SORT_OPTIONS, applyReminderFilters, groupSmartView, inSmartView, localDateString,
  matchesReminderSearch, sortReminders, tagCounts,
} from './reminderDates';

export { formatDay, isReminderOverdue, reminderDate } from './reminderDates';
export { ReminderEditor } from './ReminderEditor';

export const LIST_COLORS = ['green', 'blue', 'purple', 'red', 'orange', 'yellow', 'brown', 'gray'];
const NO_FILTERS = { text: '', tag: '', priority: '', listId: null, status: '' };
const SMART_VIEW_KEYS = SMART_VIEWS.map((view) => view.key);
export const isSmartViewKey = (value) => value === null || SMART_VIEW_KEYS.includes(value);

const SMART_COLORS = { today: 'blue', scheduled: 'red', all: 'gray', flagged: 'orange', overdue: 'red', completed: 'green' };
const SMART_EMPTY = {
  today: 'Nothing due today.',
  scheduled: 'No reminders with a date.',
  all: 'No open reminders.',
  flagged: 'No flagged reminders.',
  overdue: 'Nothing overdue.',
  completed: 'No completed reminders.',
};

function ListDot({ color }) {
  return <span className={`nr-list-dot nr-list-color-${color || 'green'}`} aria-hidden="true" />;
}

function ReminderFilters({ filters, setFilters, tags, lists, showList, showStatus }) {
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
function ViewTools({ sort, onSort, manual, filtersOpen, onToggleFilters, activeCount, onClear }) {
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

export function ReminderWorkspace({
  hidden, lists, reminders, selectedListId, onSelect, smartView = null, onSelectSmart, busy, now, snoozeTime,
  search = '',
  onEditList, onEditMeta, onEditItem, onUpdateItem, onTrashItem, onTrashList, onAddItem, onReorderItems,
  onSkipItem, onTrashMany, focusNewLineAt = null,
}) {
  const [sharingList, setSharingList] = useState(false);
  const [tabKey, setTabKey] = useState('__all__');
  const [showDetail, setShowDetail] = useState(false);
  const [menuId, setMenuId] = useState(null);
  const [showCompleted, setShowCompleted] = usePersistentState('reminders.showCompleted', true,
    (value) => typeof value === 'boolean');
  const [smartSort, setSmartSort] = usePersistentState('reminders.smartSort', 'due',
    (value) => SORT_OPTIONS.some(([key]) => key === value));
  const [listSort, setListSort] = usePersistentState('reminders.listSort', 'manual',
    (value) => value === 'manual' || SORT_OPTIONS.some(([key]) => key === value));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [movingItem, setMovingItem] = useState(null);
  const [smartListId, setSmartListId] = useState('');
  const newLine = useRef(null);
  // Quick Add asks for the new-reminder line (once per request, when shown).
  const focusedNewLineAt = useRef(null);
  useEffect(() => {
    if (!focusNewLineAt || hidden || focusedNewLineAt.current === focusNewLineAt) return;
    focusedNewLineAt.current = focusNewLineAt;
    newLine.current?.focus();
  }, [focusNewLineAt, hidden]);
  // Enter on a reminder opens a new line directly below it (this reminder's id).
  const [insertAfter, setInsertAfter] = useState(null);
  const listsById = new Map(lists.map((list) => [list.id, list]));
  // `search` (lowercase text from the page's search box) shows results here,
  // grouped by list, in place of the chosen list.
  const searching = Boolean(search);
  const selected = smartView || searching ? null : lists.find((list) => list.id === selectedListId);
  const query = filters.text.trim().toLowerCase();
  const activeFilterCount = [filters.text.trim(), filters.tag, filters.priority, filters.listId, filters.status].filter(Boolean).length;
  const narrow = (items) => applyReminderFilters(items, filters)
    .filter((item) => matchesReminderSearch(item, query, lists));

  const listItems = selected ? reminders.filter((item) => item.list_id === selected.id) : [];
  const completedCount = listItems.filter((item) => item.is_completed).length;
  // Completed reminders always come last; manual order (sort_order) otherwise.
  const orderedListItems = [...(listSort === 'manual' ? listItems : sortReminders(listItems, listSort))]
    .sort((first, second) => Number(first.is_completed) - Number(second.is_completed)
      || (listSort === 'manual' ? (first.sort_order ?? 0) - (second.sort_order ?? 0) : 0));
  // The list's last line adds below its last open reminder (in manual order).
  const lastOpenId = listItems.filter((item) => !item.is_completed)
    .sort((first, second) => (first.sort_order ?? 0) - (second.sort_order ?? 0)).at(-1)?.id;
  const visibleListItems = narrow(showCompleted ? orderedListItems : orderedListItems.filter((item) => !item.is_completed));
  // Lists a reminder in the selected list can be moved into (not view-only ones).
  const moveTargets = lists.filter((list) => list.id !== selectedListId && list.access !== 'view');

  const smartCounts = Object.fromEntries(SMART_VIEWS.map((view) =>
    [view.key, reminders.filter((item) => inSmartView(view.key, item, now)).length]));
  const smartItems = smartView ? narrow(reminders.filter((item) => inSmartView(smartView, item, now))) : [];
  const sections = smartView ? groupSmartView(smartView, smartItems, { now, lists, sort: smartSort }) : [];
  const currentView = searching ? null : SMART_VIEWS.find((view) => view.key === smartView);
  const searchItems = searching ? narrow(reminders.filter((item) => matchesReminderSearch(item, search, lists))) : [];
  const searchSections = searching ? groupSmartView('search', searchItems, { now, lists, sort: smartSort }) : [];
  const searchLists = searching ? lists.filter((list) => [list.name, list.group_name, ...(list.tags || [])]
    .some((value) => String(value || '').toLowerCase().includes(search))) : [];

  const groupNames = [...new Set(lists.map((list) => list.group_name).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const ungrouped = lists.filter((list) => !list.group_name);
  const tabs = [
    { key: '__all__', label: 'All', lists },
    ...groupNames.map((name) => ({ key: name, label: name, lists: lists.filter((list) => list.group_name === name) })),
    ...(ungrouped.length ? [{ key: '__ungrouped__', label: 'Ungrouped', lists: ungrouped }] : []),
  ];
  // A group's tab disappears once it has no lists; fall back to All.
  const activeTab = tabs.find((tab) => tab.key === tabKey) || tabs[0];

  function lineProps(item, { inList = false } = {}) {
    return {
      item, busy, now, snoozeTime,
      disabled: item.access === 'view',
      listName: inList ? null : listsById.get(item.list_id)?.name,
      onSave: (title) => onUpdateItem(item, { title }),
      onToggle: () => onUpdateItem(item, { is_completed: !item.is_completed }),
      onUpdate: (changes) => onUpdateItem(item, changes),
      onDetails: () => onEditItem(item),
      onTrash: () => onTrashItem(item),
      onSkip: onSkipItem ? () => onSkipItem(item) : null,
      onEnter: () => (listsById.has(item.list_id) && listsById.get(item.list_id).access !== 'view'
        ? setInsertAfter(item.id) : newLine.current?.focus()),
    };
  }

  // ↑/↓ swap a reminder with its visible neighbour when both can be edited and
  // both are open (or both completed), since completed reminders stay last.
  function neighbour(index, offset) {
    const item = visibleListItems[index];
    const other = visibleListItems[index + offset];
    return onReorderItems && other && other.access !== 'view' && item.access !== 'view'
      && other.is_completed === item.is_completed ? other : null;
  }

  function openList(listId) {
    setMenuId(null);
    onSelect(listId);
    setShowDetail(true);
  }

  const smartDefaults = { today: { due_date: localDateString(now) }, all: {}, flagged: { is_flagged: true } };
  const editableLists = lists.filter((list) => list.access !== 'view');
  const smartList = editableLists.find((list) => list.id === Number(smartListId));
  const canAddInSmart = smartView in smartDefaults && editableLists.length > 0;

  const smartLike = Boolean(smartView || searching);
  const filterUi = <>
    <ViewTools sort={smartLike ? smartSort : listSort} onSort={smartLike ? setSmartSort : setListSort} manual={!smartLike}
      filtersOpen={filtersOpen} onToggleFilters={() => setFiltersOpen(!filtersOpen)}
      activeCount={activeFilterCount} onClear={() => setFilters(NO_FILTERS)} />
    {filtersOpen && <ReminderFilters filters={filters} setFilters={setFilters} tags={tagCounts(reminders)}
      lists={lists} showList={smartLike} showStatus={!smartView || searching} />}
  </>;

  if (hidden) return null;
  // The inline new line under a reminder after Enter. Adding there places the
  // new reminder directly below it in the same list, then opens the next line
  // below the new one, so several can be typed in a row.
  function lineBelow(item) {
    if (insertAfter !== item.id) return null;
    const defaults = smartView ? smartDefaults[smartView] || (item.due_date ? { due_date: item.due_date } : {}) : {};
    return <NewReminderLine key={`after-${item.id}`} autoFocus busy={busy} now={now} defaults={defaults}
      inputRef={{ current: null }} label={`New reminder after ${item.title}`} placeholder="New reminder"
      onCancel={() => setInsertAfter(null)}
      onAdd={async (fields) => {
        const created = await onAddItem({ ...fields, after_id: item.id }, item.list_id);
        if (created) setInsertAfter(typeof created === 'number' ? created : null);
        return Boolean(created);
      }} />;
  }

  const renderSections = (list, label, inList) => list.map((section) => <section key={section.key} className="nr-smart-section"
    aria-label={section.title || label}>
    {/* A group's heading is left out only when it is the only group and repeats the page title. */}
    {section.title && !(list.length === 1 && section.title === label) && <h3 className={`nr-smart-heading${section.key === 'overdue' ? ' nr-overdue' : ''}`}>{section.title}</h3>}
    <ul className="nr-lines" aria-label={`${section.title || label} reminders`}>
      {section.items.map((item) => <Fragment key={item.id}>
        <ReminderLine {...lineProps(item, { inList })} />
        {lineBelow(item)}
      </Fragment>)}
    </ul>
  </section>);

  return <div className={`nr-note-workspace nr-reminder-workspace${showDetail || searching ? ' nr-note-detail-open' : ''}`}
    onKeyDown={(event) => {
      // "n" (outside a text field) jumps to the new-reminder line.
      const typing = event.target.closest('input, textarea, select, [contenteditable="true"]');
      if (event.key === 'n' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey && newLine.current) {
        event.preventDefault();
        newLine.current.focus();
      }
    }}>
    <aside className="nr-note-sidebar" aria-label="Reminder lists">
      <div className="nr-note-sidebar-heading"><h2>Reminders</h2><span>{reminders.length} {reminders.length === 1 ? 'reminder' : 'reminders'}</span></div>
      <nav className="nr-smart-grid" aria-label="Smart lists">
        {SMART_VIEWS.map((view) => <button type="button" key={view.key}
          className={`nr-smart-tile nr-smart-${view.key}${smartView === view.key && !searching ? ' nr-smart-active' : ''}`}
          aria-current={smartView === view.key && !searching ? 'true' : undefined}
          aria-label={`${view.label}, ${smartCounts[view.key]}`}
          onClick={() => { onSelectSmart(view.key); setShowDetail(true); }}>
          <span className="nr-smart-icon" aria-hidden="true">{view.icon}</span>
          <span className="nr-smart-count" aria-hidden="true">{smartCounts[view.key]}</span>
          <span className="nr-smart-label" aria-hidden="true">{view.label}</span>
        </button>)}
      </nav>
      <h3 className="nr-sidebar-subheading">My Lists</h3>
      {lists.length > 0 && <nav className="nr-note-tabs" aria-label="List groups">
        {tabs.map((tab) => <button type="button" key={tab.key} aria-pressed={activeTab.key === tab.key}
          aria-label={`${tab.label}, ${tab.lists.length} ${tab.lists.length === 1 ? 'list' : 'lists'}`}
          className={`nr-note-tab${activeTab.key === tab.key ? ' nr-note-tab-active' : ''}${tab.key === '__ungrouped__' ? ' nr-note-tab-ungrouped' : ''}`}
          onClick={() => setTabKey(tab.key)}>
          <span className="nr-note-tab-name">{tab.label}</span>
          <span className="nr-note-tab-count" aria-hidden="true">{tab.lists.length}</span>
        </button>)}
      </nav>}
      {!lists.length && <p className="nr-note-list-empty">No reminder lists yet. Use + New Reminder List to create one.</p>}
      <section className="nr-note-list-group" aria-label={`${activeTab.label} lists`}>
        {activeTab.lists.map((list) => {
          const remaining = reminders.filter((item) =>
            item.list_id === list.id && !item.is_completed).length;
          return <div key={list.id} className="nr-note-list-entry">
            <div className="nr-note-list-row">
              <button type="button"
                className={`nr-note-list-item${selected?.id === list.id ? ' nr-note-list-selected' : ''}`}
                aria-current={selected?.id === list.id ? 'true' : undefined}
                onClick={() => openList(list.id)}>
                <strong><ListDot color={list.color} />{list.name}</strong>
                <span>{remaining} remaining</span>
                {list.tags?.length > 0 && <small>{list.tags.map((tag) => `#${tag}`).join(' ')}</small>}
              </button>
              {list.access !== 'view' && <button type="button" className="nr-note-menu-trigger"
                aria-label={`Options for ${list.name}`} aria-expanded={menuId === list.id}
                onClick={() => setMenuId(menuId === list.id ? null : list.id)}>⋯</button>}
            </div>
            {menuId === list.id && <div className="nr-note-menu" role="group" aria-label={`Options for ${list.name}`}>
              <button type="button" onClick={() => { setMenuId(null); onEditList(list); }}>Rename or change color</button>
              <button type="button" onClick={() => { setMenuId(null); onEditMeta(list, 'groupName'); }}>Add or edit group</button>
              <button type="button" onClick={() => { setMenuId(null); onEditMeta(list, 'tags'); }}>Add or edit tags</button>
            </div>}
          </div>;
        })}
      </section>
    </aside>
    <section className="nr-note-detail" aria-label="Reminder list detail">
      {searching ? <>
        <div className="nr-note-detail-toolbar">
          <button type="button" className="nr-note-back" onClick={() => setShowDetail(false)}>‹ Lists</button>
          <h2 className="nr-reminder-list-title">Search results</h2>
        </div>
        {searchLists.length > 0 && <div className="nr-chip-row nr-search-lists" role="group" aria-label="Matching lists">
          {searchLists.map((list) => <button type="button" key={list.id} className="nr-chip" onClick={() => openList(list.id)}>
            <ListDot color={list.color} />{list.name}
          </button>)}
        </div>}
        {filterUi}
        {renderSections(searchSections, 'Search results', true)}
        {!searchSections.length && <EmptyState icon="⌕" title="No matching reminders.">Try another word, or clear the filters.</EmptyState>}
      </> : currentView ? <>
        <div className="nr-note-detail-toolbar">
          <button type="button" className="nr-note-back" onClick={() => setShowDetail(false)}>‹ Lists</button>
          <h2 className={`nr-reminder-list-title nr-smart-title-${currentView.key}`}>{currentView.label}</h2>
          {smartView === 'completed' && smartItems.some((item) => item.access !== 'view') && <div className="nr-actions">
            <button type="button" disabled={busy}
              onClick={() => onTrashMany(smartItems.filter((item) => item.access !== 'view'))}>
              Clear {smartItems.length === 1 ? '1 completed reminder' : `${smartItems.length} completed reminders`}
            </button>
          </div>}
        </div>
        {filterUi}
        {canAddInSmart && <section className="nr-add-reminder" aria-label="Add a reminder">
          <div className="nr-add-reminder-header">
            <h3>Add a reminder</h3>
            <label>List for new reminder
              <select value={smartList?.id ?? ''} onChange={(event) => setSmartListId(event.target.value)}>
                <option value="">Choose a list</option>
                {editableLists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
              </select>
            </label>
          </div>
          {smartList && <ul className="nr-lines" aria-label="Add a reminder">
            <NewReminderLine key={smartList.id} inputRef={newLine} busy={busy} now={now} defaults={smartDefaults[smartView]}
              placeholder={`New reminder in ${smartList.name}`}
              onAdd={(fields) => onAddItem(fields, smartList.id)} />
          </ul>}
        </section>}
        {renderSections(sections, currentView.label, smartView === 'all')}
        {!sections.length && <EmptyState icon={activeFilterCount ? '⌕' : currentView.icon} color={activeFilterCount ? 'gray' : SMART_COLORS[smartView]}
          title={activeFilterCount ? 'No reminders match these filters.' : SMART_EMPTY[smartView]} />}
        {smartView in smartDefaults && !editableLists.length && <p className="help-text">Create a reminder list to add reminders.</p>}
      </> : selected ? <>
        <div className="nr-note-detail-toolbar">
          <button type="button" className="nr-note-back" onClick={() => setShowDetail(false)}>‹ Lists</button>
          <h2 className={`nr-reminder-list-title nr-list-title-${selected.color || 'green'}`}>{selected.name}</h2>
          <div className="nr-actions">
            {selected.access !== 'view' && <button type="button" disabled={busy} onClick={() => onEditList(selected)}>Rename</button>}
            {selected.is_owner !== false && <ActionIconButton action="share" label="Share list" disabled={busy} onClick={() => setSharingList(true)} />}
            {selected.is_owner !== false && <ActionIconButton action="delete" disabled={busy}
              label="Trash list" onClick={() => onTrashList(selected)} />}
            <MoreMenu label="More list actions" items={[
              completedCount > 0 && [`${showCompleted ? 'Hide' : 'Show'} completed (${completedCount})`,
                () => setShowCompleted(!showCompleted)],
              completedCount > 0 && selected.access !== 'view' && [`Clear completed (${completedCount})`,
                () => onTrashMany(listItems.filter((item) => item.is_completed && item.access !== 'view'))],
              selected.access !== 'view' && ['Move to group', () => onEditMeta(selected, 'groupName')],
              selected.access !== 'view' && ['Edit tags', () => onEditMeta(selected, 'tags')],
            ]} />
          </div>
          {selected.is_owner === false && <p className="help-text">Shared with you{selected.access === 'view' ? ' (view only)' : ''}.</p>}
          {sharingList && <ShareDialog module="reminder" itemType="list" item={selected}
            title={`Share ${selected.name}`} onClose={() => setSharingList(false)} />}
        </div>
        {filterUi}
        <ul className="nr-lines" aria-label={`${selected.name} reminders`}>
          {visibleListItems.map((item, index) => <Fragment key={item.id}>
            <ReminderLine {...lineProps(item, { inList: true })}
              {...(listSort === 'manual' && !activeFilterCount ? {
                onMoveUp: neighbour(index, -1) ? () => onReorderItems([item.id, neighbour(index, -1).id]) : null,
                onMoveDown: neighbour(index, 1) ? () => onReorderItems([neighbour(index, 1).id, item.id]) : null,
              } : {})}
              onMove={moveTargets.length ? () => setMovingItem(item) : null} />
            {lineBelow(item)}
          </Fragment>)}
          {selected.access !== 'view' && <NewReminderLine key={selected.id} inputRef={newLine} busy={busy} now={now}
            onAdd={(fields) => onAddItem({ ...fields, ...(lastOpenId ? { after_id: lastOpenId } : {}) }, selected.id)} />}
          {!visibleListItems.length && activeFilterCount > 0 && <li className="nr-note-list-empty">No reminders match these filters.</li>}
          {!visibleListItems.length && !activeFilterCount && selected.access === 'view' && <li className="nr-note-list-empty">No items in this list.</li>}
        </ul>
        {movingItem && <MoveReminderDialog item={movingItem} lists={moveTargets} busy={busy}
          onClose={() => setMovingItem(null)}
          onSave={async (listId) => {
            // Close either way: a failed move reports its error on the page.
            await onUpdateItem(movingItem, { list_id: listId });
            setMovingItem(null);
          }} />}
      </> : <p className="nr-note-detail-empty">{lists.length ? 'Choose a list to see its reminders.' : 'No reminder lists yet.'}</p>}
    </section>
  </div>;
}

export function GroupTagsDialog({ item, field, groupNames, busy, error, onSave, onClose }) {
  const isGroup = field === 'groupName';
  const listId = useId();
  const [value, setValue] = useState(isGroup ? (item.group_name || '') : (item.tags || []).join(', '));
  return <FormDialog title={isGroup ? 'Add or edit group' : 'Add or edit tags'} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(isGroup
        ? { group_name: value.trim() || null }
        : { tags: [...new Set(value.split(',').map((tag) => tag.trim()).filter(Boolean))] });
    }}>
      {isGroup
        ? <label>Group <span className="help-text">(type a new name or choose an existing group)</span>
          <input list={listId} maxLength={100} value={value} onChange={(event) => setValue(event.target.value)} />
          <datalist id={listId}>{groupNames.map((name) => <option key={name} value={name} />)}</datalist></label>
        : <label>Tags <span className="help-text">(separate with commas)</span>
          <input value={value} placeholder="e.g. parents, weekly" onChange={(event) => setValue(event.target.value)} /></label>}
      {isGroup && <p className="help-text">Leave empty to move the list to Ungrouped.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>Save</button></div>
    </form>
  </FormDialog>;
}

function MoveReminderDialog({ item, lists, busy, onSave, onClose }) {
  const [listId, setListId] = useState(lists[0].id);
  return <FormDialog title="Move to list" description={`Choose where “${item.title}” should go.`}
    onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => { event.preventDefault(); onSave(listId); }}>
      <label>List<select value={listId} onChange={(event) => setListId(Number(event.target.value))}>
        {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
      </select></label>
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>Move</button></div>
    </form>
  </FormDialog>;
}

export function ReminderListEditor({ list, busy, error, onSave, onClose }) {
  const [name, setName] = useState(list.name || '');
  const [color, setColor] = useState(list.color || 'green');
  return <FormDialog title={list.id ? 'Edit reminder list' : 'New reminder list'} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      // Send the color only when it changed, so a rename touches just the name.
      onSave(list.id, { name, ...(color !== (list.color || 'green') ? { color } : {}) });
    }}>
      <label>List name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
      <fieldset className="nr-color-picker">
        <legend>Color</legend>
        {LIST_COLORS.map((value) => <label key={value} className={`nr-color-swatch nr-list-color-${value}`}>
          <input type="radio" name="list-color" value={value} checked={color === value}
            onChange={() => setColor(value)} aria-label={value} />
        </label>)}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>Save list</button></div>
    </form>
  </FormDialog>;
}
