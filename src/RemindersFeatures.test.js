import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import NotesReminders from './NotesReminders';

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

function mainTab(name) {
  return within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name });
}

async function waitForLoad() {
  await waitFor(() => expect(screen.getByLabelText('Search notes and reminders')).toBeEnabled());
}

function dayOffset(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const defaultList = { id: 10, name: 'Reminders', is_default: true };
const base = {
  description: '', due_date: null, due_time: null, priority: 'None', is_completed: false, recurrence: null,
  snoozed_until: null, list_id: 10, tags: [], subtasks: [], is_flagged: false,
};

// A fake API that applies PUT/POST/DELETE to an in-memory list of reminders.
function fakeServer({ reminders = [], lists = [defaultList], notes = [] } = {}) {
  const state = { reminders: reminders.map((item) => ({ ...base, ...item })), lists, notes, nextId: 100 };
  global.fetch = jest.fn((url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    const id = Number(url.match(/\/api\/reminders\/(\d+)/)?.[1]);
    if (url === '/api/reminders' && options.method === 'POST') {
      state.reminders.push({ ...base, ...body, id: state.nextId });
      return Promise.resolve(response({ id: state.nextId++ }, 201));
    }
    if (url.endsWith('/skip')) {
      return Promise.resolve(response({ id, due_date: dayOffset(7) }));
    }
    if (id && options.method === 'PUT') {
      state.reminders = state.reminders.map((item) => item.id === id ? { ...item, ...body } : item);
      return Promise.resolve(response({ id }));
    }
    if (id && options.method === 'DELETE') {
      state.reminders = state.reminders.filter((item) => item.id !== id);
      return Promise.resolve(response({ id }));
    }
    if (url === '/api/reminders') return Promise.resolve(response(state.reminders));
    if (url === '/api/reminder-lists') return Promise.resolve(response(state.lists));
    if (url === '/api/notes') return Promise.resolve(response(state.notes));
    return Promise.resolve(response([]));
  });
  return state;
}

function putBodies(id) {
  return global.fetch.mock.calls
    .filter(([url, options]) => url === `/api/reminders/${id}` && options?.method === 'PUT')
    .map(([, options]) => JSON.parse(options.body));
}

async function openReminders() {
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  return screen.findByRole('navigation', { name: 'Smart lists' });
}

afterEach(() => {
  jest.restoreAllMocks();
  window.localStorage.clear();
});

test('smart lists show counts and Today includes overdue reminders but not later ones', async () => {
  fakeServer({ reminders: [
    { id: 1, title: 'Pay rent', due_date: dayOffset(-2) },
    { id: 2, title: 'Call home', due_date: dayOffset(0) },
    { id: 3, title: 'Book trip', due_date: dayOffset(4), is_flagged: true },
    { id: 4, title: 'Someday', due_date: null },
    { id: 5, title: 'Done', due_date: dayOffset(0), is_completed: true },
  ] });
  const smart = within(await openReminders());
  expect(smart.getByRole('button', { name: 'Today, 2' })).toBeInTheDocument();
  expect(smart.getByRole('button', { name: 'Scheduled, 3' })).toBeInTheDocument();
  expect(smart.getByRole('button', { name: 'All, 4' })).toBeInTheDocument();
  expect(smart.getByRole('button', { name: 'Flagged, 1' })).toBeInTheDocument();
  expect(smart.getByRole('button', { name: 'Overdue, 1' })).toBeInTheDocument();
  expect(smart.getByRole('button', { name: 'Completed, 1' })).toBeInTheDocument();

  fireEvent.click(smart.getByRole('button', { name: 'Today, 2' }));
  const detail = within(screen.getByLabelText('Reminder list detail'));
  expect(detail.getByRole('heading', { name: 'Today', level: 2 })).toBeInTheDocument();
  expect(detail.getByRole('heading', { name: 'Overdue', level: 3 })).toBeInTheDocument();
  expect(detail.getByRole('textbox', { name: 'Reminder Pay rent' })).toBeInTheDocument();
  expect(detail.getByRole('textbox', { name: 'Reminder Call home' })).toBeInTheDocument();
  expect(detail.queryByRole('textbox', { name: 'Reminder Book trip' })).not.toBeInTheDocument();
  // Lines in smart lists name their list.
  expect(detail.getByRole('textbox', { name: 'Reminder Call home' }).closest('li')).toHaveTextContent('Reminders');

  fireEvent.click(smart.getByRole('button', { name: 'Flagged, 1' }));
  expect(detail.getByRole('textbox', { name: 'Reminder Book trip' })).toBeInTheDocument();
  expect(detail.queryByRole('textbox', { name: 'Reminder Call home' })).not.toBeInTheDocument();
});

test('adding a reminder in Today requires choosing a list and gives it today\'s date', async () => {
  const server = fakeServer();
  const smart = within(await openReminders());
  fireEvent.click(smart.getByRole('button', { name: 'Today, 0' }));
  expect(screen.getByText('Nothing due today.')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'New reminder' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('List for new reminder'), { target: { value: '10' } });
  const line = screen.getByRole('textbox', { name: 'New reminder' });
  fireEvent.change(line, { target: { value: 'Buy milk #shopping' } });
  expect(line).toHaveAccessibleDescription(`Due Today · #shopping`);
  fireEvent.keyDown(line, { key: 'Enter' });
  await screen.findByRole('textbox', { name: 'Reminder Buy milk' });
  expect(server.reminders[0]).toEqual(expect.objectContaining({
    title: 'Buy milk', due_date: dayOffset(0), tags: ['shopping'], list_id: 10,
  }));
});

test('adds a flagged reminder to the selected editable list from the quick-add area', async () => {
  const server = fakeServer({ lists: [
    defaultList,
    { id: 11, name: 'Shared', access: 'view' },
    { id: 12, name: 'Personal', access: 'edit' },
  ] });
  const smart = within(await openReminders());
  fireEvent.click(smart.getByRole('button', { name: 'Flagged, 0' }));
  const quickAdd = within(screen.getByRole('region', { name: 'Add a reminder' }));
  const list = quickAdd.getByRole('combobox', { name: 'List for new reminder' });
  expect(within(list).queryByRole('option', { name: 'Shared' })).not.toBeInTheDocument();
  fireEvent.change(list, { target: { value: '12' } });
  const line = quickAdd.getByRole('textbox', { name: 'New reminder' });
  fireEvent.change(line, { target: { value: 'Check plans' } });
  fireEvent.keyDown(line, { key: 'Enter' });
  await screen.findByRole('textbox', { name: 'Reminder Check plans' });
  expect(server.reminders[0]).toEqual(expect.objectContaining({
    title: 'Check plans', list_id: 12, is_flagged: true,
  }));
});

test('empty and view-only lists cannot be used to add reminders', async () => {
  fakeServer({ lists: [] });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  expect(screen.getByText('No reminder lists yet. Use + New Reminder List to create one.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Today, 0' }));
  expect(screen.getByText('Create a reminder list to add reminders.')).toBeInTheDocument();
  unmount();
  window.localStorage.clear();

  fakeServer({ lists: [{ id: 11, name: 'Shared', is_owner: false, access: 'view' }] });
  const smart = within(await openReminders());
  fireEvent.click(smart.getByRole('button', { name: 'Today, 0' }));
  expect(screen.queryByLabelText('List for new reminder')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'New reminder' })).not.toBeInTheDocument();
});

