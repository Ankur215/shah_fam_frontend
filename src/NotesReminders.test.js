import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import NotesReminders from './NotesReminders';
import { answerConfirmation } from './confirmTestHelpers';

// Main Notes / Reminders / Habits tab. Matching by role alone is ambiguous
// because the Notes section also has a "Notes" sub-tab.
function mainTab(name) {
  return within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name });
}

// Data has loaded once the search box is enabled; it stays disabled until then.
async function waitForLoad() {
  await waitFor(() => expect(screen.getByLabelText('Search notes and reminders')).toBeEnabled());
}

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

const note = {
  id: 1, title: 'Family recipes', content: 'Soup for everyone', tags: ['food'],
  group_name: 'Family', is_pinned: true, updated_at: '2026-01-01T12:00:00',
};
const reminder = {
  id: 2, title: 'Call home', list_id: 10, description: 'Ask about the recipe',
  due_date: '2028-01-15', due_time: '10:30:00', priority: 'High',
  is_completed: false, recurrence: null, snoozed_until: null,
};
const defaultList = { id: 10, name: 'Reminders', description: '', is_default: true };

afterEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
});

test('offers retry instead of showing empty data when initial loading fails', async () => {
  let fail = true;
  global.fetch = jest.fn((url) => Promise.resolve(
    fail && url === '/api/notes' ? response({ error: 'Offline' }, 503) : response([])
  ));
  render(<NotesReminders />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load notes and reminders: Offline');
  expect(screen.getByLabelText('Search notes and reminders')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Note' })).toBeDisabled();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }));
  await waitFor(() => expect(screen.getByText('No notes yet. Create one to get started!')).toBeVisible());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Note' })).toBeEnabled();
});

test('reports a successful reminder save separately from a failed refresh', async () => {
  let failRefresh = false;
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/reminders' && options?.method === 'POST') {
      failRefresh = true;
      return Promise.resolve(response({ id: 8 }, 201));
    }
    return Promise.resolve(failRefresh && url === '/api/notes'
      ? response({ error: 'Offline' }, 503) : response(url === '/api/reminder-lists' ? [defaultList] : []));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const line = await screen.findByRole('textbox', { name: 'New reminder' });
  fireEvent.change(line, { target: { value: 'Call home' } });
  fireEvent.keyDown(line, { key: 'Enter' });
  expect(await screen.findByRole('alert')).toHaveTextContent('Change saved, but the lists could not be refreshed: Offline');
  failRefresh = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(global.fetch.mock.calls.filter(([url, options]) =>
    url === '/api/reminders' && options?.method === 'POST')).toHaveLength(1);
});

test('keeps a saved note and offers a list refresh when the follow-up request fails', async () => {
  let failRefresh = false;
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/notes' && options?.method === 'POST') {
      failRefresh = true;
      return Promise.resolve(response({ id: 11 }, 201));
    }
    return Promise.resolve(failRefresh && url === '/api/notes'
      ? response({ error: 'Offline' }, 503) : response([]));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(screen.getByRole('button', { name: 'Note' }));
  fireEvent.change(await screen.findByPlaceholderText('Note title'), { target: { value: 'Plans' } });
  expect(await screen.findByRole('alert', {}, { timeout: 3000 }))
    .toHaveTextContent('Note saved, but the list could not be refreshed: Offline');
  expect(screen.queryByText(/Failed to save note/)).not.toBeInTheDocument();
  failRefresh = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(global.fetch.mock.calls.filter(([url, options]) =>
    url === '/api/notes' && options?.method === 'POST')).toHaveLength(1);
});

