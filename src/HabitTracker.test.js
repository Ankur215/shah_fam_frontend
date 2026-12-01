import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HabitTracker from './HabitTracker';
import NotesReminders from './NotesReminders';
import { localDateString } from './dates';
import { addDays, formatHabitDay } from './habits';

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

const today = localDateString();
const yesterday = addDays(today, -1);

function habitFixture(overrides = {}) {
  return {
    id: 7, name: 'Drink water', description: '', schedule_type: 'daily', schedule_days: [],
    reminder_time: null, start_date: yesterday, is_archived: false, completed_dates: [yesterday],
    ...overrides,
  };
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
  delete global.fetch;
  delete global.Notification;
});

test('marks a habit done with one tap and saves the completion', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ completed: true }));
    return Promise.resolve(response([habitFixture()]));
  });
  render(<HabitTracker view="Today" />);

  const check = await screen.findByRole('button', { name: `Complete Drink water for ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}` });
  expect(check).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(check);

  expect(check).toHaveAttribute('aria-pressed', 'true');
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
    `/api/habits/7/completions/${today}`,
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ completed: true }) })
  ));
});

test('changes a habit to a weekly schedule through the editor dialog', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 7 }));
    return Promise.resolve(response(url === '/api/habits' ? [habitFixture({ name: 'Call grandma', is_owner: true })] : []));
  });
  render(<HabitTracker view="All Habits" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Details for Call grandma' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Call grandma' })).getByRole('button', { name: 'Edit habit' }));
  const dialog = screen.getByRole('dialog', { name: 'Edit habit' });
  fireEvent.change(within(dialog).getByLabelText('Repeats'), { target: { value: 'weekly' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Friday' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save Habit' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
    '/api/habits/7',
    expect.objectContaining({ method: 'PUT' })
  ));
  const body = JSON.parse(global.fetch.mock.calls.find(([, options]) => options?.method === 'PUT')[1].body);
  expect(body).toEqual(expect.objectContaining({
    name: 'Call grandma', schedule_type: 'weekly', schedule_days: [4], group_name: 'Personal',
  }));
});

test('archived habits appear in Archived and can be restored', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 7 }));
    return Promise.resolve(response([habitFixture({ is_archived: true })]));
  });
  render(<HabitTracker view="Archived" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
    '/api/habits/7',
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ is_archived: false }) })
  ));
});

test('Habits is the fourth tab under Notes, Reminders, Habits and shows its sub-tabs', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits' ? [habitFixture()] : []
  )));
  render(<NotesReminders />);

  const nav = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }));
  const tabs = nav.getAllByRole('button').map((button) => button.textContent);
  expect(tabs).toEqual(['Notes', 'Reminders', 'Habits']);

  fireEvent.click(nav.getByRole('button', { name: 'Habits' }));
  const sub = within(screen.getByRole('navigation', { name: 'Habits sections' }));
  expect(sub.getByRole('button', { name: 'Today' })).toBeInTheDocument();
  expect(sub.getByRole('button', { name: 'Archived' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: `Complete Drink water for ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}` })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '+ New Note' })).not.toBeInTheDocument();
});

function currentMinute() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function mockReminderApi(vacations) {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits'
      ? [habitFixture({ reminder_time: currentMinute(), completed_dates: [] })]
      : url === '/api/habit-vacations' ? vacations : []
  )));
}

test('sends habit reminders when no vacation covers today', async () => {
  const NotificationMock = jest.fn();
  NotificationMock.permission = 'granted';
  global.Notification = NotificationMock;
  mockReminderApi([]);
  render(<HabitTracker view="Today" />);
  await waitFor(() => expect(NotificationMock).toHaveBeenCalledWith(
    'Drink water', expect.objectContaining({ body: 'Time for your habit.' })
  ));
});

test('skips habit reminders on vacation days', async () => {
  const NotificationMock = jest.fn();
  NotificationMock.permission = 'granted';
  global.Notification = NotificationMock;
  mockReminderApi([{ id: 1, start_date: addDays(today, -1), end_date: addDays(today, 1) }]);
  render(<HabitTracker view="Today" />);
  expect(await screen.findByText(/You are on vacation, enjoy!/)).toBeInTheDocument();
  expect(screen.getByText('Drink water').closest('article')).toHaveClass('habit-row-vacation');
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(NotificationMock).not.toHaveBeenCalled();
});