test('the actions menu flags, snoozes, reschedules, and skips', async () => {
  fakeServer({ reminders: [
    { id: 1, title: 'Water plants', due_date: dayOffset(-1), recurrence: 'weekly' },
  ] });
  await openReminders();
  const openMenu = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'More actions for Water plants' }));
    return within(screen.getByRole('group', { name: 'Actions for Water plants' }));
  };
  fireEvent.click((await openMenu()).getByRole('button', { name: 'Flag' }));
  await waitFor(() => expect(putBodies(1)).toContainEqual({ is_flagged: true }));
  expect(await screen.findByLabelText('Flagged')).toBeInTheDocument();

  fireEvent.click((await openMenu()).getByRole('button', { name: 'Snooze 1 hour' }));
  await waitFor(() => expect(putBodies(1).some((body) => body.snoozed_until)).toBe(true));
  const snoozedUntil = new Date(putBodies(1).find((body) => body.snoozed_until).snoozed_until);
  expect(Math.abs(snoozedUntil - Date.now() - 3600000)).toBeLessThan(60000);

  // Moving one date of a repeating reminder keeps the rest of the series.
  fireEvent.click((await openMenu()).getByRole('button', { name: 'Move to tomorrow' }));
  await waitFor(() => expect(putBodies(1)).toContainEqual({ due_date: dayOffset(1), this_occurrence_only: true }));

  fireEvent.click((await openMenu()).getByRole('button', { name: 'Skip this repeat' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/1/skip', expect.objectContaining({ method: 'POST' })));
  expect(await screen.findByText(/^Skipped to /)).toBeInTheDocument();
});

test('the menu closes with Escape', async () => {
  fakeServer({ reminders: [{ id: 1, title: 'Call', due_date: dayOffset(0) }] });
  await openReminders();
  fireEvent.click(await screen.findByRole('button', { name: 'More actions for Call' }));
  expect(screen.getByRole('group', { name: 'Actions for Call' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('group', { name: 'Actions for Call' })).not.toBeInTheDocument();
});

test('the editor saves flag, priority, tags, a weekly repeat, and subtasks', async () => {
  fakeServer({ reminders: [{ id: 1, title: 'Gym', due_date: '2027-03-02' }] });
  await openReminders();
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Gym' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit reminder' }));
  fireEvent.click(dialog.getByLabelText('Flag this reminder'));
  fireEvent.change(dialog.getByLabelText('Priority'), { target: { value: 'High' } });
  fireEvent.change(dialog.getByLabelText(/^Tags/), { target: { value: '#health, fitness health' } });
  fireEvent.change(dialog.getByLabelText('Repeat'), { target: { value: 'weekly' } });
  // 2 March 2027 is a Tuesday, so Tuesday is on until other days are chosen.
  expect(dialog.getByRole('button', { name: 'Tue' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(dialog.getByRole('button', { name: 'Thu' }));
  fireEvent.change(dialog.getByRole('spinbutton'), { target: { value: '2' } });
  expect(dialog.getByText(/Repeats every 2 weeks on Tue, Thu/)).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('New subtask'), { target: { value: 'Pack shoes' } });
  fireEvent.keyDown(dialog.getByLabelText('New subtask'), { key: 'Enter' });
  expect(dialog.getByText('(0 of 1 done)')).toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'Save Reminder' }));
  await waitFor(() => expect(putBodies(1)).toHaveLength(1));
  expect(putBodies(1)[0]).toEqual(expect.objectContaining({
    is_flagged: true, priority: 'High', tags: ['health', 'fitness'], recurrence: 'weekly',
    recurrence_interval: 2, recurrence_days: [1, 3], recurrence_end: null,
    subtasks: [expect.objectContaining({ title: 'Pack shoes', done: false })],
  }));
  expect(putBodies(1)[0]).not.toHaveProperty('this_occurrence_only');
});