test('keeps new note and reminder actions below the tabs across views', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  const { container } = render(<NotesReminders />);
  await waitForLoad();
  const toolbar = container.querySelector('.search-toolbar');
  expect(screen.getByRole('heading', { name: 'Daily Planner', level: 1 }))
    .toHaveClass('visually-hidden');
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await within(toolbar).findByRole('button', { name: 'Reminder List' }));
  expect(screen.getByRole('dialog', { name: 'New reminder list' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close form' }));
  expect(within(toolbar).queryByRole('button', { name: 'Reminder' })).not.toBeInTheDocument();
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(await within(toolbar).findByRole('button', { name: 'Note' }));
  expect(await screen.findByRole('dialog', { name: 'Rename note' })).toBeInTheDocument();
});

test('shows only the relevant creation action in notes and reminder sections', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  render(<NotesReminders />);
  await waitForLoad();
  const nav = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }));
  expect(screen.getByRole('button', { name: 'Note' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reminder' })).not.toBeInTheDocument();

  fireEvent.click(nav.getByRole('button', { name: 'Notes' }));
  fireEvent.click(screen.getByRole('button', { name: 'Starred' }));
  expect(screen.getByRole('button', { name: 'Note' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reminder' })).not.toBeInTheDocument();

  fireEvent.click(nav.getByRole('button', { name: 'Reminders' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reminder Calendar' }));
  expect(screen.queryByRole('button', { name: 'Reminder List' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reminder' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Note' })).not.toBeInTheDocument();

  fireEvent.click(within(screen.getByRole('navigation', { name: 'Reminders sections' })).getByRole('button', { name: 'Trash' }));
  expect(screen.queryByRole('button', { name: 'Note' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reminder' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Search notes and reminders')).toBeInTheDocument();
  expect(screen.getByText('Trash is empty.')).toBeInTheDocument();

  fireEvent.click(nav.getByRole('button', { name: 'Notes' }));
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notes sections' })).getByRole('button', { name: 'Trash' }));
  expect(screen.queryByRole('button', { name: 'Note' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reminder' })).not.toBeInTheDocument();
  expect(screen.getByText('Trash is empty.')).toBeInTheDocument();
});

test('searching from the Reminders tab shows matching reminders in the reminders layout', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/notes' ? [note] : url === '/api/reminders' ? [{ ...reminder, list_id: 10, tags: ['family'] }]
      : url === '/api/reminder-lists' ? [defaultList] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Reminders'));
  const searchBox = screen.getByLabelText('Search notes and reminders');
  expect(searchBox).toHaveAttribute('placeholder', 'Search reminders...');
  // Matches the reminder's notes; shown as an editable line grouped under its list.
  fireEvent.change(searchBox, { target: { value: 'recipe' } });
  const detail = within(screen.getByLabelText('Reminder list detail'));
  expect(detail.getByRole('heading', { name: 'Search results' })).toBeInTheDocument();
  expect(detail.getByRole('list', { name: 'Reminders reminders' })).toBeInTheDocument();
  expect(detail.getByRole('textbox', { name: 'Reminder Call home' })).toBeInTheDocument();
  expect(detail.getByRole('button', { name: 'Filter' })).toBeInTheDocument();
  expect(screen.queryByText('Family recipes')).not.toBeInTheDocument();
  expect(screen.getByText('1 result')).toBeInTheDocument();
  // Tags match with or without #.
  fireEvent.change(searchBox, { target: { value: '#family' } });
  expect(detail.getByRole('textbox', { name: 'Reminder Call home' })).toBeInTheDocument();
  fireEvent.change(searchBox, { target: { value: 'food' } });
  expect(detail.getByText('No matching reminders.')).toBeInTheDocument();
  expect(screen.getByText('0 results')).toBeInTheDocument();
  // Choosing a smart list clears the search.
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Smart lists' })).getByRole('button', { name: /^All,/ }));
  expect(searchBox).toHaveValue('');
});

test('searching in Trash looks only through that Trash', async () => {
  const trashed = { ...note, id: 8, title: 'Old recipe ideas', content: 'Spicy soup', tags: [] };
  const trashedReminder = { ...reminder, id: 9, title: 'Return recipe book' };
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/notes' ? [note] : url === '/api/notes?trash=true' ? [trashed]
      : url === '/api/reminders' ? [reminder] : url === '/api/reminders?trash=true' ? [trashedReminder] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notes sections' })).getByRole('button', { name: 'Trash' }));
  const search = screen.getByLabelText('Search notes and reminders');
  expect(search).toHaveAttribute('placeholder', 'Search notes in Trash...');
  // Matches only trashed notes: not active notes, not reminders.
  fireEvent.change(search, { target: { value: 'recipe' } });
  expect(screen.getByRole('heading', { name: 'Old recipe ideas' })).toBeInTheDocument();
  expect(screen.queryByText('Family recipes')).not.toBeInTheDocument();
  expect(screen.queryByText('Return recipe book')).not.toBeInTheDocument();
  expect(screen.getByText('1 result')).toBeInTheDocument();
  // Note text is searched too.
  fireEvent.change(search, { target: { value: 'spicy' } });
  expect(screen.getByRole('heading', { name: 'Old recipe ideas' })).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'zzz' } });
  expect(screen.getByText('Nothing in Trash matches your search.')).toBeInTheDocument();

  // Reminders Trash searches trashed reminders only.
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(within(await screen.findByRole('navigation', { name: 'Reminders sections' })).getByRole('button', { name: 'Trash' }));
  await waitFor(() => expect(screen.getByLabelText('Search notes and reminders')).toHaveAttribute('placeholder', 'Search reminders in Trash...'));
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: 'recipe' } });
  expect(screen.getByRole('heading', { name: 'Return recipe book' })).toBeInTheDocument();
  expect(screen.queryByText('Call home')).not.toBeInTheDocument();
  expect(screen.queryByText('Old recipe ideas')).not.toBeInTheDocument();
});

test('the Reminder Calendar shows a selected day\'s reminders without editing actions', async () => {
  const now = new Date();
  const day15 = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-15`;
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/reminders' ? [
    { ...reminder, id: 2, title: 'Call home', due_date: day15 },
    { ...reminder, id: 3, title: 'Paid bills', due_date: day15, is_completed: true },
  ] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(screen.getByRole('button', { name: 'Reminder Calendar' }));
  fireEvent.click(screen.getByRole('button', { name: /\b15, .*2 reminders$/ }));
  expect(screen.getByRole('heading', { name: 'Call home' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Paid bills' }).closest('article')).toHaveTextContent('Completed');
  const day = within(screen.getByRole('heading', { name: 'Call home' }).closest('section'));
  expect(day.queryAllByRole('button')).toEqual([]);
  for (const name of ['Add reminder', 'Reminder List']) {
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  }
});

test('auto-saves a new note and uses its id for subsequent edits', async () => {
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/notes' && options?.method === 'POST') return Promise.resolve(response({ id: 11 }, 201));
    if (url === '/api/notes/11' && options?.method === 'PUT') return Promise.resolve(response({ id: 11 }));
    return Promise.resolve(response([]));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(screen.getByRole('button', { name: 'Note' }));
  fireEvent.change(await screen.findByPlaceholderText('Note title'), { target: { value: 'Plans' } });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ title: 'Plans', content: '', tags: [], group_name: null }),
  })), { timeout: 3000 });
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'));
  const content = screen.getByRole('textbox', { name: 'Note content' });
  act(() => content.focus());
  userEvent.type(content, 'Remember this', { skipClick: true });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/11', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ title: 'Plans', content: 'Remember this', tags: [], group_name: null }),
  })), { timeout: 3000 });
  await waitFor(() => expect(global.fetch.mock.calls.filter(([url, options]) =>
    url === '/api/notes' && !options?.method)).toHaveLength(3));
  expect(global.fetch.mock.calls.filter(([url]) => url === '/api/notes?trash=true')).toHaveLength(1);
  expect(global.fetch.mock.calls.filter(([url]) => url === '/api/reminder-lists?trash=true')).toHaveLength(1);
});

test('displays grouped notes and lets users assign an existing or new group', async () => {
  const ungrouped = { ...note, id: 4, title: 'Unsorted', group_name: null };
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 1 }));
    return Promise.resolve(response(url === '/api/notes' ? [note, ungrouped] : []));
  });
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const tabs = within(screen.getByRole('navigation', { name: 'Note groups' }));
  expect(tabs.getByRole('button', { name: 'All, 2 notes' })).toHaveAttribute('aria-pressed', 'true');
  expect(tabs.getByRole('button', { name: 'Ungrouped, 1 note' })).toBeInTheDocument();
  fireEvent.click(tabs.getByRole('button', { name: 'Family, 1 note' }));
  const familySection = screen.getByRole('region', { name: 'Family notes' });
  expect(within(familySection).queryByText('Unsorted')).not.toBeInTheDocument();
  fireEvent.click(within(familySection).getByRole('button', { name: /^Family recipes/ }));
  fireEvent.click(screen.getByText('More'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit group' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add or edit group' });
  const groupInput = within(dialog).getByLabelText(/Group.*choose an existing group/i);
  expect(groupInput).toHaveValue('Family');
  expect(document.getElementById(groupInput.getAttribute('list')).querySelector('option[value="Family"]')).toBeInTheDocument();
  fireEvent.change(groupInput, { target: { value: 'Trips' } });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({
    method: 'PUT',
    body: expect.stringContaining('"group_name":"Trips"'),
  })), { timeout: 3000 });
});

test('edits tags from the More menu and preserves changes if saving fails', async () => {
  const second = { ...note, id: 4, title: 'Packing list', tags: ['travel'] };
  let fail = true;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(fail ? response({ error: 'Save failed' }, 503) : response({ id: 4 }));
    return Promise.resolve(response(url === '/api/notes' ? [note, second] : []));
  });
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(screen.getByRole('button', { name: /^Packing list/ }));
  fireEvent.click(screen.getByText('More'));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit tags' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add or edit tags' });
  const tags = within(dialog).getByLabelText(/Tags.*comma-separated/i);
  expect(tags).toHaveValue('travel');
  fireEvent.change(tags, { target: { value: 'travel, family' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  expect(await within(dialog).findByText('Failed to save note: Save failed')).toBeInTheDocument();
  expect(tags).toHaveValue('travel, family');
  fail = false;
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add or edit tags' })).not.toBeInTheDocument());
  expect(global.fetch).toHaveBeenCalledWith('/api/notes/4', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('"tags":["travel","family"]'),
  }));
});

test('auto-saves tags from the More menu without pressing Done', async () => {
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: 1 } : url === '/api/notes' ? [note] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(screen.getByText('More'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add or edit tags' });
  fireEvent.change(within(dialog).getByLabelText(/Tags.*comma-separated/i), { target: { value: 'food, family' } });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('"tags":["food","family"]'),
  })), { timeout: 3000 });
  expect(within(dialog).getByRole('status')).toHaveTextContent('Saved');
});

test('dismisses note options with Escape', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note] : [])));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const trigger = screen.getByRole('button', { name: 'Options for Family recipes' });
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger).toHaveFocus();
});

test('renames a note from its options and updates the note list', async () => {
  let currentNote = note;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      currentNote = { ...currentNote, ...JSON.parse(options.body) };
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [currentNote] : []));
  });
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  expect(screen.queryByPlaceholderText('Note title')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Rename' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rename note' });
  const title = within(dialog).getByLabelText('Title');
  expect(title).toHaveValue('Family recipes');
  fireEvent.change(title, { target: { value: 'Our recipes' } });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('"title":"Our recipes"'),
  })), { timeout: 3000 });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rename note' })).not.toBeInTheDocument());
  expect(within(screen.getByLabelText('Note list')).getByText('Our recipes')).toBeInTheDocument();
  const editor = screen.getByLabelText('Note editor');
  expect(within(editor).queryByRole('heading', { name: 'Our recipes' })).not.toBeInTheDocument();
  expect(within(editor).queryByText('Note', { selector: 'label' })).not.toBeInTheDocument();
  expect(within(editor).getByRole('textbox', { name: 'Note content' })).toBeInTheDocument();
});

test('keeps the rename dialog open when the title is empty', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note] : [])));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(await screen.findByRole('button', { name: 'Rename' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rename note' });
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: ' ' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  expect(await within(dialog).findByText('Failed to save note: Add a title before saving your note.')).toBeInTheDocument();
  expect(within(dialog).getByLabelText('Title')).toHaveValue(' ');
  expect(global.fetch).not.toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({ method: 'PUT' }));
});

test('asks for a title when creating a note in the notes workspace', async () => {
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'POST' ? { id: 11 } : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(screen.getByRole('button', { name: 'Note' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rename note' });
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'New plans' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes', expect.objectContaining({
    method: 'POST', body: expect.stringContaining('"title":"New plans"'),
  })));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rename note' })).not.toBeInTheDocument());
  expect(within(screen.getByLabelText('Note editor')).getByRole('textbox', { name: 'Note content' })).toBeInTheDocument();
});

test('an untitled draft can be named from the title above the note', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(screen.getByRole('button', { name: 'Note' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rename note' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rename note' })).not.toBeInTheDocument());
  const title = screen.getByRole('textbox', { name: 'Note title' });
  expect(title).toHaveValue('');
  expect(title).toHaveAttribute('placeholder', 'Add a title');
  fireEvent.change(title, { target: { value: 'Groceries' } });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes', expect.objectContaining({
    method: 'POST', body: expect.stringContaining('"title":"Groceries"'),
  })), { timeout: 3000 });
});

test('saves edits before switching notes and keeps the editor open on failure', async () => {
  const second = { ...note, id: 4, title: 'Packing list', content: 'Shoes' };
  let fail = true;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      return Promise.resolve(fail ? response({ error: 'Save failed' }, 503) : response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [note, second] : []));
  });
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(screen.getByText('Headings'));
  fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
  fireEvent.click(screen.getByRole('button', { name: /^Packing list/ }));
  expect(await screen.findByText('Failed to save note: Save failed')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument();
  expect(within(content).getByRole('heading', { name: 'Soup for everyone' })).toBeInTheDocument();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: /^Packing list/ }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note content' })).toHaveTextContent('Shoes'));
});

test('renders existing formatting and saves checklist changes directly in the editor', async () => {
  const formatted = { ...note, content: '# Heading\n- [ ] Milk\n- [x] Eggs' };
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: 1 } : url === '/api/notes' ? [formatted] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(content).getByRole('heading', { name: 'Heading' })).toBeInTheDocument();
  const checkbox = within(content).getByRole('checkbox', { name: /Milk/ });
  fireEvent.click(checkbox);
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('[x] Milk'),
  })), { timeout: 3000 });
});

test('applies formatting in place and automatically saves it', async () => {
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: 1 } : url === '/api/notes' ? [note] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(screen.getByText('Headings'));
  fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
  expect(within(content).getByRole('heading', { name: 'Soup for everyone' })).toBeInTheDocument();
  expect(within(content).queryByRole('button', { name: 'Collapse section Soup for everyone' })).not.toBeInTheDocument();
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('## Soup for everyone'),
  })), { timeout: 3000 });
});

test('groups headings, lists, and text styles into separate menus', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const toolbar = await screen.findByRole('toolbar', { name: 'Note formatting' });
  const headingMenu = within(toolbar).getByText('Headings').closest('details');
  const listMenu = within(toolbar).getByText('Lists').closest('details');
  const styleMenu = within(toolbar).getByText('Text styles').closest('details');
  fireEvent.click(within(toolbar).getByText('Headings'));
  expect(within(headingMenu).getAllByRole('button').map((button) => button.textContent))
    .toEqual(['Title', 'Heading', 'Subheading',
      'Body', 'Blockquote', 'Code block', 'Divider']);
  fireEvent.click(within(toolbar).getByText('Lists'));
  await waitFor(() => expect(headingMenu).not.toHaveAttribute('open'));
  expect(within(listMenu).getAllByRole('button').map((button) => button.textContent))
    .toEqual(['Bullets', 'Numbers', 'Checklist', 'Indent', 'Outdent', 'Move checked to bottom', 'Convert checklist to bullets']);
  // Indent and Outdent are only in the Lists menu, not loose in the toolbar.
  expect(within(toolbar).getAllByRole('button', { name: /^(Indent|Outdent)$/ })).toHaveLength(2);
  fireEvent.click(within(toolbar).getByText('Text styles'));
  await waitFor(() => expect(listMenu).not.toHaveAttribute('open'));
  expect(within(styleMenu).getByRole('button', { name: 'Bold' })).toBeInTheDocument();
  expect(within(styleMenu).getByRole('button', { name: 'Underline' })).toBeInTheDocument();
});

test('highlights formatting at the current text selection', async () => {
  const formatted = { ...note, content: '## Heading\n\nPlain and **bold**\n\n- List item' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  const toolbar = screen.getByRole('toolbar', { name: 'Note formatting' });
  async function selectText(element) {
    await act(async () => {
      content.focus();
      const range = document.createRange();
      range.selectNodeContents(element);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  }

  await selectText(within(content).getByRole('heading', { name: 'Heading' }));
  fireEvent.click(within(toolbar).getByText('Headings'));
  expect(within(toolbar).getByRole('button', { name: 'Heading' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(toolbar).getByRole('button', { name: 'Title' })).toHaveAttribute('aria-pressed', 'false');
  expect(within(toolbar).getByRole('button', { name: 'Divider' })).not.toHaveAttribute('aria-pressed');

  await selectText(content.querySelector('strong'));
  fireEvent.click(within(toolbar).getByText('Text styles'));
  expect(within(toolbar).getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(toolbar).getByRole('button', { name: 'Italic' })).toHaveAttribute('aria-pressed', 'false');

  await selectText(content.querySelector('p').firstChild);
  expect(within(toolbar).getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'false');
  await selectText(within(content).getByText('List item'));
  fireEvent.click(within(toolbar).getByText('Lists'));
  expect(within(toolbar).getByRole('button', { name: 'Bullets' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(toolbar).getByRole('button', { name: 'Numbers' })).toHaveAttribute('aria-pressed', 'false');
});

test('dismisses formatting menus on outside pointer press or Escape', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const toolbar = await screen.findByRole('toolbar', { name: 'Note formatting' });
  const summary = within(toolbar).getByText('Headings');
  const menu = summary.closest('details');
  fireEvent.click(summary);
  fireEvent.pointerDown(within(toolbar).getByRole('button', { name: 'Title' }));
  expect(menu).toHaveAttribute('open');
  fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Note content' }));
  expect(menu).not.toHaveAttribute('open');
  fireEvent.click(summary);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(menu).not.toHaveAttribute('open');
  expect(summary).toHaveFocus();
});

test.each([
  ...['Title', 'Heading', 'Subheading', 'Body', 'Blockquote', 'Code block', 'Divider'].map((option) => ['Headings', option]),
  ...['Bullets', 'Numbers', 'Checklist'].map((option) => ['Lists', option]),
  ...['Bold', 'Italic', 'Underline', 'Strikethrough'].map((option) => ['Text styles', option]),
])(
  'closes the %s menu after selecting %s', async (group, option) => {
    global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note] : [])));
    render(<NotesReminders />);
    await screen.findByText('Family recipes');
    fireEvent.click(mainTab('Notes'));
    const toolbar = await screen.findByRole('toolbar', { name: 'Note formatting' });
    const content = await screen.findByRole('textbox', { name: 'Note content' });
    fireEvent.click(content);
    const summary = within(toolbar).getByText(group);
    const menu = summary.closest('details');
    fireEvent.click(summary);
    expect(menu).toHaveAttribute('open');
    fireEvent.click(within(toolbar).getByRole('button', { name: option }));
    expect(menu).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(menu).toHaveAttribute('open');
  }
);

test.each([
  ['Bullets', 'ul'],
  ['Numbers', 'ol'],
])('saves and reopens %s', async (option, tag) => {
  let savedContent = '**Soup** <literal>';
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Lists'));
  fireEvent.click(screen.getByRole('button', { name: option }));
  await waitFor(() => expect(savedContent).not.toBe('**Soup** <literal>'), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  const list = reopened.querySelector(tag);
  expect(list).toHaveTextContent('Soup <literal>');
  expect(list.querySelector('strong')).toHaveTextContent('Soup');
  act(() => reopened.focus());
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Lists'));
  expect(screen.getByRole('button', { name: option })).toHaveAttribute('aria-pressed', 'true');
});

test('switches an existing list type without removing its items', async () => {
  const formatted = { ...note, content: '- First\n- Second' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'First');
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Lists'));
  expect(screen.getByRole('button', { name: 'Bullets' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Numbers' }));
  expect(content.querySelector('ol')).toBeInTheDocument();
  expect(content.querySelectorAll('li')).toHaveLength(2);
});

test('switches the list type when all text in a list is selected', async () => {
  const formatted = { ...note, content: '- First\n- Second' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await act(async () => {
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(content.querySelector('ul'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Lists'));
  fireEvent.click(screen.getByRole('button', { name: 'Numbers' }));
  expect(content.querySelector('ol')).toBeInTheDocument();
  expect(content.querySelectorAll('li')).toHaveLength(2);
});

const hierarchyListTypes = [
  ['bullets', 'bulletList', 'listItem', 'ul'],
  ['numbering', 'orderedList', 'listItem', 'ol'],
  ['checklists', 'taskList', 'taskItem', 'ul[data-type="taskList"]'],
];

test.each([
  ['Bullets', 'bulletList', { bulletStyle: 'square' }, 'ul'],
  ['Numbers', 'orderedList', { type: 'I' }, 'ol'],
])('%s is active for a saved styled list and toggles it off', async (option, type, attrs, selector) => {
  const document = { type: 'doc', content: [{
    type, attrs, content: [hierarchyItem('listItem', 'Item')],
  }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Item' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Item');
  const toolbar = screen.getByRole('toolbar', { name: 'Note formatting' });
  fireEvent.click(within(toolbar).getByText('Lists'));
  const button = within(toolbar).getByRole('button', { name: option });
  expect(button).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(button);
  expect(content.querySelector(selector)).not.toBeInTheDocument();
  expect(content).toHaveTextContent('Item');
});

// Checked state of the "Child" task checkbox in `container`, or null when Child is not a task item.
function childTaskChecked(container) {
  return within(container).queryByRole('checkbox', { name: /^Task item checkbox for Child/ })?.checked ?? null;
}

function hierarchyItem(itemType, text, nested = []) {
  return {
    type: itemType,
    ...(itemType === 'taskItem' ? { attrs: { checked: text === 'Child' } } : {}),
    content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }, ...nested],
  };
}

async function selectHierarchyText(content, text, selectAll = false, atStart = false) {
  await act(async () => {
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(within(content).getByText(text, { selector: 'p' }));
    if (!selectAll) range.collapse(atStart);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

test.each(hierarchyListTypes)('indents and outdents whole %s items and preserves descendants after reopening', async (_label, listType, itemType, selector) => {
  const grandchild = { type: listType, content: [hierarchyItem(itemType, 'Grandchild')] };
  const document = { type: 'doc', content: [{
    type: listType, content: [hierarchyItem(itemType, 'Parent'), hierarchyItem(itemType, 'Child', [grandchild])],
  }] };
  let savedContent = '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent\nChild\nGrandchild' });
  let saved = false;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      saved = true;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  const toolbar = screen.getByRole('toolbar', { name: 'Note formatting' });
  await selectHierarchyText(content, 'Child');
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Indent' }));
  expect(content.querySelectorAll(selector)).toHaveLength(3);
  expect(within(content.querySelector(`${selector} ${selector}`)).getByText('Grandchild')).toBeInTheDocument();
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Outdent' }));
  expect(content.querySelectorAll(selector)).toHaveLength(2);
  expect(within(content.querySelector(`${selector} ${selector}`)).getByText('Grandchild')).toBeInTheDocument();
  fireEvent.keyDown(content, { key: 'Tab' });
  expect(content.querySelectorAll(selector)).toHaveLength(3);
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  expect(content.querySelectorAll(selector)).toHaveLength(2);
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Indent' }));
  await waitFor(() => expect(saved).toBe(true), { timeout: 3000 });
  expect(savedContent).toMatch(/^<!-- shah-family-note-format:2 -->/);
  expect(savedContent).toContain('"Grandchild"');
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(reopened.querySelectorAll(selector)).toHaveLength(3);
  expect(reopened).toHaveTextContent('Grandchild');
  expect(childTaskChecked(reopened)).toBe(itemType === 'taskItem' ? true : null);
});

test.each([
  ['default bullets', 'bulletList', {}, 'ul', 'circle'],
  ['hollow bullets', 'bulletList', { bulletStyle: 'circle' }, 'ul', 'square'],
  ['square bullets', 'bulletList', { bulletStyle: 'square' }, 'ul', 'disc'],
  ['default numbering', 'orderedList', {}, 'ol', 'a'],
  ['explicit decimal numbering', 'orderedList', { type: '1' }, 'ol', 'a'],
  ['lowercase letter numbering', 'orderedList', { type: 'a' }, 'ol', 'A'],
  ['uppercase letter numbering', 'orderedList', { type: 'A' }, 'ol', 'i'],
  ['lowercase Roman numbering', 'orderedList', { type: 'i' }, 'ol', 'I'],
  ['uppercase Roman numbering', 'orderedList', { type: 'I' }, 'ol', null],
])('a newly indented %s list uses the expected marker style', async (_label, listType, attrs, selector, style) => {
  const document = { type: 'doc', content: [{
    type: listType, attrs, content: [hierarchyItem('listItem', 'Parent'), hierarchyItem('listItem', 'Child')],
  }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Tab' });
  const nested = content.querySelector(`${selector} ${selector}`);
  expect(listType === 'bulletList' ? nested.style.listStyleType : nested.getAttribute('type')).toBe(style);
});

test('advances bullet styles across levels and preserves them after reopening', async () => {
  const document = { type: 'doc', content: [{
    type: 'bulletList', content: [
      hierarchyItem('listItem', 'Parent'), hierarchyItem('listItem', 'Child'),
      hierarchyItem('listItem', 'Grandchild'), hierarchyItem('listItem', 'Great-grandchild'),
    ],
  }] };
  let savedContent = '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child Grandchild Great-grandchild' });
  let saved = false;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      saved = true;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  const toolbar = screen.getByRole('toolbar', { name: 'Note formatting' });
  for (const [text, levels] of [['Child', 1], ['Grandchild', 2], ['Great-grandchild', 3]]) {
    await selectHierarchyText(content, text);
    for (let level = 0; level < levels; level += 1) {
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Indent' }));
    }
  }
  const styles = () => Array.from(content.querySelectorAll('ul')).map((list) => list.style.listStyleType || 'disc');
  expect(styles()).toEqual(['disc', 'circle', 'square', 'disc']);
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  expect(within(content).getByText('Great-grandchild').closest('ul').style.listStyleType).toBe('square');
  fireEvent.keyDown(content, { key: 'Tab' });
  expect(styles()).toEqual(['disc', 'circle', 'square', 'disc']);
  await waitFor(() => expect(saved).toBe(true), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(Array.from(reopened.querySelectorAll('ul')).map((list) => list.style.listStyleType || 'disc'))
    .toEqual(['disc', 'circle', 'square', 'disc']);
});

test('preserves a saved nested bullet style when outdenting', async () => {
  const nested = { type: 'bulletList', attrs: { bulletStyle: 'square' }, content: [hierarchyItem('listItem', 'Child')] };
  const document = { type: 'doc', content: [{
    type: 'bulletList', content: [hierarchyItem('listItem', 'Parent', [nested])],
  }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  const childList = within(content).getByText('Child', { selector: 'p' }).closest('ul');
  expect(childList.parentElement).toBe(content);
  expect(childList.style.listStyleType).toBe('square');
});

test('advances numbering across levels and preserves it after reopening', async () => {
  const labels = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];
  const document = { type: 'doc', content: [{
    type: 'orderedList', content: labels.map((label) => hierarchyItem('listItem', label)),
  }] };
  let savedContent = '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: labels.join(' ') });
  let saved = false;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      saved = true;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  const toolbar = screen.getByRole('toolbar', { name: 'Note formatting' });
  for (let index = 1; index < labels.length; index += 1) {
    await selectHierarchyText(content, labels[index]);
    for (let level = 0; level < index; level += 1) {
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Indent' }));
    }
  }
  const styles = () => Array.from(content.querySelectorAll('ol')).map((list) => list.getAttribute('type'));
  expect(styles()).toEqual([null, 'a', 'A', 'i', 'I', null]);
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  expect(within(content).getByText('Sixth').closest('ol')).toHaveAttribute('type', 'I');
  fireEvent.keyDown(content, { key: 'Tab' });
  expect(styles()).toEqual([null, 'a', 'A', 'i', 'I', null]);
  fireEvent.keyDown(content, { key: 'Enter' });
  expect(content.querySelectorAll('ol')[5].children).toHaveLength(2);
  await waitFor(() => expect(saved).toBe(true), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(Array.from(reopened.querySelectorAll('ol')).map((list) => list.getAttribute('type')))
    .toEqual([null, 'a', 'A', 'i', 'I', null]);
  expect(reopened.querySelectorAll('ol')[5].children).toHaveLength(2);
});

test('preserves a saved nested numbering style when outdenting', async () => {
  const nested = { type: 'orderedList', attrs: { type: 'I' }, content: [hierarchyItem('listItem', 'Child')] };
  const document = { type: 'doc', content: [{
    type: 'orderedList', content: [hierarchyItem('listItem', 'Parent', [nested])],
  }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  const childList = within(content).getByText('Child', { selector: 'p' }).closest('ol');
  expect(childList.parentElement).toBe(content);
  expect(childList).toHaveAttribute('type', 'I');
});

test.each(hierarchyListTypes)('creates a sibling and exits an empty %s list item with Enter', async (_label, listType, itemType, selector) => {
  const nested = { type: listType, content: [hierarchyItem(itemType, 'Child')] };
  const document = { type: 'doc', content: [{ type: listType, content: [hierarchyItem(itemType, 'Parent', [nested])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent\nChild' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Enter' });
  expect(content.querySelector(`${selector} ${selector}`).children).toHaveLength(2);
  fireEvent.keyDown(content, { key: 'Enter' });
  expect(content.querySelector(`${selector} ${selector}`).children).toHaveLength(1);
  expect(content.querySelector(selector).children).toHaveLength(2);
  fireEvent.keyDown(content, { key: 'Enter' });
  expect(content.querySelector(selector).children).toHaveLength(1);
  expect(content.querySelector(':scope > p')).toBeInTheDocument();
});

test.each([
  ['checklist within bullets', 'bulletList', 'listItem', 'taskList', 'taskItem', 'ul[data-type="taskList"]'],
  ['bullets within a checklist', 'taskList', 'taskItem', 'bulletList', 'listItem', 'ul:not([data-type])'],
])('Enter exits an empty %s item without losing its sibling', async (_label, outerType, outerItem, innerType, innerItem, selector) => {
  const nested = { type: innerType, content: [hierarchyItem(innerItem, 'Child')] };
  const document = { type: 'doc', content: [{ type: outerType, content: [hierarchyItem(outerItem, 'Parent', [nested])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Enter' });
  expect(content.querySelector(selector).children).toHaveLength(2);
  fireEvent.keyDown(content, { key: 'Enter' });
  expect(content.querySelector(selector).children).toHaveLength(1);
  expect(content).toHaveTextContent('Child');
  const selectionNode = window.getSelection().anchorNode;
  const selectionElement = selectionNode.nodeType === 1 ? selectionNode : selectionNode.parentElement;
  expect(selectionElement.closest(selector)).toBeNull();
});

test('Enter on an empty parent retains its nested items', async () => {
  const nested = { type: 'taskList', content: [hierarchyItem('taskItem', 'Child')] };
  const savedDocument = { type: 'doc', content: [{ type: 'bulletList', content: [hierarchyItem('listItem', '', [nested])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document: savedDocument, markdown: 'Child' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await act(async () => {
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(content.querySelector('li > p'));
    range.collapse(true);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  fireEvent.keyDown(content, { key: 'Enter' });
  expect(within(content).getByRole('checkbox', { name: /^Task item checkbox for Child/ })).toBeChecked();
});

test.each([
  ...hierarchyListTypes.map(([label, listType, itemType]) => [label, listType, itemType, listType, itemType]),
  ['checklist within bullets', 'bulletList', 'listItem', 'taskList', 'taskItem'],
  ['bullets within a checklist', 'taskList', 'taskItem', 'bulletList', 'listItem'],
])('preserves %s children when the parent text is deleted', async (_label, listType, itemType, childList, childItem) => {
  const nested = { type: childList, content: [hierarchyItem(childItem, 'Child')] };
  const document = { type: 'doc', content: [{ type: listType, content: [hierarchyItem(itemType, 'Parent', [nested])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent\nChild' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Parent', true);
  fireEvent.keyDown(content, { key: 'Backspace' });
  fireEvent.keyDown(content, { key: 'Backspace' });
  expect(content).toHaveTextContent('Child');
  expect(childTaskChecked(content)).toBe(childItem === 'taskItem' ? true : null);
});

test('Delete at a parent boundary keeps nested checklist items', async () => {
  const nested = { type: 'taskList', content: [
    hierarchyItem('taskItem', 'Child'),
    hierarchyItem('taskItem', 'Second'),
  ] };
  const document = { type: 'doc', content: [{ type: 'bulletList', content: [hierarchyItem('listItem', 'Parent', [nested])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child Second' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Parent');
  fireEvent.keyDown(content, { key: 'Delete' });
  expect(content).toHaveTextContent('Child');
  expect(content).toHaveTextContent('Second');
  expect(within(content).getByRole('checkbox', { name: /^Task item checkbox for Child/ })).toBeChecked();
});

test('Backspace at the start of a nested checklist keeps its checkbox', async () => {
  const nested = { type: 'taskList', content: [hierarchyItem('taskItem', 'Child')] };
  const document = { type: 'doc', content: [{ type: 'bulletList', content: [hierarchyItem('listItem', 'Parent', [nested])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child', false, true);
  fireEvent.keyDown(content, { key: 'Backspace' });
  expect(within(content).getByRole('checkbox', { name: /^Task item checkbox for Child/ })).toBeChecked();
});

test.each([
  ['checklist within bullets', 'bulletList', 'listItem', 'taskList', 'taskItem'],
  ['bullets within a checklist', 'taskList', 'taskItem', 'bulletList', 'listItem'],
])('outdents a %s without losing its list type or descendants', async (_label, outerType, outerItem, innerType, innerItem) => {
  const grandchild = { type: innerType, content: [hierarchyItem(innerItem, 'Grandchild')] };
  const nested = { type: innerType, content: [hierarchyItem(innerItem, 'Child', [grandchild])] };
  const document = { type: 'doc', content: [{ type: outerType, content: [hierarchyItem(outerItem, 'Parent', [nested])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent\nChild\nGrandchild' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  const child = within(content).getByText('Child', { selector: 'p' });
  const item = child.closest('li');
  expect(item.closest('ul, ol').parentElement).toBe(content);
  expect(item).toHaveTextContent('Grandchild');
  expect(item.parentElement.getAttribute('data-type')).toBe(innerItem === 'taskItem' ? 'taskList' : null);
  expect(childTaskChecked(item)).toBe(innerItem === 'taskItem' ? true : null);
  fireEvent.keyDown(content, { key: 'Tab' });
  const nestedChild = within(content).getByText('Child', { selector: 'p' }).closest('li');
  expect(nestedChild.parentElement.parentElement.closest('li')).toHaveTextContent('Parent');
  expect(nestedChild).toHaveTextContent('Grandchild');
  expect(childTaskChecked(nestedChild)).toBe(innerItem === 'taskItem' ? true : null);
});

test('outdenting a mixed list item preserves preceding, following, and child items', async () => {
  const grandchild = { type: 'taskList', content: [hierarchyItem('taskItem', 'Grandchild')] };
  const nested = { type: 'taskList', content: [
    hierarchyItem('taskItem', 'Before'),
    hierarchyItem('taskItem', 'Child', [grandchild]),
    hierarchyItem('taskItem', 'After'),
  ] };
  const document = { type: 'doc', content: [{ type: 'bulletList', content: [
    hierarchyItem('listItem', 'Parent', [nested]), hierarchyItem('listItem', 'Sibling'),
  ] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Before Child Grandchild After Sibling' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByRole('button', { name: 'Outdent' }));
  const texts = Array.from(content.querySelectorAll('p')).map((element) => element.textContent).filter(Boolean);
  expect(texts).toEqual(['Parent', 'Before', 'Child', 'Grandchild', 'After', 'Sibling']);
  const item = within(content).getByText('Child', { selector: 'p' }).closest('li');
  expect(item.parentElement.parentElement).toBe(content);
  expect(within(item).getByText('Grandchild')).toBeInTheDocument();
  expect(within(item).getByText('After')).toBeInTheDocument();
  expect(within(item).getByRole('checkbox', { name: /^Task item checkbox for Child/ })).toBeChecked();
});

test('preserves a separated mixed checklist after saving and reopening', async () => {
  const nested = { type: 'taskList', content: [hierarchyItem('taskItem', 'Child')] };
  const document = { type: 'doc', content: [{ type: 'bulletList', content: [hierarchyItem('listItem', 'Parent', [nested])] }] };
  let savedContent = '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Child' });
  let saved = false;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      saved = true;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  await waitFor(() => expect(saved).toBe(true), { timeout: 3000 });
  expect(savedContent).toMatch(/^<!-- shah-family-note-format:2 -->/);
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(reopened.querySelector('ul:not([data-type])')).toHaveTextContent('Parent');
  expect(within(reopened).getByRole('checkbox', { name: /^Task item checkbox for Child/ })).toBeChecked();
});

test('outdents a mixed item by only one level in a deeper hierarchy', async () => {
  const inner = { type: 'bulletList', content: [hierarchyItem('listItem', 'Child')] };
  const middle = { type: 'taskList', content: [hierarchyItem('taskItem', 'Middle', [inner])] };
  const document = { type: 'doc', content: [{ type: 'bulletList', content: [hierarchyItem('listItem', 'Parent', [middle])] }] };
  const formatted = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({ document, markdown: 'Parent Middle Child' }) };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await selectHierarchyText(content, 'Child');
  fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
  const child = within(content).getByText('Child', { selector: 'p' });
  expect(child.closest('ul').parentElement.closest('li').querySelector(':scope > p')).toHaveTextContent('Parent');
  expect(within(content).getByRole('checkbox', { name: /^Task item checkbox for Middle/ })).toBeInTheDocument();
});

test('preserves nested list styles and text formatting while editing a saved styled note', async () => {
  const savedDocument = { type: 'doc', content: [{
    type: 'bulletList', attrs: { bulletStyle: 'square' }, content: [{
      type: 'listItem', content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Parent' }] },
        { type: 'orderedList', attrs: { start: 1, type: 'i' }, content: [{
          type: 'listItem', content: [{
            type: 'paragraph', content: [{ type: 'text', text: 'Nested <text>', marks: [{ type: 'underline' }] }],
          }],
        }] },
      ],
    }],
  }] };
  let savedContent = '<!-- shah-family-note-format:2 -->\n' + JSON.stringify({
    document: savedDocument, markdown: '- Parent\n  i. <u>Nested &lt;text&gt;</u>',
  });
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(screen.getByRole('complementary', { name: 'Note list' }))
    .getByRole('button', { name: /^Family recipes/ })).toHaveTextContent('Nested <text>');
  await act(async () => {
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(content.querySelector('ol u'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Lists'));
  expect(screen.getByRole('button', { name: 'Numbers' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Text styles'));
  fireEvent.click(screen.getByRole('button', { name: 'Bold' }));
  await waitFor(() => expect(savedContent).toContain('"type":"bold"'), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(reopened.querySelector('ul').style.listStyleType).toBe('square');
  expect(reopened.querySelector('ul ol')).toHaveAttribute('type', 'i');
  expect(reopened.querySelector('ol u')).toHaveTextContent('Nested <text>');
  await act(async () => {
    reopened.focus();
    const range = document.createRange();
    range.selectNodeContents(reopened.querySelector('ol u'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Lists'));
  expect(screen.getByRole('button', { name: 'Bullets' })).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Bullets' }));
  expect(reopened.querySelector('ul').style.listStyleType).toBe('square');
  expect(reopened.querySelector('ul ul')).toBeInTheDocument();
  expect(reopened.querySelector('ul ul u')).toHaveTextContent('Nested <text>');
});

test.each([
  '{bad',
  JSON.stringify({ document: { type: 'doc', content: [{ type: 'unknown' }] }, markdown: 'Text' }),
])('does not allow editing malformed styled-note data', async (data) => {
  const broken = { ...note, content: '<!-- shah-family-note-format:2 -->\n' + data };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [broken] : [])));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  expect(await screen.findByRole('alert')).toHaveTextContent('invalid saved format');
  expect(screen.getByRole('textbox', { name: 'Note content' })).toHaveAttribute('contenteditable', 'false');
  expect(within(screen.getByRole('toolbar', { name: 'Note formatting' })).getByText('Lists'))
    .toHaveAttribute('aria-disabled', 'true');
  expect(global.fetch.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false);
});

test.each([1, 2, 3])('saves and reopens H%i headings', async (level) => {
  let savedContent = note.content;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(screen.getByText('Headings'));
  fireEvent.click(screen.getByRole('button', { name: ['Title', 'Heading', 'Subheading'][level - 1] }));
  await waitFor(() => expect(savedContent.trimEnd()).toBe(`${'#'.repeat(level)} Soup for everyone`), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(reopened).getByRole('heading', { name: 'Soup for everyone', level })).toBeInTheDocument();
  const sectionToggle = within(reopened).queryByRole('button', { name: 'Collapse section Soup for everyone' });
  expect(sectionToggle).not.toBeInTheDocument();
});

test.each([4, 5, 6])('preserves existing H%i headings after editing and reopening', async (level) => {
  let savedContent = `${'#'.repeat(level)} Legacy\n\nBody`;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(content).getByRole('heading', { name: 'Legacy', level })).toBeInTheDocument();
  await selectHierarchyText(content, 'Body');
  act(() => content.editor.commands.insertContent(' edited'));
  await waitFor(() => expect(savedContent).toContain('Body edited'), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(reopened).getByRole('heading', { name: 'Legacy', level })).toBeInTheDocument();
  fireEvent.click(within(reopened).getByRole('button', { name: 'Collapse section Legacy' }));
  expect(within(reopened).getByText('Body edited')).toHaveClass('nr-folded-content');
});

test.each([1, 2, 3, 4, 5, 6])('H%i collapses up to the next same-level heading', async (level) => {
  const marks = '#'.repeat(level);
  const lower = level < 6 ? `\n\n${marks}# Child\n\nChild body` : '';
  const formatted = { ...note, content: `${marks} Parent\n\nParent body${lower}\n\n${marks} Next\n\nNext body` };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section Parent' }));
  expect(within(content).getByText('Parent body')).toHaveClass('nr-folded-content');
  // H6 has no lower-level "Child" heading to fold.
  const childHeading = content.querySelector(`h${level + 1}`);
  expect(childHeading?.classList.contains('nr-folded-content') ?? false).toBe(level < 6);
  expect(within(content).queryByRole('button', { name: 'Collapse section Child', hidden: true })).not.toBeInTheDocument();
  expect(within(content).getByText('Next body')).not.toHaveClass('nr-folded-content');
  expect(within(content).getByRole('button', { name: 'Collapse section Next' })).toBeInTheDocument();
  fireEvent.click(within(content).getByRole('button', { name: 'Expand section Parent' }));
  expect(within(content).getByText('Parent body')).not.toHaveClass('nr-folded-content');
  expect(within(content).queryByRole('button', { name: 'Collapse section Child' }) !== null).toBe(level < 6);
  expect(global.fetch.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false);
});

test('preserves a nested section collapse when its parent is collapsed and expanded', async () => {
  const formatted = { ...note, content: '# Parent\n\nIntro\n\n### Child\n\nChild body\n\n## Sibling\n\nSibling body\n\n# Next\n\nOutside' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section Child' }));
  expect(within(content).getByText('Child body')).toHaveClass('nr-folded-content');
  expect(within(content).getByText('Sibling body')).not.toHaveClass('nr-folded-content');
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section Parent' }));
  expect(within(content).queryByRole('button', { name: 'Expand section Child', hidden: true })).not.toBeInTheDocument();
  expect(within(content).getByText('Sibling body')).toHaveClass('nr-folded-content');
  expect(within(content).getByText('Outside')).not.toHaveClass('nr-folded-content');
  fireEvent.click(within(content).getByRole('button', { name: 'Expand section Parent' }));
  expect(within(content).getByRole('button', { name: 'Expand section Child' })).toBeInTheDocument();
  expect(within(content).getByText('Child body')).toHaveClass('nr-folded-content');
  expect(within(content).getByText('Sibling body')).not.toHaveClass('nr-folded-content');
  fireEvent.click(within(content).getByRole('button', { name: 'Expand section Child' }));
  expect(within(content).getByText('Child body')).not.toHaveClass('nr-folded-content');
});

test('only shows a chevron when a heading has content and places new lines in its section', async () => {
  const formatted = { ...note, content: '## Empty\n\n## Next\n\nOutside' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  const heading = within(content).getByRole('heading', { name: 'Empty' });
  expect(within(content).queryByRole('button', { name: 'Collapse section Empty' })).not.toBeInTheDocument();
  await act(async () => {
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(heading);
    range.collapse(false);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  fireEvent.keyDown(content, { key: 'Enter' });
  act(() => content.editor.commands.insertContent('New body'));
  const body = within(content).getByText('New body');
  expect(body.tagName).toBe('P');
  expect(body).toHaveClass('nr-section-depth-1');
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section Empty' }));
  expect(body).toHaveClass('nr-folded-content');
  expect(within(content).getByText('Outside')).not.toHaveClass('nr-folded-content');
});

test('updates the section chevron when a heading changes level', async () => {
  const formatted = { ...note, content: '# Parent\n\nText\n\n## Topic\n\nBody' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(content).getByRole('button', { name: 'Collapse section Topic' }))
    .toHaveClass('nr-section-level-2', 'nr-section-depth-1');
  let position;
  content.editor.state.doc.descendants((node, offset) => {
    if (node.type.name === 'heading' && node.textContent === 'Topic') position = offset;
  });
  act(() => content.editor.commands.setTextSelection(position + 1));
  const toolbar = screen.getByRole('toolbar', { name: 'Note formatting' });
  fireEvent.click(within(toolbar).getByText('Headings'));
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Title' }));
  expect(within(content).getByRole('button', { name: 'Collapse section Topic' }))
    .toHaveClass('nr-section-level-1', 'nr-section-depth-0');
});

test('keeps collapsed state while editing heading text and content outside the section', async () => {
  const formatted = { ...note, content: '# Parent\n\nIntro\n\n## Child\n\nChild body\n\n# Next\n\nOutside' };
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: 1 } : url === '/api/notes' ? [formatted] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(content).getByRole('heading', { name: 'Child' })).toHaveClass('nr-section-depth-1');
  expect(within(content).getByText('Child body')).toHaveClass('nr-section-depth-2');
  expect(within(content).getByText('Outside')).toHaveClass('nr-section-depth-1');
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section Parent' }));
  const heading = within(content).getByRole('heading', { name: 'Parent' });
  fireEvent.click(heading);
  expect(within(content).getByRole('button', { name: 'Expand section Parent' })).toBeInTheDocument();
  await act(async () => {
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(heading);
    range.collapse(false);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  act(() => content.editor.commands.insertContent(' edited'));
  expect(within(content).getByRole('button', { name: 'Expand section Parent edited' })).toBeInTheDocument();
  await selectHierarchyText(content, 'Outside');
  act(() => content.editor.commands.insertContent(' edited'));
  expect(within(content).getByRole('button', { name: 'Expand section Parent edited' })).toBeInTheDocument();
  expect(within(content).getByText('Intro')).toHaveClass('nr-folded-content');
  expect(within(content).getByText('Outside edited')).not.toHaveClass('nr-folded-content');
});

test('preserves section content and recalculates hierarchy when a collapsed heading is deleted', async () => {
  const formatted = { ...note, content: '# Parent\n\nIntro\n\n## Child\n\nChild body\n\n# Next\n\nOutside' };
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: 1 } : url === '/api/notes' ? [formatted] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section Child' }));
  let child;
  content.editor.state.doc.descendants((node, position) => {
    if (node.type.name === 'heading' && node.textContent === 'Child') child = { position, size: node.nodeSize };
  });
  act(() => content.editor.commands.deleteRange({ from: child.position, to: child.position + child.size }));
  expect(within(content).queryByRole('heading', { name: 'Child' })).not.toBeInTheDocument();
  expect(within(content).getByText('Child body')).not.toHaveClass('nr-folded-content');
  expect(within(content).getByText('Child body')).toHaveClass('nr-section-depth-1');
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section Parent' }));
  expect(within(content).getByText('Child body')).toHaveClass('nr-folded-content');
  expect(within(content).getByText('Outside')).not.toHaveClass('nr-folded-content');
});

test('collapses heading sections without changing saved content and expands them when reopened', async () => {
  const formatted = { ...note, content: '## First\n\nAlpha\n\n### Detail\n\nMore details\n\n## Second\n\nBeta\n\n# Title\n\nOutside' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [formatted] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  const main = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }));
  fireEvent.click(main.getByRole('button', { name: 'Notes' }));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  const collapse = within(content).getByRole('button', { name: 'Collapse section First' });
  collapse.focus();
  fireEvent.click(collapse);
  expect(within(content).getByRole('button', { name: 'Expand section First' })).toHaveAttribute('aria-expanded', 'false');
  expect(within(content).getByRole('button', { name: 'Expand section First' })).toHaveFocus();
  expect(within(content).getByText('Alpha')).toHaveClass('nr-folded-content');
  expect(content.querySelector('h3')).toHaveClass('nr-folded-content');
  expect(within(content).getByText('Beta')).not.toHaveClass('nr-folded-content');
  expect(within(content).getByText('Outside')).not.toHaveClass('nr-folded-content');
  expect(global.fetch.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false);
  fireEvent.click(within(content).getByRole('button', { name: 'Expand section First' }));
  expect(within(content).getByText('Alpha')).not.toHaveClass('nr-folded-content');
  fireEvent.click(within(content).getByRole('button', { name: 'Collapse section First' }));
  fireEvent.click(main.getByRole('button', { name: 'Reminders' }));
  await screen.findByRole('button', { name: 'Reminder List' });
  fireEvent.click(main.getByRole('button', { name: 'Notes' }));
  await screen.findByRole('textbox', { name: 'Note content' });
  expect(within(content).getByText('Alpha')).not.toHaveClass('nr-folded-content');
  expect(within(content).getByRole('button', { name: 'Collapse section First' })).toHaveAttribute('aria-expanded', 'true');
});

test('allows existing literal underline tags without treating them as formatting', async () => {
  const legacy = { ...note, content: '<u>literal</u>' };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [legacy] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(content).toHaveTextContent('<u>literal</u>');
  expect(content.querySelector('u')).not.toBeInTheDocument();
});

test('saves underlining and preserves literal HTML when reopening a note', async () => {
  let savedContent = 'Underline this\n\n<b>literal</b> <u>plain</u>';
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  act(() => content.focus());
  const text = within(content).getByText('Underline this');
  const range = document.createRange();
  range.selectNodeContents(text);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  await act(async () => {
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  fireEvent.click(screen.getByText('Text styles'));
  fireEvent.click(screen.getByRole('button', { name: 'Underline' }));
  await waitFor(() => expect(savedContent).toContain('<u>Underline this</u>'), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const reopened = await screen.findByRole('textbox', { name: 'Note content' });
  expect(reopened.querySelector('u')).toHaveTextContent('Underline this');
  expect(reopened).toHaveTextContent('<b>literal</b>');
  expect(reopened).toHaveTextContent('<u>plain</u>');
  expect(reopened.querySelectorAll('u')).toHaveLength(1);
  expect(reopened.querySelector('b')).not.toBeInTheDocument();
});

test.each([
  ['Italic', 'em', '*Underline this*'],
  ['Strikethrough', 's', '~~Underline this~~'],
])('saves and reopens %s formatting', async (button, tag, markdown) => {
  let savedContent = 'Underline this';
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  act(() => content.focus());
  const range = document.createRange();
  range.selectNodeContents(within(content).getByText('Underline this'));
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  await act(async () => {
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  fireEvent.click(screen.getByText('Text styles'));
  fireEvent.click(screen.getByRole('button', { name: button }));
  await waitFor(() => expect(savedContent).toContain(markdown), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  expect((await screen.findByRole('textbox', { name: 'Note content' })).querySelector(tag))
    .toHaveTextContent('Underline this');
});

test.each([
  ['Blockquote', 'blockquote', '> Soup for everyone'],
  ['Code block', 'pre', '```'],
  ['Divider', 'hr', '---'],
])('saves and reopens a %s', async (option, tag, markdown) => {
  let savedContent = note.content;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(screen.getByText('Headings'));
  fireEvent.click(screen.getByRole('button', { name: option }));
  await waitFor(() => expect(savedContent).toContain(markdown), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  expect((await screen.findByRole('textbox', { name: 'Note content' })).querySelector(tag))
    .toBeInTheDocument();
});

test('hides the saved label in the note editor without disabling autosave', async () => {
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: 1 } : url === '/api/notes' ? [note] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const editor = screen.getByLabelText('Note editor');
  const content = await within(editor).findByRole('textbox', { name: 'Note content' });
  expect(within(editor).queryByText('Saved')).not.toBeInTheDocument();
  fireEvent.click(content);
  fireEvent.click(within(editor).getByText('Headings'));
  fireEvent.click(within(editor).getByRole('button', { name: 'Heading' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('## Soup for everyone'),
  })), { timeout: 3000 });
  await waitFor(() => expect(within(editor).queryByRole('status')).not.toBeInTheDocument());
});

test('shares the top formatting toolbar across selected notes', async () => {
  const second = { ...note, id: 4, title: 'Packing list', content: 'Shoes' };
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: url.endsWith('/4') ? 4 : 1 }
      : url === '/api/notes' ? [note, second] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const toolbar = await screen.findByRole('toolbar', { name: 'Note formatting' });
  let content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(within(toolbar).getByText('Headings'));
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Heading' }));
  expect(within(content).getByRole('heading', { name: 'Soup for everyone' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /^Packing list/ }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note content' })).toHaveTextContent('Shoes'));
  expect(screen.getByRole('toolbar', { name: 'Note formatting' })).toBe(toolbar);
  content = screen.getByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(within(toolbar).getByText('Headings'));
  fireEvent.click(within(toolbar).getByRole('button', { name: 'Heading' }));
  expect(within(content).getByRole('heading', { name: 'Shoes' })).toBeInTheDocument();
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/4', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('## Shoes'),
  })), { timeout: 3000 });
});

test('shows no formatting toolbar until a note is open, and invites a first note', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  expect(screen.queryByRole('toolbar', { name: 'Note formatting' })).not.toBeInTheDocument();
  const editor = screen.getByRole('region', { name: 'Note editor' });
  expect(within(editor).getByText('Write your first note')).toBeInTheDocument();
  expect(within(editor).getByRole('button', { name: 'New note' })).toBeInTheDocument();
});

test('preserves legacy lines and literal angle brackets while editing another field', async () => {
  const legacy = { ...note, content: 'First line\nSecond line\n\nKeep <milk> & eggs\n<b>literal</b>' };
  global.fetch = jest.fn((url, options) => Promise.resolve(response(
    options?.method === 'PUT' ? { id: 1 } : url === '/api/notes' ? [legacy] : []
  )));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(content).toHaveTextContent('First lineSecond line');
  expect(content.querySelector('br')).toBeInTheDocument();
  expect(content).toHaveTextContent('Keep <milk> & eggs');
  expect(content).toHaveTextContent('<b>literal</b>');
  fireEvent.click(await screen.findByRole('button', { name: 'Rename' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rename note' });
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Updated' } });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining(JSON.stringify(legacy.content).slice(1, -1)),
  })), { timeout: 3000 });
});

test('preserves literal HTML as text when formatting and reopening a note', async () => {
  let savedContent = '<b>literal</b> & eggs';
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') {
      savedContent = JSON.parse(options.body).content;
      return Promise.resolve(response({ id: 1 }));
    }
    return Promise.resolve(response(url === '/api/notes' ? [{ ...note, content: savedContent }] : []));
  });
  const { unmount } = render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(content);
  fireEvent.click(screen.getByText('Headings'));
  fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
  await waitFor(() => expect(savedContent).toContain('## '), { timeout: 3000 });
  unmount();
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  expect(await screen.findByRole('textbox', { name: 'Note content' })).toHaveTextContent('<b>literal</b> & eggs');
});

test('New Note while searching notes clears the search and starts an inline note', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: 'draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Note' }));
  expect(await screen.findByRole('dialog', { name: 'Rename note' })).toBeInTheDocument();
  expect(screen.getByLabelText('Search notes and reminders')).toHaveValue('');
  expect(screen.getByLabelText('Note editor')).toBeVisible();
  expect(global.fetch).not.toHaveBeenCalledWith('/api/notes', expect.objectContaining({ method: 'POST' }));
});

