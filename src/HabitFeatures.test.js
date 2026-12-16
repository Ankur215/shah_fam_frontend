// Today dashboard, measured goals, pauses, history, editor, and insights.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HabitTracker from './HabitTracker';
import { localDateString } from './dates';
import { addDays, formatHabitDay, weekdayOf } from './habits';

const today = localDateString();
const DAY = { weekday: 'long', month: 'short', day: 'numeric' };

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

function habit(overrides = {}) {
  return {
    id: 1, name: 'Read', description: '', group_name: 'Personal', schedule_type: 'daily', schedule_days: [],
    reminder_time: null, start_date: addDays(today, -20), is_archived: false, completed_dates: [], entries: [],
    goal_type: 'check', target_value: null, target_unit: null, pauses: [], schedule_history: [],
    is_owner: true, ...overrides,
  };
}

// An API stand-in that applies completion and habit updates like the server.
function fakeServer(habits, vacations = []) {
  const state = { habits: habits.map((item) => ({ ...item })) };
  global.fetch = jest.fn(async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    const completion = url.match(/^\/api\/habits\/(\d+)\/completions\/(.+)$/);
    if (completion) {
      const target = state.habits.find((item) => item.id === Number(completion[1]));
      const day = completion[2];
      const measured = target.goal_type !== 'check';
      const old = (target.entries || []).find((entry) => entry.date === day) || {};
      let done = target.completed_dates.includes(day);
      let value = old.value ?? null;
      const note = 'note' in body ? body.note || null : old.note ?? null;
      if ('value' in body) value = body.value || null;
      if ('completed' in body) {
        done = body.completed;
        if (measured && done && (value || 0) < target.target_value) value = target.target_value;
        if (measured && !done && !('value' in body)) value = null;
      } else if ('value' in body && measured) done = value >= target.target_value;
      target.completed_dates = [...target.completed_dates.filter((date) => date !== day), ...(done ? [day] : [])];
      target.entries = [...(target.entries || []).filter((entry) => entry.date !== day),
        ...(value !== null || note || !done ? [{ date: day, done, value, note }] : [])];
      return response({ habit_id: target.id, completed: done, date: day, done, value, note });
    }
    const habitMatch = url.match(/^\/api\/habits\/(\d+)$/);
    if (habitMatch && options.method === 'PUT') {
      const target = state.habits.find((item) => item.id === Number(habitMatch[1]));
      if (body.pause) target.pauses = [{ from: today, until: body.pause.until }];
      else if (body.resume) target.pauses = [];
      else Object.assign(target, body);
      return response({ id: target.id });
    }
    if (url === '/api/habits' && options.method === 'POST') {
      const id = Math.max(0, ...state.habits.map((item) => item.id)) + 1;
      state.habits.push({ ...habit(), ...body, id, completed_dates: [], entries: [] });
      return response({ id }, 201);
    }
    if (url === '/api/habits') return response(state.habits);
    if (url === '/api/habit-vacations') return response(vacations);
    return response([]);
  });
  return state;
}

function putBody(url) {
  const call = global.fetch.mock.calls.filter(([callUrl, options]) => callUrl === url && options?.method === 'PUT').at(-1);
  return call && JSON.parse(call[1].body);
}

afterEach(() => {
  jest.restoreAllMocks();
  delete global.fetch;
});

test('Today shows the day’s progress and completes a habit with one tap', async () => {
  fakeServer([habit({ id: 1, name: 'Read', completed_dates: [today] }), habit({ id: 2, name: 'Walk' })]);
  render(<HabitTracker view="Today" />);
  expect(await screen.findByRole('heading', { name: '1 of 2 habits done' })).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: "Today's habits" })).toHaveAttribute('aria-valuenow', '50');
  fireEvent.click(screen.getByRole('button', { name: `Complete Walk for ${formatHabitDay(today, DAY)}` }));
  expect(await screen.findByRole('heading', { name: 'All done for today 🎉' })).toBeInTheDocument();
  await waitFor(() => expect(putBody(`/api/habits/2/completions/${today}`)).toEqual({ completed: true }));
  expect(screen.getByText('Marked “Walk” done.')).toBeInTheDocument();
});

