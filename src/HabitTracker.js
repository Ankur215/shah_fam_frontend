import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { API_URL, apiJson } from './api';
import FormDialog from './FormDialog';
import { localDateString as localDate } from './dates';
import {
  SCHEDULE_OPTIONS,
  WEEKDAYS,
  addDays,
  dayStatus,
  heatmapWeeks,
  describeSchedule,
  formatHabitDay,
  formatReminderTime,
  habitStreaks,
  isHabitDue,
  parseLocalDate,
  recentCompletionRate,
  vacationOn,
  weekdayOf,
} from './habits';
import ShareDialog, { habitGroupShareApi } from './Sharing';
import UndoToast from './UndoToast';
import usePersistentState from './persistentState';
import { describeHabitQuickAdd, parseHabitText } from './quickAdd';
import './HabitTracker.css';

const HABITS_ENDPOINT = `${API_URL}/api/habits`;
const VACATIONS_ENDPOINT = `${API_URL}/api/habit-vacations`;
const HABIT_LISTS_ENDPOINT = `${API_URL}/api/habit-lists`;
const STATUS_LABELS = { done: 'Done', missed: 'Missed', vacation: 'Vacation', open: 'Open today', off: 'Not due' };
const FORMAT_RANGE = { month: 'short', day: 'numeric', year: 'numeric' };
const WEEKDAY_HEADINGS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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
  const done = (habit) => habit.completed_dates.includes(day);
  return [...habits].sort((first, second) => Number(done(first)) - Number(done(second)));
}

function streakText(habit, today) {
  const { current, longest } = habitStreaks(habit, today);
  if (!current && !longest) return 'No streak yet';
  return `${current} day streak · best ${longest}`;
}