test('restores trashed items and confirms permanent deletion', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/notes?trash=true' ? [note] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notes sections' })).getByRole('button', { name: 'Trash' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete Family recipes permanently' }));
  await answerConfirmation('Permanently delete "Family recipes"?', 'Cancel');
  expect(global.fetch).not.toHaveBeenCalledWith('/api/notes/1?permanent=true', expect.anything());
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/notes/1/restore', { method: 'POST' }));
});

test('shows starred notes, completed reminders at the end of their list, and sends reminder actions', async () => {
  const completed = { ...reminder, id: 3, title: 'Finished call', is_completed: true };
  global.fetch = jest.fn((url, options) => {
    if (options?.method) return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response(
      url === '/api/notes' ? [note] : url === '/api/reminders' ? [reminder, completed]
        : url === '/api/reminder-lists' ? [defaultList] : []
    ));
  });
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(screen.getByRole('button', { name: 'Starred' }));
  expect(await within(screen.getByLabelText('Note list')).findByText('Family recipes')).toBeInTheDocument();
  fireEvent.click(mainTab('Reminders'));
  const lines = within(await screen.findByRole('list', { name: 'Reminders reminders' }));
  expect(lines.getAllByRole('textbox', { name: /^Reminder / }).map((input) => input.value)).toEqual(['Call home', 'Finished call']);
  expect(lines.getByRole('button', { name: 'Reopen Finished call' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(lines.getByRole('button', { name: 'Complete Call home' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/2', expect.objectContaining({
    method: 'PUT',
    body: JSON.stringify({ is_completed: true }),
  })));
});

test('organizes notes and reminders under their main tabs with separate trash views', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/notes?trash=true' ? [note] : url === '/api/reminders?trash=true' ? [reminder]
      : url === '/api/reminder-lists?trash=true' ? [{ id: 11, name: 'Old list' }] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  const main = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }));
  expect(main.getAllByRole('button').map((button) => button.textContent))
    .toEqual(['Notebook', 'Notes', 'Reminders', 'Habits']);
  expect(main.getByRole('button', { name: 'Notes' })).toHaveAttribute('aria-current', 'page');

  fireEvent.click(main.getByRole('button', { name: 'Notes' }));
  const notesNav = within(screen.getByRole('navigation', { name: 'Notes sections' }));
  expect(notesNav.getAllByRole('button').map((button) => button.textContent)).toEqual(['All notes', 'Starred', 'Trash']);
  fireEvent.click(notesNav.getByRole('button', { name: 'Starred' }));
  expect(await screen.findByText('Star a note to keep it close.')).toBeInTheDocument();
  expect(main.getByRole('button', { name: 'Notes' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(notesNav.getByRole('button', { name: 'All notes' }));
  expect(notesNav.getByRole('button', { name: 'All notes' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(notesNav.getByRole('button', { name: 'Trash' }));
  expect(notesNav.getByRole('button', { name: 'Trash' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByText('Family recipes')).toBeInTheDocument();
  expect(screen.queryByText('Call home')).not.toBeInTheDocument();
  expect(screen.queryByText('Old list')).not.toBeInTheDocument();

  fireEvent.click(main.getByRole('button', { name: 'Reminders' }));
  const remindersNav = within(screen.getByRole('navigation', { name: 'Reminders sections' }));
  expect(remindersNav.getAllByRole('button').map((button) => button.textContent))
    .toEqual(['Reminders', 'Reminder Calendar', 'Trash']);

  fireEvent.click(remindersNav.getByRole('button', { name: 'Trash' }));
  expect(remindersNav.getByRole('button', { name: 'Trash' })).toHaveAttribute('aria-current', 'page');
  expect(main.getByRole('button', { name: 'Reminders' })).toHaveAttribute('aria-current', 'page');
  expect(screen.queryByText('Family recipes')).not.toBeInTheDocument();
  expect(screen.getByText('Call home')).toBeInTheDocument();
  expect(screen.getByText('Old list')).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('heading', { name: 'Call home' }).closest('article')).getByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/2/restore', { method: 'POST' }));
});

test('creates a list with multiple undated items, edits item notes, and keeps completed items at the bottom', async () => {
  let lists = [defaultList];
  let items = [];
  global.fetch = jest.fn((url, options) => {
    const body = options?.body && JSON.parse(options.body);
    if (url === '/api/reminder-lists' && options?.method === 'POST') {
      lists = [...lists, { id: 11, ...body, is_default: false }];
      return Promise.resolve(response({ id: 11 }, 201));
    }
    if (url === '/api/reminders' && options?.method === 'POST') {
      const item = { id: items.length + 1, description: '', due_date: null, due_time: null,
        priority: 'Medium', recurrence: null, snoozed_until: null, is_completed: false, ...body };
      items = [...items, item];
      return Promise.resolve(response({ id: item.id }, 201));
    }
    if (url.startsWith('/api/reminders/') && options?.method === 'PUT') {
      const id = Number(url.split('/').pop());
      items = items.map((item) => item.id === id ? { ...item, ...body } : item);
      return Promise.resolve(response({ id }));
    }
    return Promise.resolve(response(url === '/api/reminder-lists' ? lists : url === '/api/reminders' ? items : []));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: 'Reminder List' }));
  const listDialog = await screen.findByRole('dialog', { name: 'New reminder list' });
  fireEvent.change(within(listDialog).getByLabelText('List name'), { target: { value: 'Groceries' } });
  expect(within(listDialog).queryByLabelText('List notes')).not.toBeInTheDocument();
  fireEvent.click(within(listDialog).getByRole('button', { name: 'Save list' }));
  expect(await screen.findByRole('heading', { name: 'Groceries' })).toBeInTheDocument();
  for (const title of ['Milk', 'Bread']) {
    const newLine = screen.getByRole('textbox', { name: 'New reminder' });
    fireEvent.change(newLine, { target: { value: title } });
    fireEvent.keyDown(newLine, { key: 'Enter' });
    await screen.findByRole('textbox', { name: `Reminder ${title}` });
  }
  const detail = screen.getByLabelText('Reminder list detail');
  const lineOrder = () => within(detail).getAllByRole('textbox').map((input) => input.getAttribute('aria-label'));
  expect(lineOrder()).toEqual(['Reminder Milk', 'Reminder Bread', 'New reminder']);
  fireEvent.click(within(detail).getByRole('button', { name: 'Complete Milk' }));
  await waitFor(() => expect(within(detail).getByRole('button', { name: 'Reopen Milk' })).toHaveTextContent('✓'));
  expect(lineOrder()).toEqual(['Reminder Bread', 'Reminder Milk', 'New reminder']);
  fireEvent.click(within(detail).getByRole('button', { name: 'Details for Bread' }));
  const itemDialog = await screen.findByRole('dialog', { name: 'Edit reminder' });
  fireEvent.change(within(itemDialog).getByLabelText(/Notes/), { target: { value: 'Whole grain' } });
  fireEvent.click(within(itemDialog).getByRole('button', { name: 'Save Reminder' }));
  expect(await within(detail).findByText('Whole grain')).toBeInTheDocument();
  expect(items.find((item) => item.title === 'Bread').due_date).toBeNull();
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: 'Groceries' } });
  expect(screen.getByRole('button', { name: 'Groceries' })).toBeInTheDocument();
});

test('hides list notes and priority filter without changing existing list data or item priorities', async () => {
  const lists = [{ ...defaultList, description: 'Existing list notes' }];
  const items = [
    { ...reminder, title: 'High priority', list_id: 10 },
    { ...reminder, id: 3, title: 'Low priority', priority: 'Low', list_id: 10 },
  ];
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/reminder-lists/10' && options?.method === 'PUT') {
      lists[0] = { ...lists[0], ...JSON.parse(options.body) };
      return Promise.resolve(response({ id: 10 }));
    }
    return Promise.resolve(response(url === '/api/reminder-lists' ? lists : url === '/api/reminders' ? items : []));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  await screen.findByLabelText('Reminder lists');
  const detail = await screen.findByLabelText('Reminder list detail');
  expect(within(detail).queryByLabelText('List notes')).not.toBeInTheDocument();
  expect(within(detail).queryByRole('combobox', { name: 'Priority' })).not.toBeInTheDocument();
  expect(within(detail).getByRole('textbox', { name: 'Reminder High priority' })).toBeInTheDocument();
  expect(within(detail).getByRole('textbox', { name: 'Reminder Low priority' })).toBeInTheDocument();
  fireEvent.click(within(detail).getByRole('button', { name: 'Rename' }));
  const dialog = screen.getByRole('dialog', { name: 'Edit reminder list' });
  fireEvent.change(within(dialog).getByLabelText('List name'), { target: { value: 'Renamed' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save list' }));
  await waitFor(() => expect(lists[0].name).toBe('Renamed'));
  expect(lists[0].description).toBe('Existing list notes');
  expect(global.fetch).toHaveBeenCalledWith('/api/reminder-lists/10', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ name: 'Renamed' }),
  }));
  fireEvent.click(within(detail).getByRole('button', { name: 'Details for Low priority' }));
  expect(within(await screen.findByRole('dialog', { name: 'Edit reminder' }))
    .getByLabelText('Priority')).toHaveValue('Low');
});