test('vacations are managed in the Habit Calendar tab, not All Habits', async () => {
  mockReminderApi([]);
  const { unmount } = render(<HabitTracker view="All Habits" />);
  await screen.findByRole('button', { name: '+ New List' });
  expect(screen.queryByRole('heading', { name: 'Vacations' })).not.toBeInTheDocument();
  unmount();

  render(<HabitTracker view="Habit Calendar" />);
  expect(await screen.findByRole('heading', { name: 'Vacations' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '+ Add vacation' })).toBeInTheDocument();
});

test('All Habits shows one row per list and the list habits as entries', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits' ? [
      habitFixture({ id: 1, name: 'Drink water', group_name: 'Health', completed_dates: [today] }),
      habitFixture({ id: 2, name: 'Walk', group_name: 'Health', completed_dates: [] }),
      habitFixture({ id: 3, name: 'Read', group_name: null }),
    ] : []
  )));
  render(<HabitTracker view="All Habits" />);

  const groups = within(await screen.findByRole('complementary', { name: 'Habit lists' }));
  expect(groups.getByRole('heading', { name: 'Lists' })).toBeInTheDocument();
  expect(groups.getAllByRole('button').map((button) => button.querySelector('strong').textContent))
    .toEqual(['Personal', 'Health']);
  expect(groups.getByRole('button', { name: /^Personal 1 habit/ })).toHaveAttribute('aria-current', 'true');
  fireEvent.click(groups.getByRole('button', { name: /^Health 2 habits · 1 of 2 done today/ }));
  const entries = within(screen.getByRole('list', { name: 'Health habits' }));
  expect(entries.getByRole('textbox', { name: 'Habit Drink water' })).toBeInTheDocument();
  expect(entries.getByRole('textbox', { name: 'Habit Walk' })).toBeInTheDocument();
  expect(entries.queryByRole('textbox', { name: 'Habit Read' })).not.toBeInTheDocument();

  fireEvent.click(groups.getByRole('button', { name: /^Personal/ }));
  expect(within(screen.getByRole('list', { name: 'Personal habits' })).getByRole('textbox', { name: 'Habit Read' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Details for Read' }));
  expect(screen.getByRole('dialog', { name: 'Read' })).toBeInTheDocument();
});
test('Habit Calendar filters to one habit with its progress and status-colored days', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits' ? [
      habitFixture({ id: 1, name: 'Drink water', start_date: addDays(today, -40), completed_dates: [today] }),
      habitFixture({ id: 2, name: 'Walk', start_date: addDays(today, -40), completed_dates: [] }),
    ] : []
  )));
  const { container } = render(<HabitTracker view="Habit Calendar" />);

  const tabs = within(await screen.findByRole('navigation', { name: 'Calendar habit tabs' }));
  fireEvent.click(tabs.getByRole('button', { name: 'Walk' }));
  expect(tabs.getByRole('button', { name: 'Walk' })).toHaveAttribute('aria-pressed', 'true');
  expect(container.querySelectorAll('.habit-heatmap-cell')).toHaveLength(84);
  expect(container.querySelectorAll('.habit-cal-day')).toHaveLength(new Date(
    new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate());
  expect(screen.getByRole('progressbar', { name: 'Walk, last 30 days' })).toBeInTheDocument();
  fireEvent.click(tabs.getByRole('button', { name: 'All habits' }));
  expect(container.querySelectorAll('.habit-cal-day')).toHaveLength(0);
});

test('a habit can be shared from its card and added people get view access', async () => {
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/habits') return Promise.resolve(response([
      habitFixture({ id: 7, name: 'Stretch', is_owner: true, is_private: true }),
    ]));
    if (url === '/api/habit-vacations') return Promise.resolve(response([]));
    if (url === '/api/workspace-members') return Promise.resolve(response([{ id: 9, name: 'Mom', email: 'mom@example.com' }]));
    if (url.startsWith('/api/shares?')) return Promise.resolve(response([]));
    if (url === '/api/shares' && options?.method === 'POST') return Promise.resolve(response({ id: 1, permission: 'view' }, 201));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Details for Stretch' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Stretch' })).getByRole('button', { name: 'Share' }));
  const dialog = screen.getByRole('dialog', { name: 'Share Stretch' });
  const people = await within(dialog).findByLabelText('Family members');
  within(people).getByRole('option', { name: /Mom/ }).selected = true;
  fireEvent.change(people);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/shares', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ module: 'habit', item_type: 'item', item_id: 7, user_id: 9, permission: 'view' }),
  })));
});

