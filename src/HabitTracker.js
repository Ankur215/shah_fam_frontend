import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { API_URL, apiJson } from './api';
import FormDialog from './FormDialog';
import { localDateString as localDate } from './dates';
import {
  addDays,
  applyDayChange,
  daySummary,
  describeSchedule,
  formatHabitDay,
  formatReminderTime,
  habitHistoryRows,
  HABIT_HISTORY_HEADER,
  isDoneOn,
  isHabitDue,
  matchesHabitSearch,
  matchesVacationSearch,
  sortVacations,
  vacationSummary,
  parseLocalDate,
  pauseOn,
  streakText,
  vacationOn,
  weekdayOf,
  withDayEntry,
} from './habits';
import HabitDashboard from './HabitDashboard';
import { HabitDetail, PauseDialog } from './HabitDetail';
import { HabitEditor } from './HabitEditor';
import { HabitCheck, HabitIcon } from './HabitControls';
import HabitInsights from './HabitInsights';
import EmptyState from './EmptyState';
import SearchToolbar from './SearchToolbar';
import { NotificationButtons } from './ReminderEditor';
import ShareDialog, { habitGroupShareApi } from './Sharing';
import UndoToast from './UndoToast';
import usePersistentState from './persistentState';
import { describeHabitQuickAdd, parseHabitText } from './quickAdd';
import './HabitTracker.css';
import { ActionIconButton, AddIcon, DownloadIcon } from './icons';
import { downloadCsv } from './csv';
import useConfirm from './useConfirm';

const HABITS_ENDPOINT = `${API_URL}/api/habits`;
const VACATIONS_ENDPOINT = `${API_URL}/api/habit-vacations`;
const HABIT_LISTS_ENDPOINT = `${API_URL}/api/habit-lists`;
const FORMAT_RANGE = { month: 'short', day: 'numeric', year: 'numeric' };
// Habits are organized into lists (stored as each habit's group_name). Habits
// saved without a list go to Personal, which is always offered first.
const DEFAULT_HABIT_LIST = 'Personal';

// Schedules offered next to the "New habit" line. A schedule typed into the text
// ("every Mon Wed") takes precedence over the one chosen here.
const NEW_HABIT_SCHEDULES = {
  daily: { label: 'Daily', schedule: () => ({ schedule_type: 'daily', schedule_days: [] }) },
  weekdays: { label: 'Weekdays', schedule: () => ({ schedule_type: 'custom', schedule_days: [0, 1, 2, 3, 4] }) },
  weekends: { label: 'Weekends', schedule: () => ({ schedule_type: 'custom', schedule_days: [5, 6] }) },
  weekly: {
    label: (today) => `Weekly on ${parseLocalDate(today).toLocaleDateString(undefined, { weekday: 'long' })}`,
    schedule: (today) => ({ schedule_type: 'weekly', schedule_days: [weekdayOf(today)] }),
  },
};

function habitListName(habit) {
  return habit.group_name || DEFAULT_HABIT_LIST;
}

// Habits already done on `day` go last; the sort keeps the order within each part.
function completedLast(habits, day) {
  return [...habits].sort((first, second) => Number(isDoneOn(first, day)) - Number(isDoneOn(second, day)));
}