test('excludes undated items from the calendar while scheduling stays optional', async () => {
  const undated = { ...reminder, title: 'Undated task', due_date: null, due_time: null, list_id: 10 };
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [undated] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: 'Reminder Calendar' }));
  expect(await screen.findByText('No reminders on this date.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Undated task' })).not.toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Reminders sections' })).getByRole('button', { name: 'Reminders' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Undated task' }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit reminder' });
  expect(within(dialog).getByLabelText('Due date')).not.toBeRequired();
  fireEvent.change(within(dialog).getByLabelText(/Time/), { target: { value: '10:00' } });
  expect(within(dialog).getByLabelText('Due date')).toBeRequired();
});

test('trashes and restores a reminder list and confirms permanent deletion', async () => {
  let trashed = false;
  const list = { id: 11, name: 'Family', description: '', is_default: false };
  const item = { ...reminder, list_id: 11 };
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/reminder-lists/11' && options?.method === 'DELETE') {
      trashed = true;
      return Promise.resolve(response({ id: 11 }));
    }
    if (url === '/api/reminder-lists/11/restore' && options?.method === 'POST') {
      trashed = false;
      return Promise.resolve(response({ id: 11 }));
    }
    const data = url === '/api/reminder-lists' ? [defaultList, ...(!trashed ? [list] : [])]
      : url === '/api/reminder-lists?trash=true' ? (trashed ? [list] : [])
        : url === '/api/reminders' ? (trashed ? [] : [item]) : [];
    return Promise.resolve(response(data));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  await screen.findByLabelText('Reminder lists');
  fireEvent.click(await screen.findByRole('button', { name: /Family 1 remaining/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Trash list' }));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Reminder Call home' })).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Trash', exact: true }));
  expect(await screen.findByText('Reminder list and its items')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete Family permanently' }));
  const question = await answerConfirmation('Permanently delete "Family" and all its items?', 'Cancel');
  expect(question).toHaveTextContent('This cannot be undone.');
  expect(global.fetch).not.toHaveBeenCalledWith('/api/reminder-lists/11?permanent=true', expect.anything());
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminder-lists/11/restore', { method: 'POST' }));
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Reminders sections' })).getByRole('button', { name: 'Reminders' }));
  fireEvent.click(await screen.findByRole('button', { name: /Family 1 remaining/ }));
  expect(await screen.findByRole('textbox', { name: 'Reminder Call home' })).toBeInTheDocument();
});