test('changing the date of a repeating reminder asks whether later dates move too', async () => {
  fakeServer({ reminders: [{ id: 1, title: 'Rent', due_date: '2027-01-15', recurrence: 'monthly' }] });
  await openReminders();
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Rent' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit reminder' }));
  expect(dialog.queryByText(/Change the date for/)).not.toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Due date'), { target: { value: '2027-01-18' } });
  expect(dialog.getByLabelText('This reminder only')).toBeChecked();
  fireEvent.click(dialog.getByLabelText('This and all later reminders'));
  fireEvent.click(dialog.getByRole('button', { name: 'Save Reminder' }));
  await waitFor(() => expect(putBodies(1)[0]).toEqual(expect.objectContaining({
    due_date: '2027-01-18', this_occurrence_only: false,
  })));
});

test('date shortcuts set the date and "No date" clears date, time, and repeat', async () => {
  fakeServer({ reminders: [{ id: 1, title: 'Call', due_date: '2027-01-15', due_time: '09:00:00', recurrence: 'daily' }] });
  await openReminders();
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Call' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit reminder' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Tomorrow' }));
  expect(dialog.getByLabelText('Due date')).toHaveValue(dayOffset(1));
  fireEvent.click(dialog.getByRole('button', { name: 'Make all-day' }));
  expect(dialog.getByLabelText(/Time/)).toHaveValue('');
  fireEvent.click(dialog.getByRole('button', { name: 'No date' }));
  expect(dialog.getByLabelText('Due date')).toHaveValue('');
  expect(dialog.getByLabelText('Repeat')).toHaveValue('');
  fireEvent.click(dialog.getByRole('button', { name: 'Save Reminder' }));
  await waitFor(() => expect(putBodies(1)[0]).toEqual(expect.objectContaining({
    due_date: null, due_time: null, recurrence: null,
  })));
});