test('Today has habit list tabs and the editor saves the list', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 8 }));
    if (url === '/api/habits') return Promise.resolve(response([
      habitFixture({ id: 7, name: 'Stretch', group_name: 'Morning', is_owner: true }),
      habitFixture({ id: 8, name: 'Read', group_name: null, is_owner: true }),
    ]));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="Today" />);

  const tabs = within(await screen.findByRole('navigation', { name: 'Habit lists' }));
  fireEvent.click(tabs.getByRole('button', { name: 'Morning, 1 habit' }));
  expect(screen.getByText('Stretch')).toBeInTheDocument();
  expect(screen.queryByText('Read')).not.toBeInTheDocument();
  fireEvent.click(tabs.getByRole('button', { name: 'Personal, 1 habit' }));
  expect(screen.getByText('Read')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Read' })).getByRole('button', { name: 'Edit habit' }));
  const dialog = screen.getByRole('dialog', { name: 'Edit habit' });
  expect(within(dialog).getByLabelText(/^List/)).toHaveValue('Personal');
  fireEvent.change(within(dialog).getByLabelText(/^List/), { target: { value: 'Evening' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save Habit' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/8', expect.objectContaining({ method: 'PUT' })));
  const body = JSON.parse(global.fetch.mock.calls.find(([url, options]) => url === '/api/habits/8' && options?.method === 'PUT')[1].body);
  expect(body.group_name).toBe('Evening');
});
test('a habit entry can be moved to another list', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 8 }));
    if (url === '/api/habits') return Promise.resolve(response([habitFixture({ id: 8, name: 'Read', is_owner: true })]));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Move Read to another list' }));
  const dialog = screen.getByRole('dialog', { name: 'Move to list' });
  expect(within(dialog).getByLabelText(/^List/)).toHaveValue('Personal');
  fireEvent.change(within(dialog).getByLabelText(/^List/), { target: { value: 'Evening' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/8', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ group_name: 'Evening' }),
  })));
});

test('Enter renames a habit, then a new habit line creates a daily habit in the list', async () => {
  let habits = [habitFixture({ id: 1, name: 'Walk', group_name: 'Health', is_owner: true })];
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/habits/1' && options?.method === 'PUT') {
      habits = habits.map((habit) => ({ ...habit, ...JSON.parse(options.body) }));
      return Promise.resolve(response({ id: 1 }));
    }
    if (url === '/api/habits' && options?.method === 'POST') {
      const body = JSON.parse(options.body);
      habits = [...habits, habitFixture({ id: 2, ...body, start_date: body.start_date, completed_dates: [] })];
      return Promise.resolve(response({ id: 2 }, 201));
    }
    return Promise.resolve(response(url === '/api/habits' ? habits : []));
  });
  render(<HabitTracker view="All Habits" />);

  const walk = await screen.findByRole('textbox', { name: 'Habit Walk' });
  walk.focus();
  fireEvent.change(walk, { target: { value: 'Evening walk' } });
  fireEvent.keyDown(walk, { key: 'Enter' });
  const newLine = screen.getByRole('textbox', { name: 'New habit' });
  expect(newLine).toHaveFocus();
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/1', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ name: 'Evening walk' }),
  })));

  fireEvent.change(newLine, { target: { value: 'Stretch' } });
  fireEvent.keyDown(newLine, { key: 'Enter' });
  expect(await screen.findByRole('textbox', { name: 'Habit Stretch' })).toBeInTheDocument();
  const post = global.fetch.mock.calls.find(([url, options]) => url === '/api/habits' && options?.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual(expect.objectContaining({
    name: 'Stretch', group_name: 'Health', schedule_type: 'daily', start_date: today,
  }));
  expect(screen.getByRole('textbox', { name: 'New habit' })).toHaveFocus();
  expect(screen.getByRole('textbox', { name: 'New habit' })).toHaveValue('');
});