test('describes each main tab and counts reminders in the reminders sidebar', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList, { id: 11, name: 'Groceries' }]
      : url === '/api/reminders' ? [reminder, { ...reminder, id: 3, title: 'Buy milk', list_id: 11 }] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  expect(mainTab('Notes')).toHaveAccessibleDescription(/^Notes are for writing things down/);
  fireEvent.click(mainTab('Reminders'));
  await waitFor(() => expect(mainTab('Reminders'))
    .toHaveAccessibleDescription(/^Reminders are tasks to get done, organized into lists/));
  const sidebar = screen.getByRole('complementary', { name: 'Reminder lists' });
  expect(within(sidebar).getByRole('heading', { name: 'Reminders' })).toBeInTheDocument();
  expect(within(sidebar).getByText('2 reminders')).toBeInTheDocument();
  fireEvent.click(mainTab('Habits'));
  await waitFor(() => expect(mainTab('Habits'))
    .toHaveAccessibleDescription(/^Habits are routines you want to keep up/));
  expect(mainTab('Notes')).not.toHaveAccessibleDescription();
});

test('the Reminders tab offers + New Reminder List but no separate + New Reminder', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: 'Reminders' }));
  expect(screen.queryByRole('button', { name: 'Reminder' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reminder List' }));
  expect(screen.getByRole('dialog', { name: 'New reminder list' })).toBeInTheDocument();
});

test('the note toolbar has Rename next to Share and opens the rename dialog', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: 'Notes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Rename' }));
  expect(await screen.findByRole('dialog', { name: 'Rename note' })).toBeInTheDocument();
});