test('subtask progress shows on the line and checking a step saves it without completing the reminder', async () => {
  fakeServer({ reminders: [{ id: 1, title: 'Trip', subtasks: [
    { id: 'a', title: 'Passport', done: true }, { id: 'b', title: 'Tickets', done: false },
  ] }] });
  await openReminders();
  fireEvent.click(await screen.findByRole('button', { name: 'Subtasks: 1 of 2 done' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Tickets' }));
  await waitFor(() => expect(putBodies(1)).toEqual([{ subtasks: [
    { id: 'a', title: 'Passport', done: true }, { id: 'b', title: 'Tickets', done: true },
  ] }]));
  expect(await screen.findByRole('button', { name: 'Subtasks: 2 of 2 done' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Complete Trip' })).toHaveAttribute('aria-pressed', 'false');
});

test('filters a list by tag and text, and clears filters', async () => {
  fakeServer({ reminders: [
    { id: 1, title: 'Report', tags: ['work'] },
    { id: 2, title: 'Groceries', tags: ['home'], description: 'eggs' },
  ] });
  await openReminders();
  const detail = within(screen.getByLabelText('Reminder list detail'));
  expect(detail.queryByRole('group', { name: 'Reminder filters' })).not.toBeInTheDocument();
  fireEvent.click(detail.getByRole('button', { name: 'Filter' }));
  const filters = within(detail.getByRole('group', { name: 'Reminder filters' }));
  fireEvent.change(filters.getByLabelText('Tag'), { target: { value: 'work' } });
  expect(detail.getByRole('textbox', { name: 'Reminder Report' })).toBeInTheDocument();
  expect(detail.queryByRole('textbox', { name: 'Reminder Groceries' })).not.toBeInTheDocument();
  fireEvent.change(filters.getByLabelText('Find'), { target: { value: 'eggs' } });
  expect(detail.getByText('No reminders match these filters.')).toBeInTheDocument();
  fireEvent.click(detail.getByRole('button', { name: 'Clear filters' }));
  expect(detail.getByRole('textbox', { name: 'Reminder Groceries' })).toBeInTheDocument();
  expect(detail.getByRole('button', { name: 'Filter' })).toBeInTheDocument();
});

test('sorting a smart list by priority', async () => {
  fakeServer({ reminders: [
    { id: 1, title: 'Low one', priority: 'Low' },
    { id: 2, title: 'High one', priority: 'High' },
  ] });
  const smart = within(await openReminders());
  fireEvent.click(smart.getByRole('button', { name: 'All, 2' }));
  const order = () => screen.getAllByRole('textbox', { name: /^Reminder / }).map((input) => input.value);
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'priority' } });
  expect(order()).toEqual(['High one', 'Low one']);
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'title' } });
  expect(order()).toEqual(['High one', 'Low one'].sort());
  expect(screen.getByLabelText('High priority')).toHaveTextContent('!!!');
});