test('one button hides and shows habits already completed today in a list', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits' ? [
      habitFixture({ id: 1, name: 'Drink water', group_name: 'Health', completed_dates: [today] }),
      habitFixture({ id: 2, name: 'Walk', group_name: 'Health', completed_dates: [] }),
    ] : []
  )));
  render(<HabitTracker view="All Habits" />);
  expect(await screen.findByRole('textbox', { name: 'Habit Drink water' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Hide completed (1)' }));
  expect(screen.queryByRole('textbox', { name: 'Habit Drink water' })).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Habit Walk' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show completed (1)' }));
  expect(screen.getByRole('textbox', { name: 'Habit Drink water' })).toBeInTheDocument();
});

test('a habit list can be shared like a reminder list', async () => {
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/habits') return Promise.resolve(response([
      habitFixture({ id: 1, name: 'Walk', group_name: 'Health', is_owner: true }),
    ]));
    if (url === '/api/workspace-members') return Promise.resolve(response([{ id: 9, name: 'Mom', email: 'mom@example.com' }]));
    if (url === '/api/habit-group-shares?group=Health') return Promise.resolve(response([]));
    if (url === '/api/habit-group-shares' && options?.method === 'POST') return Promise.resolve(response({ user_id: 9 }, 201));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);

  await screen.findByRole('textbox', { name: 'Habit Walk' });
  fireEvent.click(within(screen.getByLabelText('Habit list detail')).getByRole('button', { name: 'Share' }));
  const dialog = screen.getByRole('dialog', { name: 'Share Health' });
  const people = await within(dialog).findByLabelText('Family members');
  within(people).getByRole('option', { name: /Mom/ }).selected = true;
  fireEvent.change(people);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habit-group-shares', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ group_name: 'Health', user_id: 9, permission: 'view' }),
  })));
});

test('+ New List saves an empty list, which stays after reloading', async () => {
  let lists = [];
  let habits = [habitFixture({ id: 1, name: 'Walk', group_name: 'Personal', is_owner: true })];
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/habit-lists' && options?.method === 'POST') {
      lists = [...lists, { id: 5, ...JSON.parse(options.body) }];
      return Promise.resolve(response(lists[lists.length - 1], 201));
    }
    if (url === '/api/habits' && options?.method === 'POST') {
      const body = JSON.parse(options.body);
      habits = [...habits, habitFixture({ id: 2, ...body, completed_dates: [] })];
      return Promise.resolve(response({ id: 2 }, 201));
    }
    return Promise.resolve(response(url === '/api/habits' ? habits : url === '/api/habit-lists' ? lists : []));
  });
  const { unmount } = render(<HabitTracker view="All Habits" />);
  await screen.findByRole('textbox', { name: 'Habit Walk' });
  expect(screen.queryByRole('button', { name: '+ New Habit' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '+ New List' }));
  const dialog = screen.getByRole('dialog', { name: 'New list' });
  expect(within(dialog).getAllByRole('textbox')).toHaveLength(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create list' }));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a list name.');
  fireEvent.change(within(dialog).getByLabelText('List name'), { target: { value: ' Mindfulness ' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create list' }));

  expect(await screen.findByRole('button', { name: /^Mindfulness 0 habits/ })).toHaveAttribute('aria-current', 'true');
  expect(global.fetch).toHaveBeenCalledWith('/api/habit-lists', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ name: 'Mindfulness' }),
  }));
  unmount();

  render(<HabitTracker view="All Habits" />);
  expect(await screen.findByRole('button', { name: /^Mindfulness 0 habits/ })).toBeInTheDocument();
  const newLine = within(screen.getByRole('list', { name: 'Mindfulness habits' })).getByRole('textbox', { name: 'New habit' });
  fireEvent.change(newLine, { target: { value: 'Meditate' } });
  fireEvent.keyDown(newLine, { key: 'Enter' });
  expect(await screen.findByRole('textbox', { name: 'Habit Meditate' })).toBeInTheDocument();
  const post = global.fetch.mock.calls.find(([url, options]) => url === '/api/habits' && options?.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual(expect.objectContaining({ name: 'Meditate', group_name: 'Mindfulness' }));
});