test('the note options menu no longer offers rename', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note] : [])));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  fireEvent.click(screen.getByRole('button', { name: 'Options for Family recipes' }));
  const menu = screen.getByRole('group', { name: 'Options for Family recipes' });
  expect(within(menu).queryByRole('button', { name: 'Rename note' })).not.toBeInTheDocument();
  // Group and tags are edited from the open note's More menu instead.
  expect(within(menu).getAllByRole('button').map((button) => button.textContent)).toEqual(['Unstar note', 'Duplicate']);
});

test('note group tabs filter the list and the list shows plain-text previews', async () => {
  const formatted = { ...note, id: 5, title: 'Trip', group_name: 'Family',
    content: '# Packing\n1. Shoes\n- **Passport**&nbsp;' };
  const loose = { ...note, id: 6, title: 'Loose ideas', group_name: null };
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/notes' ? [note, formatted, loose] : [])));
  render(<NotesReminders />);
  await screen.findByText('Family recipes');
  fireEvent.click(mainTab('Notes'));
  const sidebar = within(screen.getByLabelText('Note list'));
  expect(sidebar.getByText('Packing Shoes Passport')).toBeInTheDocument();
  expect(sidebar.getByText('Loose ideas')).toBeInTheDocument();

  const tabs = within(screen.getByRole('navigation', { name: 'Note groups' }));
  fireEvent.click(tabs.getByRole('button', { name: 'Ungrouped, 1 note' }));
  expect(tabs.getByRole('button', { name: 'Ungrouped, 1 note' })).toHaveAttribute('aria-pressed', 'true');
  expect(sidebar.getByText('Loose ideas')).toBeInTheDocument();
  expect(sidebar.queryByText('Trip')).not.toBeInTheDocument();

  fireEvent.click(tabs.getByRole('button', { name: 'Family, 2 notes' }));
  expect(sidebar.getByText('Trip')).toBeInTheDocument();
  expect(sidebar.queryByText('Loose ideas')).not.toBeInTheDocument();
});