test('count habits record progress and complete at their target', async () => {
  fakeServer([habit({ id: 3, name: 'Water', goal_type: 'count', target_value: 3, target_unit: 'glasses',
    entries: [{ date: today, done: false, value: 1, note: null }] })]);
  render(<HabitTracker view="Today" />);
  const control = await screen.findByRole('group', { name: 'Water progress: 1 of 3 glasses' });
  fireEvent.click(within(control).getByRole('button', { name: 'More Water' }));
  await waitFor(() => expect(putBody(`/api/habits/3/completions/${today}`)).toEqual({ value: 2 }));
  expect(await screen.findByRole('group', { name: 'Water progress: 2 of 3 glasses' })).toBeInTheDocument();
  // Typing the amount works too; reaching the target completes it.
  const amount = screen.getByRole('spinbutton', { name: 'Water amount (glasses)' });
  fireEvent.change(amount, { target: { value: '3' } });
  fireEvent.blur(amount);
  await waitFor(() => expect(screen.getByRole('button', { name: `Undo Water for ${formatHabitDay(today, DAY)}` }))
    .toHaveAttribute('aria-pressed', 'true'));
  expect(screen.getByRole('heading', { name: 'All done for today 🎉' })).toBeInTheDocument();
});

test('categories filter the day; unscheduled and paused habits are not expected today', async () => {
  const notToday = (weekdayOf(today) + 1) % 7;
  const state = fakeServer([
    habit({ id: 1, name: 'Run', category: 'Fitness' }),
    habit({ id: 2, name: 'Read', category: 'Learning' }),
    habit({ id: 3, name: 'Yoga', schedule_type: 'weekly', schedule_days: [notToday] }),
    habit({ id: 4, name: 'Piano', pauses: [{ from: addDays(today, -1), until: null }] }),
  ]);
  render(<HabitTracker view="Today" />);
  const list = within(await screen.findByRole('region', { name: 'Today habits' }));
  expect(screen.getByRole('heading', { name: '0 of 2 habits done' })).toBeInTheDocument();
  expect(list.queryByText('Yoga')).not.toBeInTheDocument();
  expect(list.queryByText('Piano')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Fitness' }));
  expect(list.getByText('Run')).toBeInTheDocument();
  expect(list.queryByText('Read')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'All' }));

  const paused = within(screen.getByRole('region', { name: 'Paused habits' }));
  expect(paused.getByText('Paused until you resume it')).toBeInTheDocument();
  fireEvent.click(paused.getByRole('button', { name: 'Resume' }));
  await waitFor(() => expect(putBody('/api/habits/4')).toEqual({ resume: true }));
  await waitFor(() => expect(state.habits.find((item) => item.id === 4).pauses).toEqual([]));
  expect(await list.findByText('Piano')).toBeInTheDocument();
});

test('the week strip shows earlier days, which can be corrected, and future days cannot be completed', async () => {
  fakeServer([habit({ id: 1, name: 'Read', completed_dates: [addDays(today, -1)] })]);
  render(<HabitTracker view="Today" />);
  const week = within(await screen.findByRole('navigation', { name: 'Week' }));
  // Weeks start on Monday, so on a Monday yesterday is in the week before.
  const yesterdayLastWeek = weekdayOf(today) === 0;
  fireEvent.click(week.getByRole('button', { name: 'Previous week' }));
  if (!yesterdayLastWeek) fireEvent.click(week.getByRole('button', { name: 'Next week' }));
  fireEvent.click(week.getByRole('button', { name: new RegExp(`^${formatHabitDay(addDays(today, -1))}`) }));
  const yesterdayList = within(screen.getByRole('region', { name: `${formatHabitDay(addDays(today, -1))} habits` }));
  fireEvent.click(yesterdayList.getByRole('button', { name: `Undo Read for ${formatHabitDay(addDays(today, -1), DAY)}` }));
  await waitFor(() => expect(putBody(`/api/habits/1/completions/${addDays(today, -1)}`)).toEqual({ completed: false }));

  if (yesterdayLastWeek) fireEvent.click(week.getByRole('button', { name: 'Next week' }));
  fireEvent.click(week.getByRole('button', { name: 'Next week' }));
  const nextWeekDay = addDays(today, 7);
  fireEvent.click(week.getByRole('button', { name: new RegExp(`^${formatHabitDay(nextWeekDay)}`) }));
  expect(screen.getByText(/Coming up/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: `Complete Read for ${formatHabitDay(nextWeekDay, DAY)}` })).toBeDisabled();
});

