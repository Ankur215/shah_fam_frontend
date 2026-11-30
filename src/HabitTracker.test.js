import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HabitTracker from './HabitTracker';
import NotesReminders from './NotesReminders';
import { localDateString } from './dates';
import { addDays } from './habits';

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

test('creates a weekly habit through the editor dialog', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'POST') return Promise.resolve(response({ id: 9 }, 201));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);

  fireEvent.click(await screen.findByRole('button', { name: '+ New Habit' }));
  const dialog = screen.getByRole('dialog', { name: 'New habit' });
  fireEvent.change(within(dialog).getByPlaceholderText('e.g. Drink water'), { target: { value: 'Call grandma' } });
  fireEvent.change(within(dialog).getByLabelText('Repeats'), { target: { value: 'weekly' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Friday' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save Habit' }));

  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
    '/api/habits',
    expect.objectContaining({ method: 'POST' })
  ));
  const body = JSON.parse(global.fetch.mock.calls.find(([, options]) => options?.method === 'POST')[1].body);
  expect(body).toEqual(expect.objectContaining({
    name: 'Call grandma', schedule_type: 'weekly', schedule_days: [4], start_date: today,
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

test('Habits is the fourth tab under Notes & Reminders and shows its sub-tabs', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits' ? [habitFixture()] : []
  )));
  render(<NotesReminders />);

  const nav = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }));
  const tabs = nav.getAllByRole('button').map((button) => button.textContent);
  expect(tabs).toEqual(['Dashboard', 'Notes', 'Reminders', 'Habits']);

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
  await screen.findByRole('button', { name: '+ New Habit' });
  expect(screen.queryByRole('heading', { name: 'Vacations' })).not.toBeInTheDocument();
  unmount();

  render(<HabitTracker view="Habit Calendar" />);
  expect(await screen.findByRole('heading', { name: 'Vacations' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '+ Add vacation' })).toBeInTheDocument();
});

test('All Habits lists habits on the left and shows the selected habit on the right', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits' ? [
      habitFixture({ id: 1, name: 'Drink water', start_date: addDays(today, -40), completed_dates: [today] }),
      habitFixture({ id: 2, name: 'Walk', start_date: addDays(today, -40), completed_dates: [] }),
    ] : []
  )));
  render(<HabitTracker view="All Habits" />);

  const list = within(await screen.findByLabelText('Habit list'));
  expect(list.getByRole('button', { name: /^Drink water/ })).toHaveAttribute('aria-current', 'true');
  const detail = within(screen.getByLabelText('Habit detail'));
  expect(detail.getByRole('progressbar', { name: 'Drink water, last 30 days' })).toBeInTheDocument();
  expect(detail.getByRole('heading', { name: 'Completion history' })).toBeInTheDocument();

  fireEvent.click(list.getByRole('button', { name: /^Walk/ }));
  expect(detail.getByRole('progressbar', { name: 'Walk, last 30 days' })).toBeInTheDocument();
  expect(detail.queryByRole('progressbar', { name: 'Drink water, last 30 days' })).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Calendar habit tabs' })).not.toBeInTheDocument();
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

  fireEvent.click(await screen.findByRole('button', { name: 'Share' }));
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

test('habit group tabs filter the list and the editor saves the group', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 7 }));
    if (url === '/api/habits') return Promise.resolve(response([
      habitFixture({ id: 7, name: 'Stretch', group_name: 'Morning', is_owner: true }),
      habitFixture({ id: 8, name: 'Read', group_name: null, is_owner: true }),
    ]));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);

  const tabs = within(await screen.findByRole('navigation', { name: 'Habit groups' }));
  const list = within(screen.getByLabelText('Habit list'));
  expect(list.getByText('Every day · Morning')).toBeInTheDocument();
  fireEvent.click(tabs.getByRole('button', { name: 'Morning, 1 habit' }));
  expect(list.getByText('Stretch')).toBeInTheDocument();
  expect(list.queryByText('Read')).not.toBeInTheDocument();
  fireEvent.click(tabs.getByRole('button', { name: 'Ungrouped, 1 habit' }));
  expect(list.getByText('Read')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const dialog = screen.getByRole('dialog', { name: 'Edit habit' });
  fireEvent.change(within(dialog).getByLabelText(/^Group/), { target: { value: 'Evening' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save Habit' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/8', expect.objectContaining({ method: 'PUT' })));
  const body = JSON.parse(global.fetch.mock.calls.find(([url, options]) => url === '/api/habits/8' && options?.method === 'PUT')[1].body);
  expect(body.group_name).toBe('Evening');
});

test('the habit menu sets a group from the list', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 8 }));
    if (url === '/api/habits') return Promise.resolve(response([habitFixture({ id: 8, name: 'Read', is_owner: true })]));
    return Promise.resolve(response([]));
  });
  render(<HabitTracker view="All Habits" />);
  const list = within(await screen.findByLabelText('Habit list'));
  fireEvent.click(list.getByRole('button', { name: 'Options for Read' }));
  fireEvent.click(list.getByRole('button', { name: 'Add or edit group' }));
  const dialog = screen.getByRole('dialog', { name: 'Add or edit group' });
  fireEvent.change(within(dialog).getByLabelText(/Group/), { target: { value: 'Evening' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habits/8', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ group_name: 'Evening' }),
  })));
});