test('each reminder list is one row and selecting it shows its reminders', async () => {
  const trip = { id: 12, name: 'Trip', description: '', is_default: false };
  const packing = { ...reminder, id: 30, title: 'Pack bags', list_id: 12 };
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList, trip] : url === '/api/reminders' ? [reminder, packing] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: 'Reminders' }));
  const sidebar = within(await screen.findByLabelText('Reminder lists'));
  expect(sidebar.queryByText('Pack bags')).not.toBeInTheDocument();
  fireEvent.click(sidebar.getByRole('button', { name: /^Trip 1 remaining/ }));
  const detail = within(screen.getByLabelText('Reminder list detail'));
  expect(detail.getByRole('heading', { name: 'Trip' })).toBeInTheDocument();
  expect(detail.getByRole('textbox', { name: 'Reminder Pack bags' })).toBeInTheDocument();
  expect(detail.queryByRole('textbox', { name: 'Reminder Call home' })).not.toBeInTheDocument();
});
test('reminder lists have group tabs and a menu to edit their group and tags', async () => {
  const trip = { id: 12, name: 'Trip', description: '', is_default: false, group_name: 'Family', tags: ['travel'] };
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 10 }));
    return Promise.resolve(response(url === '/api/reminder-lists' ? [defaultList, trip] : []));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const sidebar = within(await screen.findByLabelText('Reminder lists'));
  const tabs = within(sidebar.getByRole('navigation', { name: 'List groups' }));
  fireEvent.click(tabs.getByRole('button', { name: 'Family, 1 list' }));
  expect(sidebar.getByText('#travel')).toBeInTheDocument();
  expect(sidebar.queryByRole('button', { name: /^Reminders 0 remaining/ })).not.toBeInTheDocument();

  fireEvent.click(tabs.getByRole('button', { name: 'Ungrouped, 1 list' }));
  fireEvent.click(sidebar.getByRole('button', { name: 'Options for Reminders' }));
  fireEvent.click(sidebar.getByRole('button', { name: 'Add or edit group' }));
  const dialog = screen.getByRole('dialog', { name: 'Add or edit group' });
  fireEvent.change(within(dialog).getByLabelText(/Group/), { target: { value: 'Home' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminder-lists/10', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ group_name: 'Home' }),
  })));
});

test('reminders are editable lines and Enter saves then opens a new line right below', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response(
      url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [reminder] : []
    ));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const detail = within(await screen.findByLabelText('Reminder list detail'));
  const input = await detail.findByRole('textbox', { name: 'Reminder Call home' });
  input.focus();
  fireEvent.change(input, { target: { value: 'Call grandma' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/2', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ title: 'Call grandma' }),
  })));
  expect(screen.getByRole('textbox', { name: /^New reminder after/ })).toHaveFocus();
});

test('the new reminder line stays usable while the previous reminder saves', async () => {
  let finishSave;
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return new Promise((resolve) => { finishSave = () => resolve(response({ id: 2 })); });
    return Promise.resolve(response(
      url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [{ ...reminder, list_id: 10 }] : []
    ));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const input = await screen.findByRole('textbox', { name: 'Reminder Call home' });
  input.focus();
  fireEvent.change(input, { target: { value: 'Call grandma' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  const newLine = screen.getByRole('textbox', { name: /^New reminder after/ });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/2', expect.objectContaining({ method: 'PUT' })));
  expect(newLine).toBeEnabled();
  expect(newLine).toHaveFocus();
  await act(async () => finishSave());
  expect(newLine).toHaveFocus();
});

test('Escape cancels an in-place reminder title edit', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [reminder] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const detail = within(await screen.findByLabelText('Reminder list detail'));
  const input = await detail.findByRole('textbox', { name: 'Reminder Call home' });
  input.focus();
  fireEvent.change(input, { target: { value: 'Something else' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input).toHaveValue('Call home');
  expect(global.fetch).not.toHaveBeenCalledWith('/api/reminders/2', expect.objectContaining({ method: 'PUT' }));
});

test('one button hides and shows completed reminders in a list', async () => {
  const done = { ...reminder, id: 3, title: 'Finished call', is_completed: true, list_id: 10 };
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [{ ...reminder, list_id: 10 }, done] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const detail = within(await screen.findByLabelText('Reminder list detail'));
  expect(await detail.findByRole('textbox', { name: 'Reminder Finished call' })).toBeInTheDocument();
  const actions = detail.getByRole('button', { name: 'Rename' }).parentElement;
  expect([...actions.children].map((child) => child.querySelector('summary')?.textContent || child.textContent))
    .toEqual(['Rename', '', '', 'More']);
  fireEvent.click(detail.getByText('More'));
  fireEvent.click(detail.getByRole('button', { name: 'Hide completed (1)' }));
  expect(detail.queryByRole('textbox', { name: 'Reminder Finished call' })).not.toBeInTheDocument();
  expect(detail.getByRole('textbox', { name: 'Reminder Call home' })).toBeInTheDocument();
  fireEvent.click(detail.getByText('More'));
  fireEvent.click(detail.getByRole('button', { name: 'Show completed (1)' }));
  expect(detail.getByRole('textbox', { name: 'Reminder Finished call' })).toBeInTheDocument();
});

test('completed reminders come last in search results and on calendar days', async () => {
  const now = new Date();
  const todayValue = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/reminders' ? [
    { ...reminder, id: 5, title: 'Call bank', is_completed: true, due_date: todayValue, due_time: null },
    { ...reminder, id: 6, title: 'Call home', due_date: todayValue, due_time: null },
    { ...reminder, id: 7, title: 'Call school', due_date: todayValue, due_time: null },
  ] : [])));
  const completionOrder = () => screen.getAllByRole('button', { name: /^(Complete|Reopen) Call/ })
    .map((button) => button.getAttribute('aria-label'));
  const expected = ['Complete Call home', 'Complete Call school', 'Reopen Call bank'];
  render(<NotesReminders />);
  await waitForLoad();

  fireEvent.click(mainTab('Reminders'));
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: 'Call' } });
  expect(completionOrder()).toEqual(expected);

  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: '' } });
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: 'Reminder Calendar' }));
  await screen.findByRole('heading', { name: 'Call home' });
  expect(screen.getAllByRole('heading', { level: 3, name: /^Call/ }).map((heading) => heading.textContent))
    .toEqual(['Call home', 'Call school', 'Call bank']);
});