test('clears completed reminders from a list with one Undo', async () => {
  const server = fakeServer({ reminders: [
    { id: 1, title: 'Old one', is_completed: true },
    { id: 2, title: 'Old two', is_completed: true },
    { id: 3, title: 'Still open' },
  ] });
  await openReminders();
  const detail = within(screen.getByLabelText('Reminder list detail'));
  fireEvent.click(await detail.findByText('More'));
  fireEvent.click(detail.getByRole('button', { name: 'Clear completed (2)' }));
  expect(await screen.findByText('Moved 2 reminders to Trash.')).toBeInTheDocument();
  expect(server.reminders.map((item) => item.title)).toEqual(['Still open']);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/2/restore', expect.objectContaining({ method: 'POST' })));
});

test('a list can be given a color', async () => {
  fakeServer({ lists: [defaultList, { id: 11, name: 'Errands', color: 'blue' }] });
  await openReminders();
  fireEvent.click(screen.getByRole('button', { name: /^Errands/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit reminder list' }));
  expect(dialog.getByLabelText('blue')).toBeChecked();
  fireEvent.click(dialog.getByLabelText('purple'));
  fireEvent.click(dialog.getByRole('button', { name: 'Save list' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminder-lists/11', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ name: 'Errands', color: 'purple' }),
  })));
});

test('notification settings are saved in this browser', async () => {
  fakeServer();
  await openReminders();
  fireEvent.click(screen.getByRole('button', { name: 'Notification settings' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Reminder notifications' }));
  expect(dialog.getByText('This browser does not support notifications.')).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Alert time for all-day reminders'), { target: { value: '07:45' } });
  fireEvent.click(dialog.getByLabelText('Silent alerts (no sound)'));
  fireEvent.click(dialog.getByLabelText(/Show alerts inside the app/));
  fireEvent.click(dialog.getByRole('button', { name: 'Save settings' }));
  expect(JSON.parse(window.localStorage.getItem('shahFamily.reminders.notificationSettings')))
    .toEqual(expect.objectContaining({ allDayTime: '07:45', silent: true, inApp: true }));
  expect(screen.queryByRole('dialog', { name: 'Reminder notifications' })).not.toBeInTheDocument();
});

test('the selected smart list is remembered between visits', async () => {
  fakeServer({ reminders: [{ id: 1, title: 'Flagged one', is_flagged: true }] });
  const smart = within(await openReminders());
  fireEvent.click(smart.getByRole('button', { name: 'Flagged, 1' }));
  expect(JSON.parse(window.localStorage.getItem('shahFamily.reminders.smartView'))).toBe('flagged');
});

test('pressing n in the reminders workspace focuses the new reminder line', async () => {
  fakeServer({ reminders: [{ id: 1, title: 'Call' }] });
  await openReminders();
  const complete = await screen.findByRole('button', { name: 'Complete Call' });
  complete.focus();
  fireEvent.keyDown(complete, { key: 'n' });
  expect(screen.getByRole('textbox', { name: 'New reminder' })).toHaveFocus();
});

test('Enter on a reminder adds new ones directly below it, one after another', async () => {
  const server = fakeServer({ reminders: [
    { id: 1, title: 'Milk', sort_order: 1 }, { id: 2, title: 'Eggs', sort_order: 2 },
  ] });
  await openReminders();
  const milk = await screen.findByRole('textbox', { name: 'Reminder Milk' });
  milk.focus();
  fireEvent.keyDown(milk, { key: 'Enter' });
  const below = screen.getByRole('textbox', { name: 'New reminder after Milk' });
  expect(below).toHaveFocus();
  // The new line sits between Milk and Eggs.
  const order = () => screen.getAllByRole('textbox').map((input) => input.getAttribute('aria-label'))
    .filter((label) => /^(Reminder |New reminder)/.test(label));
  expect(order()).toEqual(['Reminder Milk', 'New reminder after Milk', 'Reminder Eggs', 'New reminder']);
  fireEvent.change(below, { target: { value: 'Bread' } });
  fireEvent.keyDown(below, { key: 'Enter' });
  await waitFor(() => expect(server.reminders.find((item) => item.title === 'Bread')).toEqual(expect.objectContaining({ after_id: 1 })));
  // Then the next line opens below the new reminder.
  expect(await screen.findByRole('textbox', { name: 'New reminder after Bread' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'New reminder after Bread' }), { key: 'Escape' });
  expect(screen.queryByRole('textbox', { name: /^New reminder after/ })).not.toBeInTheDocument();
});

test('the last line of a list adds at the end of the list', async () => {
  const server = fakeServer({ reminders: [
    { id: 1, title: 'Milk', sort_order: 1 }, { id: 2, title: 'Eggs', sort_order: 2 },
    { id: 3, title: 'Done item', sort_order: 0, is_completed: true },
  ] });
  await openReminders();
  const line = await screen.findByRole('textbox', { name: 'New reminder' });
  fireEvent.change(line, { target: { value: 'Butter' } });
  fireEvent.keyDown(line, { key: 'Enter' });
  await waitFor(() => expect(server.reminders.find((item) => item.title === 'Butter')).toEqual(expect.objectContaining({ after_id: 2 })));
});

test('searching in the Reminder Calendar narrows the calendar to matching reminders', async () => {
  const today = dayOffset(0);
  fakeServer({ reminders: [
    { id: 1, title: 'Dentist visit', due_date: today },
    { id: 2, title: 'Buy flowers', due_date: today },
    { id: 3, title: 'Undated dentist forms' },
  ] });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: 'Reminder Calendar' }));
  const search = await screen.findByPlaceholderText('Search the calendar...');
  expect(await screen.findByRole('heading', { name: 'Buy flowers' })).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'dentist' } });
  // Stays in the calendar: only the matching dated reminder is shown.
  expect(screen.getByRole('heading', { name: 'Dentist visit' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Buy flowers' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Search results' })).not.toBeInTheDocument();
  expect(screen.getByText('1 result')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'zzz' } });
  expect(screen.getByText('No matching reminders on this date.')).toBeInTheDocument();
});