function HabitTracker({ view, onHabitsChange, searchRequest = null }) {
  const [confirm, confirmDialog] = useConfirm();
  const [habits, setHabits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null);
  const [formError, setFormError] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [search, setSearch] = useState('');
  const [searchTargetId, setSearchTargetId] = useState(null);
  const appliedSearch = useRef(null);
  const [pausing, setPausing] = useState(null);
  const [vacations, setVacations] = useState([]);
  const [sharing, setSharing] = useState(null);
  const [vacationEditor, setVacationEditor] = useState(null); // {} for new, or the vacation being edited
  const isListKey = (value) => typeof value === 'string';
  const [selectedGroupKey, setSelectedGroupKey] = usePersistentState('habits.selectedList', null,
    (value) => value === null || isListKey(value));
  const [showGroupDetail, setShowGroupDetail] = useState(false);
  const [newHabitSchedule, setNewHabitSchedule] = useState('daily');
  const [showCompletedHabits, setShowCompletedHabits] = usePersistentState('habits.showCompleted', true,
    (value) => typeof value === 'boolean');
  const [groupSharing, setGroupSharing] = useState(null);
  const newHabitInput = useRef(null);
  // Enter on a habit opens a new line directly below it (this habit's id).
  const [insertAfterHabit, setInsertAfterHabit] = useState(null);
  const [groupDialog, setGroupDialog] = useState(null);
  // Your saved habit lists ([{ id, name }]); Personal is built in and not listed.
  const [ownLists, setOwnLists] = useState([]);
  const [listDialog, setListDialog] = useState(null); // {} for a new list, or the list being renamed
  const [listError, setListError] = useState('');
  const [undo, setUndo] = useState(null);
  const undoCounter = useRef(0);

  const today = localDate();
  const query = search.trim().toLowerCase();
  const searchable = ['Today', 'All Habits', 'Habits Trash', 'Vacations'].includes(view);
  const matches = (habit) => !searchable || matchesHabitSearch(habit, query);
  // Manual order (sort_order); new habits get the lowest value, so they start at the top.
  const activeHabits = habits.filter((habit) => !habit.is_archived)
    .sort((first, second) => (first.sort_order ?? 0) - (second.sort_order ?? 0));
  const groupNames = [...new Set([DEFAULT_HABIT_LIST, ...ownLists.map((list) => list.name), ...activeHabits.map(habitListName)])]
    .sort((a, b) => (b === DEFAULT_HABIT_LIST) - (a === DEFAULT_HABIT_LIST) || a.localeCompare(b));
  const habitsInList = (name) => activeHabits.filter((habit) => habitListName(habit) === name && matches(habit));
  // Finished habits (is_archived): shown under the "Finished" tab, whose view key stays 'Habits Trash'.
  const finishedHabits = habits.filter((habit) => habit.is_archived && matches(habit));
  const detailHabit = habits.find((habit) => habit.id === detailId) || null;

  // isCurrent is false once the page closed, so a late answer is ignored.
  const loadHabits = useCallback(async (isCurrent = () => true) => {
    try {
      const [nextHabits, nextVacations] = await Promise.all([
        apiJson(HABITS_ENDPOINT),
        apiJson(VACATIONS_ENDPOINT),
      ]);
      // Saved lists are extra: if they cannot load, habits still show in their lists.
      const nextLists = await apiJson(HABIT_LISTS_ENDPOINT).catch(() => null);
      if (!isCurrent()) return;
      if (Array.isArray(nextLists)) setOwnLists(nextLists);
      setHabits(nextHabits);
      setVacations(nextVacations);
      setLoadError('');
    } catch (requestError) {
      if (isCurrent()) setLoadError(`Could not load habits: ${requestError.message}`);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isActive = true;
    loadHabits(() => isActive);
    return () => { isActive = false; };
  }, [loadHabits]);

  // Like Notes and Reminders, switching tabs starts with an empty search.
  useEffect(() => { setSearch(''); setSearchTargetId(null); }, [view]);
  useEffect(() => {
    const targetView = searchRequest?.habitInTrash ? 'Habits Trash' : 'All Habits';
    if (!searchRequest || view !== targetView || appliedSearch.current === searchRequest) return;
    appliedSearch.current = searchRequest;
    setSearch(searchRequest.query);
    setSearchTargetId(searchRequest.habitId ?? null);
    if (view === 'All Habits') setShowGroupDetail(true);
  }, [searchRequest, view]);
  useEffect(() => {
    if (searchTargetId == null || view !== 'All Habits') return;
    const target = habits.find((habit) => habit.id === searchTargetId && !habit.is_archived);
    if (target) {
      setSelectedGroupKey(habitListName(target));
      setShowGroupDetail(true);
    }
  }, [habits, searchTargetId, setSelectedGroupKey, view]);

  // Lets the parent keep its "habits left today" tab count in step with changes here.
  useEffect(() => {
    if (!loading) onHabitsChange?.(habits, vacations);
  }, [habits, vacations, loading, onHabitsChange]);

  function offerUndo(message, action) {
    setUndo({ id: ++undoCounter.current, message, action });
  }

  // Habit reminders are sent by the app-wide reminder notifier (see
  // reminderNotifications.js), so they work on every page, not only here.

  // One tap updates the screen immediately, then saves; the saved record then
  // replaces the guess. If saving fails the list is reloaded to match the server.
  function updateDay(habit, day, changes) {
    setError('');
    setHabits((current) => current.map((item) => (item.id === habit.id ? applyDayChange(item, day, changes) : item)));
    return apiJson(`${HABITS_ENDPOINT}/${habit.id}/completions/${day}`, {
      method: 'PUT',
      body: JSON.stringify(changes),
    }).then((saved) => {
      if (saved && typeof saved.done === 'boolean') {
        setHabits((current) => current.map((item) => (item.id === habit.id
          ? withDayEntry(item, day, { done: saved.done, value: saved.value ?? null, note: saved.note ?? null }) : item)));
      }
    }).catch((err) => {
      setError(`Could not update ${habit.name}. ${err.message}`);
      loadHabits();
    });
  }

  function recordDay(habit, day, changes) {
    const wasDone = isDoneOn(habit, day);
    updateDay(habit, day, changes);
    // Finishing today's habit can move it in the list, so offer Undo.
    const nowDone = isDoneOn(applyDayChange(habit, day, changes), day);
    if (!wasDone && nowDone && day === today) {
      offerUndo(`Marked “${habit.name}” done.`, () => updateDay(habit, day, { completed: false }));
    }
  }

  async function pauseHabit(habit, until) {
    setBusy(true);
    const ok = await changeHabit(habit, { pause: { until } });
    setBusy(false);
    if (ok) {
      setPausing(null);
      offerUndo(`Paused “${habit.name}”.`, () => changeHabit(habit, { resume: true }));
    }
  }

  // A one-day pause: today is excused and the streak is kept.
  async function skipToday(habit) {
    if (await changeHabit(habit, { pause: { until: today } })) {
      offerUndo(`Skipped “${habit.name}” today. Its streak is kept.`, () => changeHabit(habit, { resume: true }));
    }
  }

  async function resumeHabit(habit) {
    if (await changeHabit(habit, { resume: true })) offerUndo(`Resumed “${habit.name}”.`, null);
  }

  async function saveHabit(id, draft) {
    setBusy(true);
    setFormError('');
    try {
      await apiJson(id ? `${HABITS_ENDPOINT}/${id}` : HABITS_ENDPOINT, {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(draft),
      });
      setEditor(null);
      await loadHabits();
    } catch (err) {
      setFormError(`Could not save habit. ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function openList(name) {
    setSelectedGroupKey(name);
    setShowGroupDetail(true);
  }

  // Creates a list, or renames the one in `listDialog`, then opens it.
  async function saveList(name) {
    const renaming = listDialog?.id;
    setBusy(true);
    setListError('');
    try {
      const saved = await apiJson(renaming ? `${HABIT_LISTS_ENDPOINT}/${listDialog.id}` : HABIT_LISTS_ENDPOINT, {
        method: renaming ? 'PUT' : 'POST', body: JSON.stringify({ name }),
      });
      setListDialog(null);
      await loadHabits();
      openList(saved.name);
    } catch (err) {
      setListError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteList(list) {
    if (!(await confirm({ title: `Delete the list “${list.name}”?`, message: `Its habits move to ${DEFAULT_HABIT_LIST}.`,
      confirmLabel: 'Delete list' }))) return;
    setBusy(true);
    setError('');
    try {
      await apiJson(`${HABIT_LISTS_ENDPOINT}/${list.id}`, { method: 'DELETE' });
      await loadHabits();
      openList(DEFAULT_HABIT_LIST);
    } catch (err) {
      setError(`Could not delete the list. ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  // Adds a habit typed on a "New habit" line to a list, optionally directly
  // below another habit, and returns its id (false if it could not be saved).
  // "Walk every Mon Wed at 7am" adds "Walk" on Mondays and Wednesdays with a
  // 07:00 reminder; otherwise the schedule chosen next to the list's last line applies.
  async function addHabit(text, groupKey, afterId = null) {
    const { name, ...schedule } = parseHabitText(text);
    if (!name || busy) return false;
    setBusy(true);
    setError('');
    try {
      const created = await apiJson(HABITS_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({
          name, group_name: groupKey,
          ...NEW_HABIT_SCHEDULES[newHabitSchedule].schedule(today), start_date: today, ...schedule,
          ...(afterId ? { after_id: afterId } : {}),
        }),
      });
      await loadHabits();
      return created?.id ?? true;
    } catch (err) {
      setError(`Could not add habit. ${err.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changeHabit(habit, changes) {
    setError('');
    try {
      await apiJson(`${HABITS_ENDPOINT}/${habit.id}`, {
        method: 'PUT',
        body: JSON.stringify(changes),
      });
      await loadHabits();
      return true;
    } catch (err) {
      setError(`Could not update ${habit.name}. ${err.message}`);
      return false;
    }
  }

  async function reorderHabits(ids) {
    setBusy(true);
    setError('');
    try {
      await apiJson(`${HABITS_ENDPOINT}/order`, { method: 'PUT', body: JSON.stringify({ ids }) });
      await loadHabits();
    } catch (err) {
      setError(`Could not reorder habits. ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  // A finished habit leaves Today and the lists but keeps its history (is_archived).
  async function finishHabit(habit) {
    if (await changeHabit(habit, { is_archived: true })) {
      offerUndo(`Moved “${habit.name}” to Finished. Its history is kept.`, () => changeHabit(habit, { is_archived: false }));
    }
  }

  async function deleteHabit(habit) {
    if (!(await confirm({ title: `Delete "${habit.name}" and its completion history?`, message: 'This cannot be undone.',
      confirmLabel: 'Delete' }))) return;
    setError('');
    try {
      await apiJson(`${HABITS_ENDPOINT}/${habit.id}`, { method: 'DELETE' });
      setDetailId(null);
      await loadHabits();
    } catch (err) {
      setError(`Could not delete ${habit.name}. ${err.message}`);
    }
  }

  async function saveVacation(id, draft) {
    setBusy(true);
    setFormError('');
    try {
      await apiJson(id ? `${VACATIONS_ENDPOINT}/${id}` : VACATIONS_ENDPOINT, {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(draft),
      });
      setVacationEditor(false);
      await loadHabits();
    } catch (err) {
      setFormError(`Could not save vacation. ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function deleteVacation(vacation) {
    if (!(await confirm({ title: 'Delete this vacation?', message: 'Habit notifications will resume on those dates.',
      confirmLabel: 'Delete' }))) return;
    setError('');
    try {
      await apiJson(`${VACATIONS_ENDPOINT}/${vacation.id}`, { method: 'DELETE' });
      await loadHabits();
    } catch (err) {
      setError(`Could not delete vacation. ${err.message}`);
    }
  }

  function renderHabitCard(habit, actions, progress = null) {
    return <article className="content-panel nr-section habit-item habit-card" key={habit.id}>
      <HabitIcon habit={habit} />
      <div className="habit-card-main">
        <h3>{habit.name}</h3>
        <span className="help-text">{describeSchedule(habit)} · {habitListName(habit)}</span>
        <span className="help-text">{streakText(habit, today, vacations)}{habit.reminder_time && ` · Reminder ${formatReminderTime(habit.reminder_time)}`}</span>
      </div>
      {progress}
      <div className="nr-actions">{actions}</div>
    </article>;
  }

  function renderHabitCheck(habit, day) {
    return <HabitCheck habit={habit} day={day} today={today} busy={busy} disabled={habit.access === 'view'}
      onToggle={(completed) => recordDay(habit, day, { completed })} />;
  }

  function renderCompletedToggle(completedCount) {
    return <button type="button" aria-pressed={!showCompletedHabits}
      onClick={() => setShowCompletedHabits(!showCompletedHabits)}>
      {showCompletedHabits ? 'Hide' : 'Show'} completed ({completedCount})
    </button>;
  }

  // All Habits works like reminder lists: one row per list on the left, the
  // selected list's habits as entries on the right. Personal is always listed.
  function renderAll() {
    const groups = groupNames.map((name) => ({
      key: name, label: name, habits: completedLast(habitsInList(name), today),
    }));
    // Start on the first list that has habits, so an empty Personal list isn't shown by default.
    const selectedGroup = groups.find((group) => group.key === selectedGroupKey && (!query || group.habits.length))
      || groups.find((group) => group.habits.length) || groups[0];
    // Rename and Delete are offered for your own saved lists (not Personal or lists shared with you).
    const selectedOwnList = ownLists.find((list) => list.name === selectedGroup.label) || null;
    const doneToday = (habit) => isDoneOn(habit, today);
    // The list's last line adds below its last habit (in manual order).
    const lastHabitId = selectedGroup ? [...selectedGroup.habits]
      .sort((first, second) => (first.sort_order ?? 0) - (second.sort_order ?? 0)).at(-1)?.id : null;
    const completedCount = selectedGroup ? selectedGroup.habits.filter(doneToday).length : 0;
    const shownHabits = !selectedGroup ? [] : showCompletedHabits
      ? selectedGroup.habits : selectedGroup.habits.filter((habit) => !doneToday(habit) ||
        (query && searchRequest && (searchTargetId == null || habit.id === searchTargetId)));
    const vacation = vacationOn(vacations, today);
    return <>{vacation && <p className="habit-vacation-note" role="status">
      You are on vacation{vacation.description ? ` (${vacation.description})` : ''}, enjoy! Habit notifications are paused until {formatHabitDay(vacation.end_date, FORMAT_RANGE)}.
    </p>}
    <div className={`nr-note-workspace${showGroupDetail ? ' nr-note-detail-open' : ''}`}>
      <aside className="nr-note-sidebar" aria-label="Habit lists">
        <div className="nr-note-sidebar-heading"><h2>Habits</h2>
          <span>{activeHabits.length} {activeHabits.length === 1 ? 'habit' : 'habits'}</span></div>
        <section className="nr-note-list-group">
          {groups.map((group) => {
            const { due: dueCount, done } = daySummary(group.habits, today, today, vacations);
            // The row stretches the button across the list, as in the other lists.
            return <div key={group.key} className="nr-note-list-entry"><div className="nr-note-list-row">
              <button type="button"
                className={`nr-note-list-item${selectedGroup?.key === group.key ? ' nr-note-list-selected' : ''}`}
                aria-current={selectedGroup?.key === group.key ? 'true' : undefined}
                onClick={() => { setSelectedGroupKey(group.key); setShowGroupDetail(true); }}>
                <strong>{group.label}</strong>
                <span>{group.habits.length} {group.habits.length === 1 ? 'habit' : 'habits'} · {done} of {dueCount} done today</span>
              </button>
            </div></div>;
          })}
        </section>
      </aside>
      <section className="nr-note-detail" aria-label="Habit list detail">
        {selectedGroup ? <>
          <div className="nr-note-detail-toolbar">
            <button type="button" className="nr-note-back" onClick={() => setShowGroupDetail(false)}>‹ Lists</button>
            <h2 className="nr-reminder-list-title">{selectedGroup.label}</h2>
            <div className="nr-actions">
              {selectedOwnList && <button type="button" disabled={busy}
                onClick={() => { setListError(''); setListDialog(selectedOwnList); }}>Rename</button>}
              {selectedGroup.habits.some((habit) => habit.is_owner) &&
                <ActionIconButton action="share" label="Share list" disabled={busy} onClick={() => setGroupSharing(selectedGroup.label)} />}
              {selectedOwnList && <ActionIconButton action="delete" disabled={busy}
                label={`Delete list ${selectedOwnList.name}`} onClick={() => deleteList(selectedOwnList)} />}
              {completedCount > 0 && renderCompletedToggle(completedCount)}
            </div>
          </div>
          <ul className="nr-lines habit-lines" aria-label={`${selectedGroup.label} habits`}>
            {shownHabits.map((habit, index) => {
              const dueToday = isHabitDue(habit, today);
              const pause = pauseOn(habit, today);
              const done = isDoneOn(habit, today);
              // ↑/↓ swap with the visible neighbour when both can be edited and both
              // are done (or not done) today, since done habits stay last.
              const neighbour = (offset) => {
                const other = shownHabits[index + offset];
                return other && other.access !== 'view' && habit.access !== 'view'
                  && isDoneOn(other, today) === done ? other : null;
              };
              const above = neighbour(-1);
              const below = neighbour(1);
              return <Fragment key={habit.id}><HabitLine habit={habit} done={done}
                disabled={habit.access === 'view'}
                check={dueToday
                  ? renderHabitCheck(habit, today)
                  : <span className="nr-check nr-check-placeholder habit-not-due" title={pause ? 'Paused' : 'Not due today'} aria-hidden="true" />}
                icon={<HabitIcon habit={habit} size="small" muted={Boolean(pause)} />}
                meta={`${describeSchedule(habit)} · ${streakText(habit, today, vacations)}${pause ? ' · paused' : dueToday ? '' : ' · not due today'}`}
                onRename={(name) => changeHabit(habit, { name })}
                onDetails={() => setDetailId(habit.id)}
                busy={busy}
                onMove={() => setGroupDialog(habit)}
                onMoveUp={above ? () => reorderHabits([habit.id, above.id]) : null}
                onMoveDown={below ? () => reorderHabits([below.id, habit.id]) : null}
                onFinish={() => finishHabit(habit)}
                onEnter={() => (habit.access === 'view' ? newHabitInput.current?.focus() : setInsertAfterHabit(habit.id))} />
                {insertAfterHabit === habit.id && <NewHabitLine key={`after-${habit.id}`} autoFocus busy={busy}
                  label={`New habit after ${habit.name}`} onCancel={() => setInsertAfterHabit(null)}
                  onAdd={async (text) => {
                    const created = await addHabit(text, selectedGroup.key, habit.id);
                    if (created) setInsertAfterHabit(typeof created === 'number' ? created : null);
                    return Boolean(created);
                  }} />}
              </Fragment>;
            })}
            <NewHabitLine key={selectedGroup.key} inputRef={newHabitInput} busy={busy}
              onAdd={(text) => addHabit(text, selectedGroup.key, lastHabitId)}
              schedule={<select className="habit-new-schedule" aria-label="Repeats for new habit" value={newHabitSchedule}
                onChange={(event) => setNewHabitSchedule(event.target.value)}>
                {Object.entries(NEW_HABIT_SCHEDULES).map(([value, option]) => <option key={value} value={value}>
                  {typeof option.label === 'function' ? option.label(today) : option.label}
                </option>)}
              </select>} />
          </ul>
        </> : <p className="nr-note-detail-empty">Choose a list to see its habits.</p>}
      </section>
    </div></>;
  }

  function renderFinished() {
    return <section className="content-panel nr-section" aria-labelledby="habit-finished-heading">
      <div className="panel-heading"><h2 id="habit-finished-heading">Finished habits</h2>
        <span className="item-count">{finishedHabits.length}</span></div>
      <p className="help-text">Finished habits keep their history and stop appearing in Today. Track one again to bring it back,
        or delete it for good if it was a mistake.</p>
      {finishedHabits.length === 0
        ? (query ? <EmptyState icon="⌕" title="No matching habits." />
          : <EmptyState icon="⚑" title="No finished habits.">When you are done with a habit, mark it as finished: its history is kept here.</EmptyState>)
        : <div className="nr-list">{finishedHabits.map((habit) => renderHabitCard(habit, <>
          <button type="button" onClick={() => changeHabit(habit, { is_archived: false })}>Track again</button>
          <ActionIconButton action="delete" label={`Delete ${habit.name} permanently`} onClick={() => deleteHabit(habit)} />
        </>))}</div>}
    </section>;
  }

  function renderVacations() {
    return <section className="content-panel nr-section" aria-labelledby="habit-vacation-heading">
      <div className="panel-heading"><h2 id="habit-vacation-heading">Vacations</h2>
        <span className="item-count">{vacations.length}</span></div>
      <p className="help-text">Vacation days are excused for every habit: no reminders, nothing counted as missed, and streaks keep going.</p>
      {vacations.length === 0
        ? <EmptyState icon="✈" color="blue" title="No vacations planned.">Add one before a trip so your streaks are safe.</EmptyState>
        : shownVacations.length === 0
          ? <EmptyState icon="⌕" title="No matching vacations.">Try a month, a year, or Upcoming / Past.</EmptyState>
        : <div className="nr-list">{shownVacations.map((vacation) => {
          const { status, days, range } = vacationSummary(vacation, today);
          return <article className={`content-panel nr-section habit-item habit-vacation-card habit-vacation-${status.toLowerCase()}`} key={vacation.id}>
          <span className={`habit-icon icon-badge icon-badge-${status === 'Past' ? 'gray' : 'blue'}`} aria-hidden="true">✈</span>
          <div className="habit-card-main">
            <h3>{vacation.description || range}</h3>
            <span className="help-text"><span className="habit-tag">{status}</span>{vacation.description ? ` ${range} ·` : ''} {days} {days === 1 ? 'day' : 'days'}</span>
          </div>
          <div className="nr-actions">
            <ActionIconButton action="edit" label={`Edit vacation ${vacation.description || range}`} disabled={busy}
              onClick={() => { setFormError(''); setVacationEditor(vacation); }} />
            <ActionIconButton action="delete" label={`Delete vacation ${vacation.description || range}`} disabled={busy}
              onClick={() => deleteVacation(vacation)} />
          </div>
        </article>;
        })}</div>}
    </section>;
  }

  // Every habit's day-by-day history, finished habits included, as a CSV file.
  function exportHistory() {
    downloadCsv(`habit-history-${today}.csv`, HABIT_HISTORY_HEADER, habitHistoryRows(habits, today, vacations, habitListName));
  }

  function openNewHabit() {
    setFormError('');
    setEditor({});
  }

  const shownVacations = sortVacations(vacations, today).filter((vacation) => matchesVacationSearch(vacation, query, today));
  const resultCount = view === 'Vacations' ? shownVacations.length
    : view === 'Habits Trash' ? finishedHabits.length : activeHabits.filter(matches).length;

  let content;
  if (view === 'Today') {
    content = <HabitDashboard habits={habits} today={today} vacations={vacations} busy={busy} query={query}
      onUpdateDay={recordDay} onDetails={(habit) => setDetailId(habit.id)} onResume={resumeHabit}
      onNewHabit={openNewHabit} onSkip={skipToday} />;
  } else if (view === 'Vacations') content = renderVacations();
  else if (view === 'Insights') content = <HabitInsights habits={habits} today={today} vacations={vacations} />;
  else if (view === 'Habits Trash') content = renderFinished();
  else content = renderAll();

  if (loading) return <p className="nr-empty">Loading habits...</p>;

  return <div className="habit-tracker">
    {loadError && <div className="nr-load-error" role="alert">
      <span>{loadError}</span>
      <button type="button" className="secondary-button" onClick={() => { setLoading(true); loadHabits(); }}>Retry loading</button>
    </div>}
    <SearchToolbar label={view === 'Vacations' ? 'Search vacations' : 'Search habits'}
      placeholder={view === 'Vacations' ? 'Search vacations (trip, month, upcoming…)' : 'Search habits...'} value={search} onChange={setSearch}
      showSearch={searchable} resultCount={searchable && query ? resultCount : null}>
      <NotificationButtons turnOnLabel="Turn on habit reminders" />
      {view === 'Today' && <button type="button" className="primary-button" disabled={busy}
        onClick={openNewHabit} title="New habit"><AddIcon /><span className="button-label">Habit</span></button>}
      {(view === 'All Habits' || view === 'Insights') && <button type="button" className="secondary-button"
        aria-label="Export habit history as CSV" title="Export habit history as CSV" disabled={!habits.length}
        onClick={exportHistory}><DownloadIcon /><span className="button-label">Export</span></button>}
      {view === 'All Habits' && <button type="button" className="primary-button" disabled={busy}
        onClick={() => { setListError(''); setListDialog({}); }} title="New habit list"><AddIcon /><span className="button-label">Habit List</span></button>}
      {view === 'Vacations' && <button type="button" className="primary-button" disabled={busy}
        onClick={() => { setFormError(''); setVacationEditor({}); }} title="Add vacation"><AddIcon /><span className="button-label">Vacation</span></button>}
    </SearchToolbar>
    {error && <p className="form-error" role="alert">{error}</p>}
    {content}
    {detailHabit && <HabitDetail habit={detailHabit} today={today} vacations={vacations} busy={busy}
      onUpdateDay={(day, changes) => recordDay(detailHabit, day, changes)}
      onPause={() => setPausing(detailHabit)} onResume={() => resumeHabit(detailHabit)}
      onSkip={() => skipToday(detailHabit)}
      onEdit={() => { setDetailId(null); setFormError(''); setEditor(detailHabit); }}
      onFinish={() => {
        setDetailId(null);
        if (detailHabit.is_archived) changeHabit(detailHabit, { is_archived: false });
        else finishHabit(detailHabit);
      }}
      onDelete={() => deleteHabit(detailHabit)}
      onShare={() => { setDetailId(null); setSharing({ module: 'habit', itemType: 'item', item: detailHabit, title: `Share ${detailHabit.name}` }); }}
      onClose={() => setDetailId(null)} />}
    {pausing && <PauseDialog habit={pausing} today={today} busy={busy}
      onSave={(until) => pauseHabit(pausing, until)} onClose={() => setPausing(null)} />}
    {vacationEditor && <VacationEditor vacation={vacationEditor} today={today} busy={busy} error={formError}
      onSave={saveVacation} onClose={() => setVacationEditor(null)} />}
    {editor && <HabitEditor habit={editor} today={today} busy={busy} error={formError} groupNames={groupNames}
      onSave={saveHabit} onClose={() => setEditor(null)} />}
    {listDialog && <HabitListDialog list={listDialog} listNames={groupNames} busy={busy} error={listError}
      onSave={saveList} onOpenExisting={(name) => { setListDialog(null); openList(name); }}
      onClose={() => setListDialog(null)} />}
    {groupDialog && <HabitGroupDialog habit={groupDialog} groupNames={groupNames} busy={busy}
      onClose={() => setGroupDialog(null)}
      onSave={async (groupName) => { await changeHabit(groupDialog, { group_name: groupName }); setGroupDialog(null); }} />}
    {groupSharing && <ShareDialog api={habitGroupShareApi(groupSharing)} title={`Share ${groupSharing}`}
      onClose={() => { setGroupSharing(null); loadHabits(); }} />}
    {sharing && <ShareDialog module={sharing.module} itemType={sharing.itemType} item={sharing.item}
      title={sharing.title} onClose={() => { setSharing(null); loadHabits(); }} />}
    {undo && <UndoToast key={undo.id} message={undo.message} onUndo={undo.action} onDismiss={() => setUndo(null)} />}
    {confirmDialog}
  </div>;
}

function VacationEditor({ vacation, today, busy, error, onSave, onClose }) {
  const isNew = !vacation.id;
  const [startDate, setStartDate] = useState(vacation.start_date || today);
  const [endDate, setEndDate] = useState(vacation.end_date || addDays(today, 6));
  const [description, setDescription] = useState(vacation.description || '');
  const [localError, setLocalError] = useState('');

  function submit(event) {
    event.preventDefault();
    if (endDate < startDate) {
      setLocalError('The end date cannot be before the start date.');
      return;
    }
    setLocalError('');
    onSave(vacation.id, { start_date: startDate, end_date: endDate, description: description.trim() });
  }

  return <FormDialog title={isNew ? 'Add vacation' : 'Edit vacation'} description="Habit notifications are skipped for these dates."
    onClose={onClose} isBusy={busy}>
    <form className="nr-form habit-form" onSubmit={submit}>
      <div className="nr-form-row">
        <label>Start date<input type="date" required value={startDate}
          onChange={(event) => setStartDate(event.target.value)} /></label>
        <label>End date<input type="date" required value={endDate}
          onChange={(event) => setEndDate(event.target.value)} /></label>
      </div>
      <p className="help-text">Both dates are included in the vacation.</p>
      <label>Description <span className="help-text">(optional)</span>
        <input maxLength={200} value={description} placeholder="e.g. Family trip to the mountains"
          onChange={(event) => setDescription(event.target.value)} /></label>
      {(localError || error) && <p className="form-error" role="alert">{localError || error}</p>}
      <div className="form-footer">
        <button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>{isNew ? 'Save Vacation' : 'Save changes'}</button>
      </div>
    </form>
  </FormDialog>;
}

// One habit as an editable line, like a reminder. Enter or leaving the line
// saves the name (Enter then moves to the new-habit line); Escape restores it.
function HabitLine({
  habit, done, disabled, busy, check, icon, meta, onRename, onDetails, onMove, onMoveUp, onMoveDown, onFinish, onEnter,
}) {
  const [draft, setDraft] = useState(habit.name);
  const cancelled = useRef(false);

  useEffect(() => { setDraft(habit.name); }, [habit.name]);

  function commit() {
    const name = draft.trim();
    if (cancelled.current || !name) {
      cancelled.current = false;
      setDraft(habit.name);
      return;
    }
    if (name !== habit.name) onRename(name);
  }

  return <li className={`nr-line${done ? ' nr-line-done' : ''}`}>
    {check}
    <div className="nr-line-body habit-line-body">
      {icon}
      <input className="nr-line-text" aria-label={`Habit ${habit.name}`} maxLength={100}
        value={draft} readOnly={disabled} onChange={(event) => setDraft(event.target.value)} onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
            onEnter();
          } else if (event.key === 'Escape') {
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }} />
      <small className="nr-line-meta">{meta}</small>
    </div>
    <div className="nr-line-actions">
      {!disabled && <>
        <button type="button" aria-label={`Move ${habit.name} up`} title="Move up" disabled={busy || !onMoveUp} onClick={onMoveUp}>↑</button>
        <button type="button" aria-label={`Move ${habit.name} down`} title="Move down" disabled={busy || !onMoveDown} onClick={onMoveDown}>↓</button>
      </>}
      <button type="button" aria-label={`Details for ${habit.name}`} title="Details" onClick={onDetails}>ⓘ</button>
      {!disabled && <button type="button" aria-label={`Move ${habit.name} to another list`}
        title="Move to another list" onClick={onMove}>⇄</button>}
      {!disabled && <button type="button" aria-label={`Mark ${habit.name} as finished`}
        title="Mark as finished (its history is kept under Finished)" disabled={busy} onClick={onFinish}>⚑</button>}
    </div>
  </li>;
}

// A line for adding a habit. The list's last line stays in place (with a
// schedule choice next to it); an inline line (`onCancel` given, opened by
// Enter on a habit) closes with Escape, or with Enter or leaving it while empty.
function NewHabitLine({ inputRef, label = 'New habit', busy, autoFocus = false, schedule = null, onAdd, onCancel }) {
  const [text, setText] = useState('');
  const previewId = useId();
  const preview = text.trim() ? describeHabitQuickAdd(parseHabitText(text)) : '';

  async function add() {
    if (await onAdd(text)) setText('');
    inputRef?.current?.focus();
  }

  return <li className="nr-line nr-line-new">
    <span className="nr-check nr-check-placeholder habit-not-due" aria-hidden="true" />
    <div className="nr-line-body">
      <input ref={inputRef} className="nr-line-text" aria-label={label} autoFocus={autoFocus}
        placeholder={schedule ? 'New habit (try “every Mon Wed at 7am”)' : 'New habit'}
        aria-describedby={preview ? previewId : undefined}
        maxLength={100} value={text} onChange={(event) => setText(event.target.value)}
        onBlur={() => { if (onCancel && !text.trim()) onCancel(); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (onCancel && !text.trim()) onCancel();
            else if (!busy) add();
          } else if (event.key === 'Escape' && onCancel) {
            onCancel();
          }
        }} />
      {preview && <small id={previewId} className="nr-line-meta">{preview}</small>}
    </div>
    {schedule}
  </li>;
}

// Name a new list, or rename one. Naming a new list after an existing one opens that list instead.
function HabitListDialog({ list, listNames, busy, error, onSave, onOpenExisting, onClose }) {
  const renaming = Boolean(list.id);
  const [name, setName] = useState(list.name || '');
  const [localError, setLocalError] = useState('');
  return <FormDialog title={renaming ? 'Rename list' : 'New list'} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      const trimmed = name.trim();
      if (!trimmed) {
        setLocalError('Enter a list name.');
        return;
      }
      setLocalError('');
      const existing = listNames.find((listName) => listName.toLocaleLowerCase() === trimmed.toLocaleLowerCase());
      if (!renaming && existing) onOpenExisting(existing);
      else onSave(trimmed);
    }}>
      <label>List name<input placeholder="e.g. Morning routine" maxLength={100} value={name} autoFocus
        onChange={(event) => setName(event.target.value)} /></label>
      {(localError || error) && <p className="form-error" role="alert">{localError || error}</p>}
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>{renaming ? 'Save' : 'Create list'}</button></div>
    </form>
  </FormDialog>;
}

function HabitGroupDialog({ habit, groupNames, busy, onSave, onClose }) {
  const [value, setValue] = useState(habitListName(habit));
  const listId = useId();
  return <FormDialog title="Move to list" onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(value.trim() || DEFAULT_HABIT_LIST);
    }}>
      <label>List <span className="help-text">(type a new name or choose an existing list)</span>
        <input list={listId} maxLength={100} value={value} onChange={(event) => setValue(event.target.value)} />
        <datalist id={listId}>{groupNames.map((name) => <option key={name} value={name} />)}</datalist></label>
      <p className="help-text">Leave empty to move the habit to {DEFAULT_HABIT_LIST}.</p>
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>Save</button></div>
    </form>
  </FormDialog>;
}

export default HabitTracker;