test('moves a reminder to another list', async () => {
  const lists = [defaultList, { id: 11, name: 'Groceries' }, { id: 12, name: 'Shared view', access: 'view' }];
  global.fetch = jest.fn((url, options) => {
    if (url === '/api/reminders/2' && options?.method === 'PUT') return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response(
      url === '/api/reminder-lists' ? lists : url === '/api/reminders' ? [{ ...reminder, list_id: 10 }] : []
    ));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: 'Move Call home to another list' }));
  const dialog = screen.getByRole('dialog', { name: 'Move to list' });
  const select = within(dialog).getByLabelText('List');
  expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Groceries']);
  fireEvent.change(select, { target: { value: '11' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/2', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ list_id: 11 }),
  })));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Move to list' })).not.toBeInTheDocument());
});

test('hides the move action when there is no other list to move into', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [{ ...reminder, list_id: 10 }] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  expect(await screen.findByRole('textbox', { name: 'Reminder Call home' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Move Call home to another list' })).not.toBeInTheDocument();
});

function dayOffset(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

test('marks overdue reminders and labels today in reminder lists', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [
      { ...reminder, id: 2, title: 'Pay rent', list_id: 10, due_date: dayOffset(-1), due_time: '09:00:00' },
      { ...reminder, id: 3, title: 'Water plants', list_id: 10, due_date: dayOffset(0), due_time: '23:59:00' },
      { ...reminder, id: 4, title: 'Done already', list_id: 10, due_date: dayOffset(-1), is_completed: true },
    ] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const rent = (await screen.findByRole('textbox', { name: 'Reminder Pay rent' })).closest('li');
  expect(rent).toHaveClass('nr-line-overdue');
  expect(rent).toHaveTextContent(/^Overdue · /);
  const plants = screen.getByRole('textbox', { name: 'Reminder Water plants' }).closest('li');
  expect(plants).not.toHaveClass('nr-line-overdue');
  expect(plants).toHaveTextContent('Today · 23:59');
  expect(screen.getByRole('textbox', { name: 'Reminder Done already' }).closest('li')).not.toHaveClass('nr-line-overdue');
});

test('shows how many reminders and habits need attention on the main tabs', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminders' ? [
      { ...reminder, id: 2, due_date: dayOffset(-2) },
      { ...reminder, id: 3, due_date: dayOffset(0), due_time: null },
      { ...reminder, id: 4, due_date: dayOffset(3) },
      { ...reminder, id: 5, due_date: dayOffset(-1), is_completed: true },
    ] : url === '/api/habits' ? [
      { id: 1, name: 'Walk', schedule_type: 'daily', schedule_days: [], start_date: dayOffset(-5), completed_dates: [] },
      { id: 2, name: 'Read', schedule_type: 'daily', schedule_days: [], start_date: dayOffset(-5), completed_dates: [dayOffset(0)] },
      { id: 3, name: 'Old', schedule_type: 'daily', schedule_days: [], start_date: dayOffset(-5), completed_dates: [], is_archived: true },
    ] : []
  )));
  render(<NotesReminders />);
  await waitForLoad();
  await waitFor(() => expect(mainTab('Habits')).toHaveAccessibleDescription('1 habit left to do today'));
  expect(mainTab('Reminders')).toHaveAccessibleDescription('2 reminders overdue or due today');
  expect(mainTab('Reminders')).toHaveTextContent('Reminders2');
  expect(mainTab('Notes')).not.toHaveTextContent(/\d/);
});

test('does not count habits on a vacation day or while paused', async () => {
  const habits = [
    { id: 1, name: 'Walk', schedule_type: 'daily', schedule_days: [], start_date: dayOffset(-5), completed_dates: [] },
    { id: 2, name: 'Stretch', schedule_type: 'daily', schedule_days: [], start_date: dayOffset(-5), completed_dates: [],
      pauses: [{ from: dayOffset(-1), until: null }] },
  ];
  let vacations = [{ id: 9, name: 'Trip', start_date: dayOffset(-1), end_date: dayOffset(1) }];
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/habits' ? habits : url === '/api/habit-vacations' ? vacations : []
  )));
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  // Let the habit and vacation requests settle: the vacation covers today.
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/habit-vacations'));
  await waitFor(() => expect(mainTab('Habits')).not.toHaveTextContent(/\d/));
  unmount();

  // Without the vacation only the walk is left; the paused habit never counts.
  vacations = [];
  render(<NotesReminders />);
  await waitForLoad();
  await waitFor(() => expect(mainTab('Habits')).toHaveAccessibleDescription('1 habit left to do today'));
});

test('offers Undo after moving a reminder to Trash', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method) return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response(
      url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [{ ...reminder, list_id: 10 }] : []
    ));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: 'Trash Call home' }));
  expect(await screen.findByText('Moved “Call home” to Trash.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/2/restore', expect.objectContaining({ method: 'POST' })));
  expect(screen.queryByText('Moved “Call home” to Trash.')).not.toBeInTheDocument();
});

test('offers Undo after completing a reminder and after moving it to another list', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method) return Promise.resolve(response({ id: 2 }));
    return Promise.resolve(response(
      url === '/api/reminder-lists' ? [defaultList, { id: 11, name: 'Groceries' }]
        : url === '/api/reminders' ? [{ ...reminder, list_id: 10 }] : []
    ));
  });
  const puts = () => global.fetch.mock.calls
    .filter(([url, options]) => url === '/api/reminders/2' && options?.method === 'PUT')
    .map(([, options]) => options.body);
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: 'Complete Call home' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(puts()).toEqual(['{"is_completed":true}', '{"is_completed":false}']));

  const moveButton = screen.getByRole('button', { name: 'Move Call home to another list' });
  await waitFor(() => expect(moveButton).toBeEnabled());
  fireEvent.click(moveButton);
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Move to list' })).getByRole('button', { name: 'Move' }));
  expect(await screen.findByText('Moved “Call home” to Groceries.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(puts().slice(2)).toEqual(['{"list_id":11}', '{"list_id":10}']));
});

test('offers to turn on reminder notifications on the Reminders tab', async () => {
  global.Notification = { permission: 'default', requestPermission: jest.fn(() => Promise.resolve('granted')) };
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  try {
    render(<NotesReminders />);
    await waitForLoad();
    expect(screen.queryByRole('button', { name: 'Turn on reminder notifications' })).not.toBeInTheDocument();
    fireEvent.click(mainTab('Reminders'));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on reminder notifications' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Turn on reminder notifications' })).not.toBeInTheDocument());
    expect(global.Notification.requestPermission).toHaveBeenCalled();
  } finally {
    delete global.Notification;
  }
});

test('reads a date and time typed into the new reminder line', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'POST') return Promise.resolve(response({ id: 9 }, 201));
    return Promise.resolve(response(url === '/api/reminder-lists' ? [defaultList] : []));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const line = await screen.findByRole('textbox', { name: 'New reminder' });
  fireEvent.change(line, { target: { value: 'Call mom tomorrow 6pm' } });
  expect(line).toHaveAccessibleDescription('Due Tomorrow · 18:00');
  fireEvent.keyDown(line, { key: 'Enter' });
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders', expect.objectContaining({ method: 'POST' })));
  const post = global.fetch.mock.calls.find(([url, options]) => url === '/api/reminders' && options?.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual({ title: 'Call mom', due_date: dayOffset(1), due_time: '18:00', list_id: 10 });
});

test('remembers the open tab, selected list, and hide completed between visits', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(
    url === '/api/reminder-lists' ? [defaultList, { id: 11, name: 'Groceries' }]
      : url === '/api/reminders' ? [{ ...reminder, list_id: 11, is_completed: true }] : []
  )));
  const { unmount } = render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  fireEvent.click(await screen.findByRole('button', { name: /^Groceries/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Hide completed/ }));
  unmount();

  render(<NotesReminders />);
  await waitForLoad();
  expect(mainTab('Reminders')).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('heading', { name: 'Groceries' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Show completed/ })).toBeInTheDocument();
});

test('ignores remembered values that are no longer valid', async () => {
  window.localStorage.setItem('shahFamily.notes.view', JSON.stringify('Dashboard'));
  window.localStorage.setItem('shahFamily.reminders.selectedListId', JSON.stringify(999));
  global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/reminder-lists' ? [defaultList] : [])));
  render(<NotesReminders />);
  await waitForLoad();
  expect(mainTab('Notes')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(mainTab('Reminders'));
  expect(await screen.findByRole('list', { name: 'Reminders reminders' })).toBeInTheDocument();
  await waitFor(() => expect(window.localStorage.getItem('shahFamily.reminders.selectedListId')).toBe('10'));
});

test('reorders reminders in a list with up and down buttons', async () => {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'PUT') return Promise.resolve(response({ ids: [] }));
    return Promise.resolve(response(
      url === '/api/reminder-lists' ? [defaultList] : url === '/api/reminders' ? [
        { ...reminder, id: 2, title: 'Second', list_id: 10, sort_order: 2 },
        { ...reminder, id: 3, title: 'First', list_id: 10, sort_order: 1 },
        { ...reminder, id: 4, title: 'Done', list_id: 10, sort_order: 0, is_completed: true },
      ] : []
    ));
  });
  render(<NotesReminders />);
  await waitForLoad();
  fireEvent.click(mainTab('Reminders'));
  const lines = within(await screen.findByRole('list', { name: 'Reminders reminders' }));
  expect(lines.getAllByRole('textbox', { name: /^Reminder / }).map((input) => input.value)).toEqual(['First', 'Second', 'Done']);
  expect(screen.getByRole('button', { name: 'Move First up' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Move Second down' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Move Done up' })).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Move Second up' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/reminders/order', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ ids: [2, 3] }),
  })));
});

test('Quick Add starts a new note once the notes have loaded', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  render(<NotesReminders startView="Notes" createRequest={{ kind: 'note', at: 1 }} />);
  expect(await screen.findByRole('dialog', { name: 'Rename note' })).toBeInTheDocument();
});

test('Quick Add opens Reminders with the new-reminder line ready to type in', async () => {
  global.fetch = jest.fn((url) => Promise.resolve(response(url.startsWith('/api/reminder-lists') ? [defaultList] : [])));
  render(<NotesReminders createRequest={{ kind: 'reminder', at: 1 }} />);
  await waitForLoad();
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', expect.stringMatching(/New reminder/)));
  expect(mainTab('Reminders')).toHaveAttribute('aria-current');
});