test('habit details: history calendar, a note for a past day, and pausing', async () => {
  fakeServer([habit({ id: 5, name: 'Journal', completed_dates: [addDays(today, -2), addDays(today, -1)] })]);
  render(<HabitTracker view="Today" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Journal' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Journal' }));
  expect(dialog.getByText('Longest streak').nextSibling).toHaveTextContent('2');
  const yesterday = addDays(today, -1);
  fireEvent.click(dialog.getByRole('button', { name: new RegExp(`^${formatHabitDay(yesterday)}: Done`) }));
  const record = within(dialog.getByRole('group', { name: `Record for ${formatHabitDay(yesterday)}` }));
  fireEvent.change(record.getByLabelText(/Note for this day/), { target: { value: 'Wrote two pages' } });
  fireEvent.click(record.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(putBody(`/api/habits/5/completions/${yesterday}`)).toEqual({ note: 'Wrote two pages' }));
  expect(await dialog.findByRole('button', { name: new RegExp(`^${formatHabitDay(yesterday)}: Done, has a note`) })).toBeInTheDocument();
  // Future days cannot be selected.
  dialog.queryAllByRole('button', { name: /: Coming up$/ }).forEach((button) => expect(button).toBeDisabled());

  fireEvent.click(dialog.getByRole('button', { name: 'Pause…' }));
  const pause = within(screen.getByRole('dialog', { name: 'Pause Journal' }));
  fireEvent.click(pause.getByLabelText('Until I resume it'));
  fireEvent.click(pause.getByRole('button', { name: 'Pause habit' }));
  await waitFor(() => expect(putBody('/api/habits/5')).toEqual({ pause: { until: null } }));
  expect(await screen.findByText('Paused “Journal”.')).toBeInTheDocument();
});