test('renames and deletes your own habit lists', async () => {
  let lists = [{ id: 5, name: 'Health' }];
  let habits = [habitFixture({ id: 1, name: 'Run', group_name: 'Health', is_owner: true })];
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/habit-lists/5' && options?.method === 'PUT') {
      const { name } = JSON.parse(options.body);
      lists = [{ id: 5, name }];
      habits = habits.map((habit) => ({ ...habit, group_name: name }));
      return Promise.resolve(response(lists[0]));
    }
    if (url === '/api/habit-lists/5' && options?.method === 'DELETE') {
      lists = [];
      habits = habits.map((habit) => ({ ...habit, group_name: 'Personal' }));
      return Promise.resolve(response({ id: 5 }));
    }
    return Promise.resolve(response(url === '/api/habits' ? habits : url === '/api/habit-lists' ? lists : []));
  });
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  render(<HabitTracker view="All Habits" />);
  fireEvent.click(await screen.findByRole('button', { name: /^Health 1 habit/ }));
  const detail = within(screen.getByLabelText('Habit list detail'));

  fireEvent.click(detail.getByRole('button', { name: 'Rename' }));
  const dialog = screen.getByRole('dialog', { name: 'Rename list' });
  expect(within(dialog).getByLabelText('List name')).toHaveValue('Health');
  fireEvent.change(within(dialog).getByLabelText('List name'), { target: { value: 'Fitness' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('button', { name: /^Fitness 1 habit/ })).toHaveAttribute('aria-current', 'true');

  fireEvent.click(within(screen.getByLabelText('Habit list detail')).getByRole('button', { name: 'Delete list Fitness' }));
  expect(confirm).toHaveBeenCalledWith('Delete the list “Fitness”? Its habits move to Personal.');
  expect(await screen.findByRole('button', { name: /^Personal 1 habit/ })).toHaveAttribute('aria-current', 'true');
  expect(screen.queryByRole('button', { name: /^Fitness/ })).not.toBeInTheDocument();
  confirm.mockRestore();
});

test('Personal and lists shared with you cannot be renamed or deleted', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/habits' ? [
    habitFixture({ id: 1, name: 'Walk', group_name: 'Personal', is_owner: true }),
  ] : [])));
  render(<HabitTracker view="All Habits" />);
  await screen.findByRole('textbox', { name: 'Habit Walk' });
  const detail = within(screen.getByLabelText('Habit list detail'));
  expect(detail.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
  expect(detail.queryByRole('button', { name: /^Delete list/ })).not.toBeInTheDocument();
});

test('+ New List opens an existing list instead of duplicating it', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/habits' ? [
    habitFixture({ id: 1, name: 'Walk', group_name: 'Health' }),
    habitFixture({ id: 2, name: 'Read', group_name: 'Personal' }),
  ] : [])));
  render(<HabitTracker view="All Habits" />);
  await screen.findByRole('textbox', { name: 'Habit Read' });
  fireEvent.click(screen.getByRole('button', { name: '+ New List' }));
  fireEvent.change(screen.getByLabelText('List name'), { target: { value: 'health' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create list' }));
  const lists = within(screen.getByRole('complementary', { name: 'Habit lists' }));
  expect(lists.getAllByRole('button')).toHaveLength(2);
  expect(lists.getByRole('button', { name: /^Health 1 habit/ })).toHaveAttribute('aria-current', 'true');
});

test('only All Habits offers + New List', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  render(<HabitTracker view="Today" />);
  await screen.findByRole('heading', { name: /^Today/ });
  expect(screen.queryByRole('button', { name: '+ New List' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '+ New Habit' })).not.toBeInTheDocument();
});