function HabitTracker({ view, onHabitsChange }) {
  const [habits, setHabits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null);
  const [formError, setFormError] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [vacations, setVacations] = useState([]);
  const [sharing, setSharing] = useState(null);
  const [vacationEditor, setVacationEditor] = useState(null); // {} for new, or the vacation being edited
  const [calendarHabitId, setCalendarHabitId] = useState(null);
  const isListKey = (value) => typeof value === 'string';
  const [groupTab, setGroupTab] = usePersistentState('habits.todayList', '__all__', isListKey);
  const [selectedGroupKey, setSelectedGroupKey] = usePersistentState('habits.selectedList', null,
    (value) => value === null || isListKey(value));
  const [showGroupDetail, setShowGroupDetail] = useState(false);
  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitSchedule, setNewHabitSchedule] = useState('daily');
  // Shared by Today and All Habits: hiding completed habits in one hides them in both.
  const [showCompletedHabits, setShowCompletedHabits] = usePersistentState('habits.showCompleted', true,
    (value) => typeof value === 'boolean');
  const [groupSharing, setGroupSharing] = useState(null);
  const newHabitInput = useRef(null);
  const [groupDialog, setGroupDialog] = useState(null);
  // Your saved habit lists ([{ id, name }]); Personal is built in and not listed.
  const [ownLists, setOwnLists] = useState([]);
  const [listDialog, setListDialog] = useState(null); // {} for a new list, or the list being renamed
  const [listError, setListError] = useState('');
  const [undo, setUndo] = useState(null);
  const undoCounter = useRef(0);
  const [selectedDate, setSelectedDate] = useState(() => localDate());
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  const habitsRef = useRef(habits);
  const notifiedRef = useRef(new Set());
  const vacationsRef = useRef([]);
  habitsRef.current = habits;
  vacationsRef.current = vacations;

  const today = localDate();
  // Manual order (sort_order); new habits get the lowest value, so they start at the top.
  const activeHabits = habits.filter((habit) => !habit.is_archived)
    .sort((first, second) => (first.sort_order ?? 0) - (second.sort_order ?? 0));
  const groupNames = [...new Set([DEFAULT_HABIT_LIST, ...ownLists.map((list) => list.name), ...activeHabits.map(habitListName)])]
    .sort((a, b) => (b === DEFAULT_HABIT_LIST) - (a === DEFAULT_HABIT_LIST) || a.localeCompare(b));
  const habitsInList = (name) => activeHabits.filter((habit) => habitListName(habit) === name);
  const groupTabs = [
    { key: '__all__', label: 'All', habits: activeHabits },
    ...groupNames.map((name) => ({ key: name, label: name, habits: habitsInList(name) }))
      .filter((tab) => tab.habits.length),
  ];
  // A list's tab disappears once it has no habits; fall back to All.
  const activeGroupTab = groupTabs.find((tab) => tab.key === groupTab) || groupTabs[0];
  const groupedHabits = activeGroupTab.habits;
  const archivedHabits = habits.filter((habit) => habit.is_archived);
  const detailHabit = habits.find((habit) => habit.id === detailId) || null;

  const loadHabits = useCallback(async () => {
    try {
      const [nextHabits, nextVacations] = await Promise.all([
        apiJson(HABITS_ENDPOINT),
        apiJson(VACATIONS_ENDPOINT),
      ]);
      // Saved lists are extra: if they cannot load, habits still show in their lists.
      const nextLists = await apiJson(HABIT_LISTS_ENDPOINT).catch(() => null);
      if (Array.isArray(nextLists)) setOwnLists(nextLists);
      setHabits(nextHabits);
      setVacations(nextVacations);
      setLoadError('');
    } catch (err) {
      setLoadError(`Could not load habits: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHabits();
  }, [loadHabits]);

  // Lets the parent keep its "habits left today" tab count in step with changes here.
  useEffect(() => {
    if (!loading) onHabitsChange?.(habits);
  }, [habits, loading, onHabitsChange]);

  function offerUndo(message, action) {
    setUndo({ id: ++undoCounter.current, message, action });
  }

  // Reminders fire while the app is open. They are skipped on vacation days.
  // The check runs when data changes and every 30 seconds, so every minute is
  // covered at least once.
  const checkReminders = useCallback(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const now = new Date();
    const day = localDate(now);
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (vacationOn(vacationsRef.current, day)) return;
    habitsRef.current.forEach((habit) => {
        if (habit.is_archived || habit.reminder_time !== time) return;
        if (!isHabitDue(habit, day) || habit.completed_dates.includes(day)) return;
        const key = `${habit.id}-${day}-${time}`;
        if (notifiedRef.current.has(key)) return;
        notifiedRef.current.add(key);
        new Notification(habit.name, { body: 'Time for your habit.', tag: key });
      });
  }, []);

  useEffect(() => {
    checkReminders();
  }, [habits, vacations, checkReminders]);

  useEffect(() => {
    const timer = setInterval(checkReminders, 30000);
    return () => clearInterval(timer);
  }, [checkReminders]);

  // One tap updates the screen immediately, then saves. If saving fails the
  // list is reloaded so the screen matches the server again.
  function setCompletion(habit, day, completed) {
    setError('');
    setHabits((current) => current.map((item) => (item.id !== habit.id ? item : {
      ...item,
      completed_dates: completed
        ? [...item.completed_dates.filter((date) => date !== day), day].sort()
        : item.completed_dates.filter((date) => date !== day),
    })));
    apiJson(`${HABITS_ENDPOINT}/${habit.id}/completions/${day}`, {
      method: 'PUT',
      body: JSON.stringify({ completed }),
    }).catch((err) => {
      setError(`Could not update ${habit.name}. ${err.message}`);
      loadHabits();
    });
  }

  function toggleCompletion(habit, day) {
    const completed = !habit.completed_dates.includes(day);
    setCompletion(habit, day, completed);
    // Checking off today's habit can hide or move it, so offer Undo.
    if (completed && day === today) {
      offerUndo(`Marked “${habit.name}” done.`, () => setCompletion(habit, day, false));
    }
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
    if (!window.confirm(`Delete the list “${list.name}”? Its habits move to ${DEFAULT_HABIT_LIST}.`)) return;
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

  // Enter on the "New habit" line: a daily habit in the current list. The full
  // editor is still available for schedules and reminders.
  // "Walk every Mon Wed at 7am" adds "Walk" on Mondays and Wednesdays with a 07:00 reminder.
  const quickAdd = parseHabitText(newHabitName);
  const quickAddPreview = newHabitName.trim() ? describeHabitQuickAdd(quickAdd) : '';

  async function quickAddHabit(groupKey) {
    const { name, ...schedule } = quickAdd;
    if (!name || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiJson(HABITS_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({
          name, group_name: groupKey,
          ...NEW_HABIT_SCHEDULES[newHabitSchedule].schedule(today), start_date: today, ...schedule,
        }),
      });
      setNewHabitName('');
      await loadHabits();
    } catch (err) {
      setError(`Could not add habit. ${err.message}`);
    } finally {
      setBusy(false);
      newHabitInput.current?.focus();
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

  async function archiveHabit(habit) {
    if (await changeHabit(habit, { is_archived: true })) {
      offerUndo(`Archived “${habit.name}”.`, () => changeHabit(habit, { is_archived: false }));
    }
  }

  async function deleteHabit(habit) {
    if (!window.confirm(`Delete "${habit.name}" and its completion history? This cannot be undone.`)) return;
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
    if (!window.confirm('Delete this vacation? Habit notifications will resume on those dates.')) return;
    setError('');
    try {
      await apiJson(`${VACATIONS_ENDPOINT}/${vacation.id}`, { method: 'DELETE' });
      await loadHabits();
    } catch (err) {
      setError(`Could not delete vacation. ${err.message}`);
    }
  }

  async function enableReminders() {
    setNotificationPermission(await Notification.requestPermission());
  }

  function renderGroupTabs() {
    if (groupTabs.length <= 2) return null;
    return <nav className="nr-note-tabs habit-group-tabs" aria-label="Habit lists">
      {groupTabs.map((tab) => <button type="button" key={tab.key} aria-pressed={activeGroupTab.key === tab.key}
        aria-label={`${tab.label}, ${tab.habits.length} ${tab.habits.length === 1 ? 'habit' : 'habits'}`}
        className={`nr-note-tab${activeGroupTab.key === tab.key ? ' nr-note-tab-active' : ''}`}
        onClick={() => setGroupTab(tab.key)}>
        <span className="nr-note-tab-name">{tab.label}</span>
        <span className="nr-note-tab-count" aria-hidden="true">{tab.habits.length}</span>
      </button>)}
    </nav>;
  }

  function renderHabitCard(habit, actions, progress = null) {
    return <article className="members-panel nr-section habit-item habit-card" key={habit.id}>
      <div className="habit-card-main">
        <h3>{habit.name}</h3>
        <span className="nr-help">{describeSchedule(habit)} · {habitListName(habit)}</span>
        <span className="nr-help">{streakText(habit, today)}{habit.reminder_time && ` · Reminder ${formatReminderTime(habit.reminder_time)}`}</span>
      </div>
      {progress}
      <div className="nr-actions">{actions}</div>
    </article>;
  }

  function renderHabitCheck(habit, day) {
    const done = habit.completed_dates.includes(day);
    return <button type="button" className={`habit-check${done ? ' habit-check-done' : ''}`}
      aria-pressed={done} aria-label={`${done ? 'Undo' : 'Complete'} ${habit.name} for ${formatHabitDay(day, { weekday: 'long', month: 'short', day: 'numeric' })}`}
      disabled={day > today || busy}
      onClick={() => toggleCompletion(habit, day)}>{done ? '✓' : ''}</button>;
  }

  function renderCompletedToggle(completedCount) {
    return <button type="button" aria-pressed={!showCompletedHabits}
      onClick={() => setShowCompletedHabits(!showCompletedHabits)}>
      {showCompletedHabits ? 'Hide' : 'Show'} completed ({completedCount})
    </button>;
  }

  function renderToday() {
    const vacation = vacationOn(vacations, today);
    const due = groupedHabits.filter((habit) => isHabitDue(habit, today));
    const doneCount = due.filter((habit) => habit.completed_dates.includes(today)).length;
    const percent = due.length ? Math.round((doneCount / due.length) * 100) : 0;
    const shownDue = completedLast(
      showCompletedHabits ? due : due.filter((habit) => !habit.completed_dates.includes(today)), today
    );
    return <section className="members-panel nr-section" aria-labelledby="habit-today-heading">
      <div className="panel-heading"><h2 id="habit-today-heading">Today · {formatHabitDay(today)}</h2>
        <span className="member-count">{doneCount} of {due.length}</span></div>
      {renderGroupTabs()}
      {vacation && <p className="habit-vacation-note" role="status">
        You are on vacation, enjoy! Habit notifications are paused until {formatHabitDay(vacation.end_date, FORMAT_RANGE)}.
      </p>}
      {due.length > 0 && <div className="habit-progress">
        <p className="nr-help">{doneCount === due.length ? 'All habits done for today.' : `${due.length - doneCount} left to do today.`}</p>
        <div className="habit-progress-bar" role="progressbar" aria-label="Today's habit progress"
          aria-valuemin={0} aria-valuemax={due.length} aria-valuenow={doneCount}
          aria-valuetext={`${doneCount} of ${due.length} habits done`}>
          <span style={{ width: `${percent}%` }} />
        </div>
        {doneCount > 0 && <div className="nr-actions">{renderCompletedToggle(doneCount)}</div>}
      </div>}
      {due.length === 0
        ? <p className="nr-empty">{groupedHabits.length ? 'No habits are due today.' : 'No habits yet. Add one to start tracking.'}</p>
        : shownDue.length === 0
          ? <p className="nr-empty">All done for today. Completed habits are hidden.</p>
          : <div className="nr-list">{shownDue.map((habit) => {
          const done = habit.completed_dates.includes(today);
          return <article className={`members-panel nr-section habit-item habit-row${done ? ' habit-row-done' : ''}${vacation ? ' habit-row-vacation' : ''}`} key={habit.id}>
            <div className="habit-row-main">
              {renderHabitCheck(habit, today)}
              <div>
                <h3>{habit.name}</h3>
                {vacation && <span className="habit-vacation-tag">Vacation, enjoy!</span>}
                <span className="nr-help">{streakText(habit, today)}{habit.reminder_time && ` · Reminder ${formatReminderTime(habit.reminder_time)}`}</span>
              </div>
            </div>
            <div className="nr-actions"><button type="button" onClick={() => setDetailId(habit.id)}>Details</button></div>
          </article>;
        })}</div>}
      {due.length > 0 && groupedHabits.length > due.length && <p className="nr-help">
        {groupedHabits.length - due.length} more not due today.
      </p>}
    </section>;
  }

  function renderHabitFocus(habit) {
    const rate = recentCompletionRate(habit, today, 30);
    const percent = rate.due ? Math.round((rate.done / rate.due) * 100) : 0;
    const { current, longest } = habitStreaks(habit, today);
    const weeks = heatmapWeeks(habit, today, vacations);
    return <article className="members-panel habit-focus" aria-label={`${habit.name} progress`}>
      <header className="habit-focus-top">
        <div className="habit-focus-title">
          <span className="habit-focus-eyebrow">{describeSchedule(habit)}</span>
          <h3>{habit.name}</h3>
          {habit.description && <p className="nr-help">{habit.description}</p>}
        </div>
        <div className="habit-ring" role="progressbar" aria-label={`${habit.name}, last 30 days`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
          aria-valuetext={`${rate.done} of ${rate.due} due days done in the last 30 days`}
          style={{ background: `conic-gradient(var(--family-primary) ${percent * 3.6}deg, var(--family-tint) 0deg)` }}>
          <span>{percent}%</span>
        </div>
      </header>
      <div className="habit-stat-grid">
        <div className="habit-stat"><span>Current streak</span><strong>{current}</strong><small>{current === 1 ? 'day' : 'days'}</small></div>
        <div className="habit-stat"><span>Best streak</span><strong>{longest}</strong><small>{longest === 1 ? 'day' : 'days'}</small></div>
        <div className="habit-stat"><span>Last 30 days</span><strong>{rate.done}/{rate.due}</strong><small>due days done</small></div>
      </div>
      <div className="habit-heatmap-wrap">
        <div className="habit-heatmap-head">
          <h4>Last 12 weeks</h4>
          <div className="habit-legend nr-help">
            <span><i className="habit-dot habit-dot-done" /> Done</span>
            <span><i className="habit-dot habit-dot-missed" /> Missed</span>
            <span><i className="habit-dot habit-dot-vacation" /> Vacation</span>
            <span><i className="habit-dot habit-dot-open" /> Today</span>
            <span><i className="habit-dot habit-dot-off" /> Not due</span>
          </div>
        </div>
        <div className="habit-heatmap">
          <div className="habit-heatmap-days" aria-hidden="true">
            {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((label, index) => <span key={index}>{label}</span>)}
          </div>
          {weeks.map((column, weekIndex) => <div className="habit-heatmap-week" key={weekIndex}>
            {column.map(({ day, status }, rowIndex) => <span key={rowIndex}
              className={`habit-heatmap-cell habit-dot-${status}`}
              title={day ? `${formatHabitDay(day, { weekday: 'short', month: 'short', day: 'numeric' })}: ${STATUS_LABELS[status]}` : undefined} />)}
          </div>)}
        </div>
      </div>
    </article>;
  }

  // All Habits works like reminder lists: one row per list on the left, the
  // selected list's habits as entries on the right. Personal is always listed.
  function renderAll() {
    const groups = groupNames.map((name) => ({
      key: name, label: name, habits: completedLast(habitsInList(name), today),
    }));
    // Start on the first list that has habits, so an empty Personal list isn't shown by default.
    const selectedGroup = groups.find((group) => group.key === selectedGroupKey)
      || groups.find((group) => group.habits.length) || groups[0];
    // Rename and Delete are offered for your own saved lists (not Personal or lists shared with you).
    const selectedOwnList = ownLists.find((list) => list.name === selectedGroup.label) || null;
    const doneToday = (habit) => habit.completed_dates.includes(today);
    const completedCount = selectedGroup ? selectedGroup.habits.filter(doneToday).length : 0;
    const shownHabits = !selectedGroup ? [] : showCompletedHabits
      ? selectedGroup.habits : selectedGroup.habits.filter((habit) => !doneToday(habit));
    return <div className={`nr-note-workspace${showGroupDetail ? ' nr-note-detail-open' : ''}`}>
      <aside className="nr-note-sidebar" aria-label="Habit lists">
        <div className="nr-note-sidebar-heading"><h2>Lists</h2>
          <span>{groups.length} {groups.length === 1 ? 'list' : 'lists'}</span></div>
        <section className="nr-note-list-group">
          {groups.map((group) => {
            const due = group.habits.filter((habit) => isHabitDue(habit, today));
            const done = due.filter((habit) => habit.completed_dates.includes(today)).length;
            return <div key={group.key} className="nr-note-list-entry">
              <button type="button"
                className={`nr-note-list-item${selectedGroup?.key === group.key ? ' nr-note-list-selected' : ''}`}
                aria-current={selectedGroup?.key === group.key ? 'true' : undefined}
                onClick={() => { setSelectedGroupKey(group.key); setShowGroupDetail(true); }}>
                <strong>{group.label}</strong>
                <span>{group.habits.length} {group.habits.length === 1 ? 'habit' : 'habits'} · {done} of {due.length} done today</span>
              </button>
            </div>;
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
                <button type="button" disabled={busy} onClick={() => setGroupSharing(selectedGroup.label)}>Share</button>}
              {selectedOwnList && <button type="button" disabled={busy}
                aria-label={`Delete list ${selectedOwnList.name}`} onClick={() => deleteList(selectedOwnList)}>Delete</button>}
              {completedCount > 0 && renderCompletedToggle(completedCount)}
            </div>
          </div>
          <ul className="nr-lines habit-lines" aria-label={`${selectedGroup.label} habits`}>
            {shownHabits.map((habit, index) => {
              const dueToday = isHabitDue(habit, today);
              const done = habit.completed_dates.includes(today);
              // ↑/↓ swap with the visible neighbour when both can be edited and both
              // are done (or not done) today, since done habits stay last.
              const neighbour = (offset) => {
                const other = shownHabits[index + offset];
                return other && other.access !== 'view' && habit.access !== 'view'
                  && other.completed_dates.includes(today) === done ? other : null;
              };
              const above = neighbour(-1);
              const below = neighbour(1);
              return <HabitLine key={habit.id} habit={habit} done={done}
                disabled={habit.access === 'view'}
                check={dueToday
                  ? renderHabitCheck(habit, today)
                  : <span className="nr-check nr-check-placeholder habit-not-due" title="Not due today" aria-hidden="true" />}
                meta={`${describeSchedule(habit)} · ${streakText(habit, today)}${dueToday ? '' : ' · not due today'}`}
                onRename={(name) => changeHabit(habit, { name })}
                onDetails={() => setDetailId(habit.id)}
                busy={busy}
                onMove={() => setGroupDialog(habit)}
                onMoveUp={above ? () => reorderHabits([habit.id, above.id]) : null}
                onMoveDown={below ? () => reorderHabits([below.id, habit.id]) : null}
                onArchive={() => archiveHabit(habit)}
                onEnter={() => newHabitInput.current?.focus()} />;
            })}
            <li className="nr-line nr-line-new">
              <span className="nr-check nr-check-placeholder habit-not-due" aria-hidden="true" />
              <div className="nr-line-body">
                <input ref={newHabitInput} className="nr-line-text" aria-label="New habit"
                  placeholder="New habit (try “every Mon Wed at 7am”)"
                  aria-describedby={quickAddPreview ? 'habit-quick-add' : undefined}
                  maxLength={100} value={newHabitName} onChange={(event) => setNewHabitName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      quickAddHabit(selectedGroup.key);
                    }
                  }} />
                {quickAddPreview && <small id="habit-quick-add" className="nr-line-meta">{quickAddPreview}</small>}
              </div>
              <select className="habit-new-schedule" aria-label="Repeats for new habit" value={newHabitSchedule}
                onChange={(event) => setNewHabitSchedule(event.target.value)}>
                {Object.entries(NEW_HABIT_SCHEDULES).map(([value, option]) => <option key={value} value={value}>
                  {typeof option.label === 'function' ? option.label(today) : option.label}
                </option>)}
              </select>
            </li>
          </ul>
        </> : <p className="nr-note-detail-empty">Choose a list to see its habits.</p>}
      </section>
    </div>;
  }

  function renderArchived() {
    return <section className="members-panel nr-section" aria-labelledby="habit-archived-heading">
      <div className="panel-heading"><h2 id="habit-archived-heading">Archived habits</h2>
        <span className="member-count">{archivedHabits.length}</span></div>
      <p className="nr-help">Archived habits keep their history and stop appearing in Today.</p>
      {archivedHabits.length === 0
        ? <p className="nr-empty">No archived habits.</p>
        : <div className="nr-list">{archivedHabits.map((habit) => renderHabitCard(habit, <>
          <button type="button" onClick={() => changeHabit(habit, { is_archived: false })}>Restore</button>
          <button type="button" onClick={() => deleteHabit(habit)}>Delete permanently</button>
        </>))}</div>}
    </section>;
  }

  function renderVacations() {
    return <section className="members-panel nr-section" aria-labelledby="habit-vacation-heading">
      <div className="panel-heading"><h2 id="habit-vacation-heading">Vacations</h2>
        <button type="button" className="primary-button" disabled={busy}
          onClick={() => { setFormError(''); setVacationEditor({}); }}>+ Add vacation</button></div>
      <p className="nr-help">Habit notifications are skipped for every day of a vacation.</p>
      {vacations.length === 0
        ? <p className="nr-empty">No vacations planned.</p>
        : <div className="nr-list">{vacations.map((vacation) => <article className="members-panel nr-section habit-item" key={vacation.id}>
          <div className="habit-card-main">
            <h3>{formatHabitDay(vacation.start_date, FORMAT_RANGE)} – {formatHabitDay(vacation.end_date, FORMAT_RANGE)}</h3>
          </div>
          <div className="nr-actions">
            <button type="button" disabled={busy} onClick={() => { setFormError(''); setVacationEditor(vacation); }}>Edit</button>
            <button type="button" disabled={busy} onClick={() => deleteVacation(vacation)}>Delete</button>
          </div>
        </article>)}</div>}
    </section>;
  }

  function renderCalendar() {
    const focusHabit = activeHabits.find((habit) => habit.id === calendarHabitId) || null;
    const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const selectedDue = activeHabits.filter((habit) => isHabitDue(habit, selectedDate)
      && (!focusHabit || habit.id === focusHabit.id));
    return <>
      <nav className="habit-tabs" aria-label="Calendar habit tabs">
        <button type="button" aria-pressed={!focusHabit} className={!focusHabit ? 'habit-tab habit-tab-active' : 'habit-tab'}
          onClick={() => setCalendarHabitId(null)}>All habits</button>
        {activeHabits.map((habit) => <button type="button" key={habit.id} aria-pressed={focusHabit?.id === habit.id}
          className={focusHabit?.id === habit.id ? 'habit-tab habit-tab-active' : 'habit-tab'}
          onClick={() => setCalendarHabitId(habit.id)}>{habit.name}</button>)}
      </nav>
      {focusHabit && renderHabitFocus(focusHabit)}
      <div className="nr-calendar-layout">
        <section className="members-panel nr-calendar">
          <div className="nr-calendar-header">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button>
            <h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
            <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button>
          </div>
          <div className="nr-calendar-grid">
            {WEEKDAY_HEADINGS.map((day) => <span className="nr-weekday" key={day}>{day}</span>)}
            {Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const day = localDate(new Date(month.getFullYear(), month.getMonth(), index + 1));
              const dayLabel = formatHabitDay(day, { weekday: 'long', month: 'short', day: 'numeric' });
              if (focusHabit) {
                const status = dayStatus(focusHabit, day, today, vacations);
                return <button type="button" key={day} aria-pressed={selectedDate === day}
                  className={`habit-cal-day habit-day-${status}${selectedDate === day ? ' nr-date-selected' : ''}`}
                  aria-label={`${dayLabel}: ${STATUS_LABELS[status]}`}
                  onClick={() => setSelectedDate(day)}>
                  <span>{index + 1}</span>
                </button>;
              }
              const due = activeHabits.filter((habit) => isHabitDue(habit, day));
              const done = due.filter((habit) => habit.completed_dates.includes(day)).length;
              return <button type="button" key={day} aria-pressed={selectedDate === day}
                className={`${selectedDate === day ? 'nr-date-selected' : ''}${vacationOn(vacations, day) ? ' habit-day-vacation' : ''}`}
                aria-label={`${dayLabel}${due.length ? `, ${done} of ${due.length} habits done` : ''}`}
                onClick={() => setSelectedDate(day)}>
                <span>{index + 1}</span>
                {due.length > 0 && <small>{done}/{due.length}</small>}
              </button>;
            })}
          </div>
        </section>
        <section className="members-panel nr-section">
          <div className="panel-heading"><h2>{formatHabitDay(selectedDate)}</h2></div>
          <p className="nr-help">{selectedDate > today
            ? 'Future days cannot be completed yet.'
            : 'Tap a habit to mark it done or undo it. Past records can be edited.'}</p>
          {selectedDue.length === 0
            ? <p className="nr-empty">No habits were due on this date.</p>
            : <div className="nr-list">{selectedDue.map((habit) => {
              const done = habit.completed_dates.includes(selectedDate);
              const dayVacation = vacationOn(vacations, selectedDate);
              return <article className={`members-panel nr-section habit-item habit-row${done ? ' habit-row-done' : ''}${dayVacation ? ' habit-row-vacation' : ''}`} key={habit.id}>
                <div className="habit-row-main">
                  {renderHabitCheck(habit, selectedDate)}
                  <div><h3>{habit.name}</h3>
                    {dayVacation
                      ? <span className="habit-vacation-tag">Vacation, enjoy!</span>
                      : <span className="nr-help">{done ? 'Completed' : 'Not completed'}</span>}</div>
                </div>
              </article>;
            })}</div>}
        </section>
      </div>
      {renderVacations()}
    </>;
  }

  let content;
  if (view === 'Today') content = renderToday();
  else if (view === 'Habit Calendar') content = renderCalendar();
  else if (view === 'Archived') content = renderArchived();
  else content = renderAll();

  if (loading) return <p className="nr-empty">Loading habits...</p>;

  return <div className="habit-tracker">
    {loadError && <div className="nr-load-error" role="alert">
      <span>{loadError}</span>
      <button type="button" className="secondary-button" onClick={() => { setLoading(true); loadHabits(); }}>Retry loading</button>
    </div>}
    <div className="habit-toolbar">
      <div className="habit-toolbar-reminders">
        {notificationPermission === 'default' && <button type="button" className="secondary-button" onClick={enableReminders}>Turn on habit reminders</button>}
        {notificationPermission === 'denied' && <span className="nr-help">Browser notifications are blocked for reminders.</span>}
      </div>
      {view === 'All Habits' && <button type="button" className="primary-button" disabled={busy}
        onClick={() => { setListError(''); setListDialog({}); }}>+ New List</button>}
    </div>
    {error && <p className="nr-error" role="alert">{error}</p>}
    {content}
    {detailHabit && <HabitDetail habit={detailHabit} today={today} busy={busy}
      onToggle={(day) => toggleCompletion(detailHabit, day)}
      onEdit={() => { setDetailId(null); setFormError(''); setEditor(detailHabit); }}
      onArchive={() => {
        setDetailId(null);
        if (detailHabit.is_archived) changeHabit(detailHabit, { is_archived: false });
        else archiveHabit(detailHabit);
      }}
      onDelete={() => deleteHabit(detailHabit)}
      onShare={() => { setDetailId(null); setSharing({ module: 'habit', itemType: 'item', item: detailHabit, title: `Share ${detailHabit.name}` }); }}
      onClose={() => setDetailId(null)} />}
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
  </div>;
}

function VacationEditor({ vacation, today, busy, error, onSave, onClose }) {
  const isNew = !vacation.id;
  const [startDate, setStartDate] = useState(vacation.start_date || today);
  const [endDate, setEndDate] = useState(vacation.end_date || addDays(today, 6));
  const [localError, setLocalError] = useState('');

  function submit(event) {
    event.preventDefault();
    if (endDate < startDate) {
      setLocalError('The end date cannot be before the start date.');
      return;
    }
    setLocalError('');
    onSave(vacation.id, { start_date: startDate, end_date: endDate });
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
      <p className="nr-help">Both dates are included in the vacation.</p>
      {(localError || error) && <p className="nr-error" role="alert">{localError || error}</p>}
      <div className="nr-form-footer">
        <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>{isNew ? 'Save Vacation' : 'Save changes'}</button>
      </div>
    </form>
  </FormDialog>;
}

// One habit as an editable line, like a reminder. Enter or leaving the line
// saves the name (Enter then moves to the new-habit line); Escape restores it.
function HabitLine({
  habit, done, disabled, busy, check, meta, onRename, onDetails, onMove, onMoveUp, onMoveDown, onArchive, onEnter,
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
    <div className="nr-line-body">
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
      {!disabled && <button type="button" aria-label={`Archive ${habit.name}`}
        title="Archive (restore it from Archived)" disabled={busy} onClick={onArchive}>×</button>}
    </div>
  </li>;
}

// The last 30 days of a habit; tapping a due day marks it done or missed.
function HabitHistory({ habit, today, busy, onToggle }) {
  const days = [];
  for (let offset = 0; offset < 30; offset += 1) {
    const day = addDays(today, -offset);
    if (day < habit.start_date) break;
    days.push(day);
  }
  return <>
    <h3 className="habit-history-title">Completion history</h3>
    <p className="nr-help">Tap a due day to mark it done or missed. Older records are visible in the calendar.</p>
    <ul className="habit-history">
      {days.map((day) => {
        const due = isHabitDue(habit, day);
        const done = habit.completed_dates.includes(day);
        return <li key={day}>
          <span>{formatHabitDay(day, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          {due
            ? <button type="button" aria-pressed={done} onClick={() => onToggle(day)} disabled={busy}>{done ? 'Done' : 'Missed'}</button>
            : <span className="nr-help">Not due</span>}
        </li>;
      })}
    </ul>
  </>;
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
      {(localError || error) && <p className="nr-error" role="alert">{localError || error}</p>}
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>{renaming ? 'Save' : 'Create list'}</button></div>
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
      <label>List <span className="nr-help">(type a new name or choose an existing list)</span>
        <input list={listId} maxLength={100} value={value} onChange={(event) => setValue(event.target.value)} />
        <datalist id={listId}>{groupNames.map((name) => <option key={name} value={name} />)}</datalist></label>
      <p className="nr-help">Leave empty to move the habit to {DEFAULT_HABIT_LIST}.</p>
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>Save</button></div>
    </form>
  </FormDialog>;
}

function HabitDetail({ habit, today, busy, onToggle, onEdit, onArchive, onDelete, onShare, onClose }) {
  const streaks = habitStreaks(habit, today);
  const rate = recentCompletionRate(habit, today);
  return <FormDialog title={habit.name} description={describeSchedule(habit)} onClose={onClose} isBusy={busy}>
    <div className="habit-detail">
      <dl className="habit-stats">
        <div><dt>Current streak</dt><dd>{streaks.current} {streaks.current === 1 ? 'day' : 'days'}</dd></div>
        <div><dt>Longest streak</dt><dd>{streaks.longest} {streaks.longest === 1 ? 'day' : 'days'}</dd></div>
        <div><dt>Last 30 days</dt><dd>{rate.done} of {rate.due} due</dd></div>
      </dl>
      {habit.description && <p className="nr-help">{habit.description}</p>}
      {habit.reminder_time && <p className="nr-help">Reminder at {formatReminderTime(habit.reminder_time)}</p>}
      <HabitHistory habit={habit} today={today} busy={busy} onToggle={onToggle} />
      <div className="nr-form-footer habit-detail-actions">
        <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onArchive}>
          {habit.is_archived ? 'Restore' : 'Archive'}
        </button>
        {habit.is_owner && <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onShare}>Share</button>}
        {habit.is_owner && <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onDelete}>Delete</button>}
        <button type="button" className="nr-button nr-button-primary" disabled={busy} onClick={onEdit}>Edit habit</button>
      </div>
    </div>
  </FormDialog>;
}

function HabitEditor({ habit, today, busy, error, groupNames, onSave, onClose }) {
  const isNew = !habit.id;
  const [name, setName] = useState(habit.name || '');
  const [description, setDescription] = useState(habit.description || '');
  const [groupName, setGroupName] = useState(habitListName(habit));
  const groupListId = useId();
  const [scheduleType, setScheduleType] = useState(habit.schedule_type || 'daily');
  const [days, setDays] = useState(habit.schedule_days || []);
  const [reminderTime, setReminderTime] = useState(habit.reminder_time || '');
  const [startDate, setStartDate] = useState(habit.start_date || today);
  const [localError, setLocalError] = useState('');

  function chooseSchedule(nextType) {
    setScheduleType(nextType);
    if (nextType === 'daily') return;
    if (nextType === 'weekly') {
      setDays((current) => (current.length ? current.slice(0, 1) : [weekdayOf(today)]));
    } else if (!days.length) {
      setDays([weekdayOf(today)]);
    }
  }

  function toggleDay(value) {
    setDays((current) => {
      if (scheduleType === 'weekly') return [value];
      return current.includes(value)
        ? current.filter((day) => day !== value)
        : [...current, value].sort((first, second) => first - second);
    });
  }

  function submit(event) {
    event.preventDefault();
    if (!name.trim()) {
      setLocalError('Enter a habit name.');
      return;
    }
    if (scheduleType !== 'daily' && !days.length) {
      setLocalError(scheduleType === 'weekly' ? 'Choose a day of the week.' : 'Choose at least one day of the week.');
      return;
    }
    setLocalError('');
    onSave(habit.id, {
      name: name.trim(),
      description: description.trim(),
      group_name: groupName.trim() || DEFAULT_HABIT_LIST,
      schedule_type: scheduleType,
      schedule_days: scheduleType === 'daily' ? [] : days,
      reminder_time: reminderTime || null,
      ...(isNew ? { start_date: startDate } : {}),
    });
  }

  return <FormDialog title={isNew ? 'New habit' : 'Edit habit'}
    description="Choose when it is due and whether it should remind you." onClose={onClose} isBusy={busy}>
    <form className="nr-form habit-form" onSubmit={submit}>
      <label>Name<input placeholder="e.g. Drink water" required maxLength={100} value={name}
        onChange={(event) => setName(event.target.value)} /></label>
      <label>List <span className="nr-help">(type a new name or choose one; empty means {DEFAULT_HABIT_LIST})</span>
        <input list={groupListId} maxLength={100} placeholder={DEFAULT_HABIT_LIST} value={groupName}
          onChange={(event) => setGroupName(event.target.value)} />
        <datalist id={groupListId}>{(groupNames || []).map((name) => <option key={name} value={name} />)}</datalist></label>
      <label>Notes <span className="nr-help">(optional)</span>
        <textarea rows="2" maxLength={500} placeholder="Add a note about this habit..." value={description}
          onChange={(event) => setDescription(event.target.value)} /></label>
      <label>Repeats<select value={scheduleType} onChange={(event) => chooseSchedule(event.target.value)}>
        {SCHEDULE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select></label>
      {scheduleType !== 'daily' && <fieldset className="habit-fieldset">
        <legend>{scheduleType === 'weekly' ? 'Day of the week' : 'Days of the week'}</legend>
        <div className="habit-day-chips">
          {WEEKDAYS.map((weekday) => <button type="button" key={weekday.value}
            className={days.includes(weekday.value) ? 'habit-day-chip habit-day-chip-active' : 'habit-day-chip'}
            aria-pressed={days.includes(weekday.value)} aria-label={weekday.long}
            onClick={() => toggleDay(weekday.value)}>{weekday.short}</button>)}
        </div>
      </fieldset>}
      <div className="nr-form-row">
        <label>Reminder <span className="nr-help">(optional)</span>
          <input type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></label>
        {isNew && <label>Start date
          <input type="date" max={today} required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>}
      </div>
      <p className="nr-help">Reminders show as a browser notification while Shah Family is open.</p>
      {(localError || error) && <p className="nr-error" role="alert">{localError || error}</p>}
      <div className="nr-form-footer">
        <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>Save Habit</button>
      </div>
    </form>
  </FormDialog>;
}

export default HabitTracker;