test('private lists are not labelled as shared with you', async () => {
  fakeServer({ lists: [{ ...defaultList, is_owner: true }, { id: 11, name: 'From Mom', is_owner: false, access: 'edit' }] });
  await openReminders();
  expect(screen.queryByText('Everyone in your family can see this list.')).not.toBeInTheDocument();
  expect(screen.queryByText(/Shared with you/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^From Mom/ }));
  expect(await screen.findByText('Shared with you.')).toBeInTheDocument();
});

test('Today labels both its groups when there are overdue reminders', async () => {
  fakeServer({ reminders: [
    { id: 1, title: 'Late one', due_date: dayOffset(-2) },
    { id: 2, title: 'Due now', due_date: dayOffset(0) },
  ] });
  const smart = within(await openReminders());
  fireEvent.click(smart.getByRole('button', { name: 'Today, 2' }));
  const detail = within(screen.getByLabelText('Reminder list detail'));
  expect(within(detail.getByRole('region', { name: 'Overdue' })).getByRole('heading', { name: 'Overdue' })).toBeInTheDocument();
  expect(within(detail.getByRole('region', { name: 'Today' })).getByRole('heading', { name: 'Today' })).toBeInTheDocument();
  // With nothing overdue, the only group does not repeat the page title.
  fireEvent.click(detail.getByRole('button', { name: 'Complete Late one' }));
  await waitFor(() => expect(within(detail.getByRole('region', { name: 'Today' })).queryByRole('heading')).not.toBeInTheDocument());
});