test('new habits go to Personal by default and Personal is always listed', async () => {
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/habits' && options?.method === 'POST') return Promise.resolve(response({ id: 3 }, 201));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);
  const lists = within(await screen.findByRole('complementary', { name: 'Habit lists' }));
  expect(lists.getByRole('button', { name: /^Personal 0 habits/ })).toHaveAttribute('aria-current', 'true');

  const newLine = within(screen.getByRole('list', { name: 'Personal habits' })).getByRole('textbox', { name: 'New habit' });
  fireEvent.change(newLine, { target: { value: 'Journal' } });
  fireEvent.keyDown(newLine, { key: 'Enter' });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits', expect.objectContaining({ method: 'POST' })));
  const post = global.fetch.mock.calls.find(([url, options]) => url === '/api/habits' && options?.method === 'POST');
  expect(JSON.parse(post[1].body).group_name).toBe('Personal');
});

test('Today hides and shows habits already completed today', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/habits' ? [
    habitFixture({ id: 1, name: 'Drink water', completed_dates: [today] }),
    habitFixture({ id: 2, name: 'Walk', completed_dates: [] }),
  ] : [])));
  render(<HabitTracker view="Today" />);
  expect(await screen.findByRole('heading', { name: 'Drink water' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Hide completed (1)' }));
  expect(screen.queryByRole('heading', { name: 'Drink water' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Walk' })).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: "Today's habit progress" })).toHaveAttribute('aria-valuenow', '1');

  fireEvent.click(screen.getByRole('button', { name: 'Show completed (1)' }));
  expect(screen.getByRole('heading', { name: 'Drink water' })).toBeInTheDocument();
});

test('Today explains when every due habit is done and hidden', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/habits'
    ? [habitFixture({ id: 1, name: 'Drink water', completed_dates: [today] })] : [])));
  render(<HabitTracker view="Today" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Hide completed (1)' }));
  expect(screen.getByText('All done for today. Completed habits are hidden.')).toBeInTheDocument();
});

test('habits completed today come last in Today and in All Habits', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/habits' ? [
    habitFixture({ id: 1, name: 'Drink water', completed_dates: [today] }),
    habitFixture({ id: 2, name: 'Walk', completed_dates: [] }),
    habitFixture({ id: 3, name: 'Read', completed_dates: [] }),
  ] : [])));
  const { unmount } = render(<HabitTracker view="Today" />);
  await screen.findByRole('heading', { name: 'Drink water' });
  expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent))
    .toEqual(['Walk', 'Read', 'Drink water']);
  unmount();

  render(<HabitTracker view="All Habits" />);
  const entries = within(await screen.findByRole('list', { name: 'Personal habits' }));
  expect(entries.getAllByRole('textbox', { name: /^Habit / }).map((input) => input.value))
    .toEqual(['Walk', 'Read', 'Drink water']);
});

test('the cross on a habit entry archives it, except for view-only habits', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 1 }));
    return Promise.resolve(response(url === '/api/habits' ? [
      habitFixture({ id: 1, name: 'Walk', is_owner: true }),
      habitFixture({ id: 2, name: 'Shared run', access: 'view', is_owner: false }),
    ] : []));
  });
  render(<HabitTracker view="All Habits" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Archive Walk' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/1', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ is_archived: true }),
  })));
  expect(screen.queryByRole('button', { name: 'Archive Shared run' })).not.toBeInTheDocument();
});

test('offers Undo after archiving a habit and after checking one off today', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method) return Promise.resolve(response({ id: 1 }));
    return Promise.resolve(response(url === '/api/habits' ? [habitFixture({ id: 1, name: 'Walk', completed_dates: [], is_owner: true })] : []));
  });
  render(<HabitTracker view="All Habits" />);
  fireEvent.click(await screen.findByRole('button', { name: `Complete Walk for ${formatHabitDay(today, { weekday: 'long', month: 'short', day: 'numeric' })}` }));
  expect(screen.getByText('Marked “Walk” done.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(global.fetch).toHaveBeenLastCalledWith(`/api/habits/1/completions/${today}`, expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ completed: false }),
  })));

  fireEvent.click(screen.getByRole('button', { name: 'Archive Walk' }));
  expect(await screen.findByText('Archived “Walk”.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/1', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ is_archived: false }),
  })));
});