test('habit details show a whole year at a glance and open a month from it', async () => {
  const start = `${today.slice(0, 4)}-01-01`;
  fakeServer([habit({ id: 5, name: 'Journal', start_date: start, completed_dates: [start] })]);
  render(<HabitTracker view="Today" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Journal' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Journal' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Year' }));
  const year = within(dialog.getByRole('region', { name: `Journal in ${today.slice(0, 4)}` }));
  // Every day from 1 January to today is scheduled; only the first was done.
  const due = Math.round((new Date(`${today}T00:00`) - new Date(`${start}T00:00`)) / 86400000) + 1;
  expect(year.getByText(new RegExp(`^1 of ${due} scheduled days done`))).toBeInTheDocument();
  expect(year.getByRole('button', { name: 'Previous year' })).toBeDisabled();
  expect(year.getByRole('button', { name: 'Next year' })).toBeDisabled();

  const january = new Date(2000, 0, 1).toLocaleDateString(undefined, { month: 'long' });
  fireEvent.click(year.getByRole('button', { name: `Open ${january} ${today.slice(0, 4)}` }));
  expect(dialog.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true');
  expect(dialog.getByRole('region', { name: `Journal in ${january} ${today.slice(0, 4)}` })).toBeInTheDocument();
});

test('Skip today excuses only today, keeps the streak, and can be undone', async () => {
  const state = fakeServer([
    habit({ id: 5, name: 'Journal', completed_dates: [addDays(today, -2), addDays(today, -1)] }),
    habit({ id: 6, name: 'Stretch', completed_dates: [today] }),
  ]);
  render(<HabitTracker view="Today" />);
  // A habit already done today has nothing to skip.
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Stretch' }));
  expect(within(screen.getByRole('dialog', { name: 'Stretch' })).queryByRole('button', { name: 'Skip today' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close form' }));

  fireEvent.click(screen.getByRole('button', { name: 'Details for Journal' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Journal' })).getByRole('button', { name: 'Skip today' }));
  await waitFor(() => expect(putBody('/api/habits/5')).toEqual({ pause: { until: today } }));
  expect(await screen.findByText('Skipped “Journal” today. Its streak is kept.')).toBeInTheDocument();
  const dialog = within(screen.getByRole('dialog', { name: 'Journal' }));
  expect(await dialog.findByText(/Skipped today\./)).toBeInTheDocument();
  expect(dialog.getByText('Current streak').nextSibling).toHaveTextContent('2');
  expect(dialog.queryByRole('button', { name: 'Skip today' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close form' }));

  const paused = within(screen.getByRole('region', { name: 'Paused habits' }));
  expect(paused.getByText('Skipped today')).toBeInTheDocument();
  fireEvent.click(paused.getByRole('button', { name: 'Undo skip' }));
  await waitFor(() => expect(state.habits.find((item) => item.id === 5).pauses).toEqual([]));
});

test('someone who can only view a habit cannot skip it', async () => {
  fakeServer([habit({ id: 7, name: 'Shared walk', access: 'view', is_owner: false })]);
  render(<HabitTracker view="Today" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Shared walk' }));
  expect(within(screen.getByRole('dialog', { name: 'Shared walk' })).queryByRole('button', { name: 'Skip today' }))
    .not.toBeInTheDocument();
});

test('the editor creates a quick habit and a measured habit on a custom schedule', async () => {
  fakeServer([]);
  render(<HabitTracker view="Today" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Create your first habit' }));
  let dialog = within(screen.getByRole('dialog', { name: 'New habit' }));
  fireEvent.change(dialog.getByLabelText('Name'), { target: { value: 'Stretch' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save Habit' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits', expect.objectContaining({ method: 'POST' })));
  const quick = JSON.parse(global.fetch.mock.calls.find(([url, options]) => url === '/api/habits' && options?.method === 'POST')[1].body);
  expect(quick).toEqual(expect.objectContaining({ name: 'Stretch', goal_type: 'check', schedule_type: 'daily', start_date: today }));

  fireEvent.click(await screen.findByRole('button', { name: 'Habit' }));
  dialog = within(screen.getByRole('dialog', { name: 'New habit' }));
  fireEvent.change(dialog.getByLabelText('Name'), { target: { value: 'Water' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Icon 💧' }));
  fireEvent.change(dialog.getByLabelText('Goal'), { target: { value: 'count' } });
  fireEvent.change(dialog.getByLabelText(/^Target/), { target: { value: '8' } });
  fireEvent.change(dialog.getByLabelText(/^Unit/), { target: { value: 'glasses' } });
  fireEvent.change(dialog.getByLabelText('Repeats'), { target: { value: 'interval' } });
  fireEvent.change(dialog.getByRole('spinbutton', { name: /Every/ }), { target: { value: '3' } });
  fireEvent.change(dialog.getByLabelText(/^Category/), { target: { value: 'Health' } });
  fireEvent.click(dialog.getByLabelText('blue'));
  fireEvent.click(dialog.getByRole('button', { name: 'Save Habit' }));
  await waitFor(() => expect(global.fetch.mock.calls.filter(([url, options]) => url === '/api/habits' && options?.method === 'POST')).toHaveLength(2));
  const measured = JSON.parse(global.fetch.mock.calls.filter(([url, options]) => url === '/api/habits' && options?.method === 'POST')[1][1].body);
  expect(measured).toEqual(expect.objectContaining({
    name: 'Water', icon: '💧', goal_type: 'count', target_value: 8, target_unit: 'glasses',
    schedule_type: 'interval', schedule_interval: 3, category: 'Health', color: 'blue',
  }));
});

test('the editor checks required schedule details', async () => {
  fakeServer([]);
  render(<HabitTracker view="Today" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Habit' }));
  const dialog = within(screen.getByRole('dialog', { name: 'New habit' }));
  fireEvent.change(dialog.getByLabelText('Name'), { target: { value: 'Bills' } });
  fireEvent.change(dialog.getByLabelText('Repeats'), { target: { value: 'monthly' } });
  // Today's day of the month is chosen by default; clearing it asks for one.
  fireEvent.click(dialog.getByRole('button', { name: `Day ${Number(today.slice(8))}` }));
  fireEvent.click(dialog.getByRole('button', { name: 'Save Habit' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('Choose at least one day of the month.');
});

test('Insights shows completion by scheduled occurrences and the most consistent habits', async () => {
  const last7 = Array.from({ length: 7 }, (_, index) => addDays(today, -index));
  fakeServer([
    habit({ id: 1, name: 'Read', completed_dates: last7 }),
    habit({ id: 2, name: 'Walk', completed_dates: [today] }),
  ]);
  render(<HabitTracker view="Insights" />);
  expect(await screen.findByRole('progressbar', { name: 'Today completion' })).toHaveAttribute('aria-valuenow', '100');
  const best = within(screen.getByRole('region', { name: 'Most consistent (30 days)' }));
  expect(best.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    expect.stringContaining('Read'), expect.stringContaining('Walk'),
  ]);
  expect(screen.getByText('Total completions')).toBeInTheDocument();
  const streaks = within(screen.getByRole('region', { name: 'Streaks' }));
  expect(streaks.getByRole('rowheader', { name: /Read/ }).parentElement).toHaveTextContent('Read77');
});

test('the Habits toolbar has search, notifications, and + New Habit like Reminders', async () => {
  fakeServer([
    habit({ id: 1, name: 'Read', category: 'Learning' }),
    habit({ id: 2, name: 'Run', category: 'Fitness', group_name: 'Morning' }),
    habit({ id: 3, name: 'Old diary', is_archived: true }),
  ]);
  const { unmount } = render(<HabitTracker view="Today" />);
  const toolbar = within(await screen.findByLabelText('Search habits').then((input) => input.closest('.search-toolbar')));
  expect(toolbar.getByRole('button', { name: 'Notification settings' })).toBeInTheDocument();
  expect(toolbar.getByRole('button', { name: 'Habit' })).toBeInTheDocument();
  expect(toolbar.queryByRole('button', { name: 'Habit List' })).not.toBeInTheDocument();

  // Search narrows the day's list but not the day's progress.
  fireEvent.change(screen.getByLabelText('Search habits'), { target: { value: 'fitness' } });
  const list = within(screen.getByRole('region', { name: 'Today habits' }));
  expect(list.getByText('Run')).toBeInTheDocument();
  expect(list.queryByText('Read')).not.toBeInTheDocument();
  expect(toolbar.getByText('1 result')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '0 of 2 habits done' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search habits'), { target: { value: 'zzz' } });
  expect(list.getByText('No matching habits.')).toBeInTheDocument();
  unmount();

  // Like reminder lists, All Habits offers + New Habit List and adds habits on the list's own line.
  render(<HabitTracker view="All Habits" />);
  expect(await screen.findByRole('button', { name: 'Habit List' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Habit' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Search habits')).toBeInTheDocument();
});

test('exports every habit’s history, finished ones included, as a CSV file', async () => {
  fakeServer([
    habit({ id: 1, name: 'Read', start_date: addDays(today, -1), completed_dates: [addDays(today, -1)] }),
    habit({ id: 2, name: 'Old diary', start_date: today, is_archived: true }),
  ]);
  render(<HabitTracker view="All Habits" />);
  const createObjectURL = jest.fn(() => 'blob:habits');
  Object.assign(URL, { createObjectURL, revokeObjectURL: jest.fn() });
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  fireEvent.click(await screen.findByRole('button', { name: 'Export habit history as CSV' }));
  expect(click).toHaveBeenCalled();
  const csv = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(createObjectURL.mock.calls[0][0]);
  });
  expect(csv).toContain('Habit,List,Date,Status,Amount,Unit,Note,Finished habit');
  expect(csv).toContain(`Old diary,Personal,${today},Open today,,,,Yes`);
  expect(csv).toContain(`Read,Personal,${addDays(today, -1)},Done,,,,No`);
});

test('there is nothing to export before the first habit', async () => {
  fakeServer([]);
  render(<HabitTracker view="Insights" />);
  expect(await screen.findByRole('button', { name: 'Export habit history as CSV' })).toBeDisabled();
});

test('Insights shows the toolbar without a search box', async () => {
  fakeServer([habit()]);
  render(<HabitTracker view="Insights" />);
  await screen.findByRole('button', { name: 'Notification settings' });
  expect(screen.queryByLabelText('Search habits')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Habit' })).not.toBeInTheDocument();
});

test('Vacations can be searched by date, status, and length', async () => {
  fakeServer([habit()], [
    { id: 1, start_date: addDays(today, 10), end_date: addDays(today, 16) },
    { id: 2, start_date: addDays(today, -60), end_date: addDays(today, -58) },
  ]);
  render(<HabitTracker view="Vacations" />);
  const search = await screen.findByLabelText('Search vacations');
  const cards = () => screen.queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
  expect(cards()).toHaveLength(2);
  fireEvent.change(search, { target: { value: 'upcoming' } });
  expect(cards()).toEqual([expect.stringContaining(formatHabitDay(addDays(today, 10), { month: 'short', day: 'numeric', year: 'numeric' }))]);
  expect(screen.getByText('1 result')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: '3 days' } });
  expect(cards()).toHaveLength(1);
  fireEvent.change(search, { target: { value: addDays(today, -59).slice(0, 7) } });
  expect(cards().length).toBeGreaterThanOrEqual(1);
  fireEvent.change(search, { target: { value: 'zzz' } });
  expect(screen.getByText('No matching vacations.')).toBeInTheDocument();
  // + Add vacation sits in the toolbar row, like the other tabs' main buttons.
  const toolbar = screen.getByRole('button', { name: 'Notification settings' }).closest('.search-toolbar');
  expect(within(toolbar).getByRole('button', { name: 'Vacation' })).toBeInTheDocument();
});

test('vacations can have a description to tell them apart', async () => {
  fakeServer([habit()], [
    { id: 1, start_date: addDays(today, -1), end_date: addDays(today, 2), description: 'Mountain trip' },
    { id: 2, start_date: addDays(today, 30), end_date: addDays(today, 31), description: '' },
  ]);
  const { unmount } = render(<HabitTracker view="Vacations" />);
  const search = await screen.findByLabelText('Search vacations');
  // The description is the card title; a vacation without one shows its dates.
  expect(screen.getByRole('heading', { level: 3, name: 'Mountain trip' })).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'mountain' } });
  expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Mountain trip']);
  fireEvent.change(search, { target: { value: '' } });

  fireEvent.click(screen.getByRole('button', { name: 'Vacation' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Add vacation' }));
  fireEvent.change(dialog.getByLabelText(/Description/), { target: { value: '  Beach week  ' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save Vacation' }));
  await waitFor(() => {
    const call = global.fetch.mock.calls.find(([url, options]) => url === '/api/habit-vacations' && options?.method === 'POST');
    expect(JSON.parse(call[1].body)).toEqual(expect.objectContaining({ description: 'Beach week' }));
  });
  unmount();

  // Today mentions which vacation is on.
  render(<HabitTracker view="Today" />);
  expect(await screen.findByText(/^Mountain trip: vacation until/)).toBeInTheDocument();
});

test('a habit without a chosen color uses the theme color, and can be set back to it', async () => {
  fakeServer([habit({ id: 1, name: 'Read' }), habit({ id: 2, name: 'Water', color: 'blue' })]);
  render(<HabitTracker view="Today" />);
  const icon = (name) => screen.getByRole('button', { name: `Details for ${name}` }).closest('li').querySelector('.habit-icon');
  await screen.findByRole('button', { name: 'Details for Read' });
  expect(icon('Read')).toHaveClass('icon-badge-brand');
  expect(icon('Water')).toHaveClass('icon-badge-blue');

  fireEvent.click(screen.getByRole('button', { name: 'Details for Water' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Water' })).getByRole('button', { name: 'Edit habit' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit habit' }));
  expect(dialog.getByLabelText('blue')).toBeChecked();
  fireEvent.click(dialog.getByLabelText('Theme color'));
  fireEvent.click(dialog.getByRole('button', { name: 'Save Habit' }));
  await waitFor(() => expect(putBody('/api/habits/2')).toEqual(expect.objectContaining({ color: null })));
});