test('reads a schedule and reminder time typed into the new habit line', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'POST') return Promise.resolve(response({ id: 4 }, 201));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);
  const line = within(await screen.findByRole('list', { name: 'Personal habits' })).getByRole('textbox', { name: 'New habit' });
  fireEvent.change(line, { target: { value: 'Walk every Mon Wed at 7am' } });
  expect(line).toHaveAccessibleDescription('Every Mon, Wed · Reminder 07:00');
  fireEvent.keyDown(line, { key: 'Enter' });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits', expect.objectContaining({ method: 'POST' })));
  const post = global.fetch.mock.calls.find(([url, options]) => url === '/api/habits' && options?.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual(expect.objectContaining({
    name: 'Walk', group_name: 'Personal', schedule_type: 'custom', schedule_days: [0, 2], reminder_time: '07:00',
  }));
});

test('remembers the selected habit list and hide completed between visits', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/habits' ? [
    habitFixture({ id: 1, name: 'Walk', group_name: 'Personal', completed_dates: [] }),
    habitFixture({ id: 2, name: 'Run', group_name: 'Health', completed_dates: [today] }),
  ] : [])));
  const { unmount } = render(<HabitTracker view="All Habits" />);
  fireEvent.click(await screen.findByRole('button', { name: /^Health 1 habit/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Hide completed (1)' }));
  unmount();

  render(<HabitTracker view="All Habits" />);
  expect(await screen.findByRole('button', { name: /^Health 1 habit/ })).toHaveAttribute('aria-current', 'true');
  expect(screen.getByRole('button', { name: 'Show completed (1)' })).toBeInTheDocument();
});

test('reorders habits in a list with up and down buttons', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ ids: [] }));
    return Promise.resolve(response(url === '/api/habits' ? [
      habitFixture({ id: 1, name: 'Walk', completed_dates: [], sort_order: 5 }),
      habitFixture({ id: 2, name: 'Read', completed_dates: [], sort_order: 3 }),
      habitFixture({ id: 3, name: 'Shared run', completed_dates: [], sort_order: 4, access: 'view' }),
      habitFixture({ id: 4, name: 'Stretch', completed_dates: [], sort_order: 6 }),
    ] : []));
  });
  render(<HabitTracker view="All Habits" />);
  const entries = within(await screen.findByRole('list', { name: 'Personal habits' }));
  expect(entries.getAllByRole('textbox', { name: /^Habit / }).map((input) => input.value))
    .toEqual(['Read', 'Shared run', 'Walk', 'Stretch']);
  expect(screen.getByRole('button', { name: 'Move Read up' })).toBeDisabled();
  // A view-only habit has no arrows, and others cannot swap past it.
  expect(screen.getByRole('button', { name: 'Move Read down' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Move Shared run up' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Move Walk up' })).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Move Stretch up' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/order', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ ids: [4, 1] }),
  })));
});

test('the new habit line has a schedule choice that typed schedules override', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'POST') return Promise.resolve(response({ id: 4 }, 201));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);
  const list = within(await screen.findByRole('list', { name: 'Personal habits' }));
  const schedule = list.getByRole('combobox', { name: 'Repeats for new habit' });
  expect(schedule).toHaveValue('daily');
  expect(within(schedule).getAllByRole('option').map((option) => option.textContent))
    .toEqual(['Daily', 'Weekdays', 'Weekends', `Weekly on ${new Date().toLocaleDateString(undefined, { weekday: 'long' })}`]);
  fireEvent.change(schedule, { target: { value: 'weekdays' } });

  const posts = () => global.fetch.mock.calls
    .filter(([url, options]) => url === '/api/habits' && options?.method === 'POST')
    .map(([, options]) => JSON.parse(options.body));
  const line = list.getByRole('textbox', { name: 'New habit' });
  fireEvent.change(line, { target: { value: 'Stretch' } });
  fireEvent.keyDown(line, { key: 'Enter' });
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(posts()[0]).toEqual(expect.objectContaining({ name: 'Stretch', schedule_type: 'custom', schedule_days: [0, 1, 2, 3, 4] }));

  await waitFor(() => expect(line).toHaveValue(''));
  fireEvent.change(line, { target: { value: 'Gym every Friday' } });
  fireEvent.keyDown(line, { key: 'Enter' });
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1]).toEqual(expect.objectContaining({ name: 'Gym', schedule_type: 'weekly', schedule_days: [4] }));
});
