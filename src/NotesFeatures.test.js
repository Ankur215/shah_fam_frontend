// Notes features: sorting, tags, templates, duplicate, multi-select trash,
// links, checklist actions, and export.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import NotesReminders from './NotesReminders';

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

const defaultList = { id: 10, name: 'Reminders', description: '', is_default: true };

// A small in-memory stand-in for the notes and reminders API.
function fakeServer(initialNotes, initialReminders = []) {
  const state = { notes: initialNotes.map((note) => ({ is_trash: false, ...note })), reminders: [...initialReminders], nextId: 100 };
  global.fetch = jest.fn(async (url, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    const [path, query = ''] = url.split('?');
    const stamp = new Date().toISOString();
    if (path === '/api/notes' && method === 'GET') {
      return response(state.notes.filter((note) => note.is_trash === (query === 'trash=true')));
    }
    if (path === '/api/notes' && method === 'POST') {
      const created = { id: state.nextId++, is_pinned: false, is_trash: false, created_at: stamp, updated_at: stamp, ...body };
      state.notes.unshift(created);
      return response({ id: created.id }, 201);
    }
    const noteMatch = path.match(/^\/api\/notes\/(\d+)(\/restore)?$/);
    if (noteMatch) {
      const target = state.notes.find((note) => note.id === Number(noteMatch[1]));
      if (noteMatch[2]) target.is_trash = false;
      else if (method === 'DELETE') target.is_trash = true;
      else Object.assign(target, body, { updated_at: stamp });
      return response({ id: target.id });
    }
    if (path === '/api/reminders' && method === 'POST') {
      const created = { id: state.nextId++, is_completed: false, snoozed_until: null, ...body };
      state.reminders.push(created);
      return response({ id: created.id }, 201);
    }
    if (path === '/api/reminders' && method === 'GET') return response(query ? [] : state.reminders);
    if (path === '/api/reminder-lists') return response(query ? [] : [defaultList]);
    return response([]);
  });
  return state;
}

function note(id, title, extra = {}) {
  return {
    id, title, content: `${title} text`, tags: [], group_name: null, is_pinned: false,
    created_at: `2026-01-0${id}T10:00:00Z`, updated_at: `2026-01-0${id}T12:00:00Z`, ...extra,
  };
}

async function openNotes() {
  render(<NotesReminders />);
  await waitFor(() => expect(screen.getByLabelText('Search notes and reminders')).toBeEnabled());
}

function listTitles() {
  return [...screen.getByLabelText('Note list').querySelectorAll('.nr-note-list-item strong')]
    .map((title) => title.textContent);
}

afterEach(() => {
  jest.restoreAllMocks();
  window.localStorage.clear();
});

test('lists starred notes first and sorts the rest by the chosen order, remembering it', async () => {
  fakeServer([note(1, 'Zebra'), note(2, 'Apple'), note(3, 'Mango', { is_pinned: true })]);
  await openNotes();
  const sidebar = within(screen.getByLabelText('Note list'));
  expect(listTitles()).toEqual(['Mango', 'Apple', 'Zebra']);
  fireEvent.change(sidebar.getByLabelText('Sort notes by'), { target: { value: 'title' } });
  expect(listTitles()).toEqual(['Mango', 'Apple', 'Zebra']);
  fireEvent.change(sidebar.getByLabelText('Sort notes by'), { target: { value: 'created' } });
  expect(listTitles()).toEqual(['Mango', 'Apple', 'Zebra']);
  fireEvent.change(sidebar.getByLabelText('Sort notes by'), { target: { value: 'edited' } });
  expect(listTitles()).toEqual(['Mango', 'Apple', 'Zebra']);
  expect(JSON.parse(window.localStorage.getItem('shahFamily.notes.sort'))).toBe('edited');
});

test('filters the list by tag and finds tags typed with #', async () => {
  fakeServer([note(1, 'Budget', { tags: ['work'] }), note(2, 'Poems', { tags: ['ideas'] })]);
  await openNotes();
  const sidebar = within(screen.getByLabelText('Note list'));
  expect(sidebar.getByText(/#work/, { selector: '.nr-note-tag-mark' })).toBeInTheDocument();
  fireEvent.click(within(sidebar.getByRole('group', { name: 'Filter notes by tag' })).getByRole('button', { name: '#ideas' }));
  expect(listTitles()).toEqual(['Poems']);
  fireEvent.click(within(sidebar.getByRole('group', { name: 'Filter notes by tag' })).getByRole('button', { name: '#ideas' }));
  expect(listTitles()).toEqual(['Poems', 'Budget']);

  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: '#work' } });
  expect(listTitles()).toEqual(['Budget']);
});

test('searching keeps the notes screen and narrows the list to matching notes', async () => {
  fakeServer([note(1, 'Budget', { content: 'Rent and food' }), note(2, 'Poems', { content: 'Roses' })]);
  await openNotes();
  const editor = screen.getByLabelText('Note editor');
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: 'rent' } });
  expect(listTitles()).toEqual(['Budget']);
  expect(screen.getByText('1 result')).toBeInTheDocument();
  expect(screen.getByLabelText('Note editor')).toBe(editor);
  expect(editor).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Reminders' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: 'missing' } });
  expect(screen.getByText('No matching notes.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: '' } });
  expect(listTitles()).toEqual(['Poems', 'Budget']);
});

test('creates a note from a template and opens it with working checklists', async () => {
  const server = fakeServer([]);
  await openNotes();
  fireEvent.click(screen.getByLabelText('New from template'));
  fireEvent.click(screen.getByRole('button', { name: 'Task list' }));
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await waitFor(() => expect(within(content).getAllByRole('checkbox')).toHaveLength(3));
  expect(server.notes[0]).toMatchObject({ title: 'To-do list', content: expect.stringContaining('- [ ] First task') });
  expect(within(screen.getByLabelText('Note list')).getByText('To-do list')).toBeInTheDocument();
});

test('duplicates a note from its options menu, including unsaved edits of the open note', async () => {
  const server = fakeServer([note(1, 'Recipe', { tags: ['food'], group_name: 'Kitchen' })]);
  await openNotes();
  const sidebar = within(screen.getByLabelText('Note list'));
  fireEvent.click(sidebar.getByRole('button', { name: 'Options for Recipe' }));
  fireEvent.click(within(sidebar.getByRole('group', { name: 'Options for Recipe' })).getByRole('button', { name: 'Duplicate' }));
  await waitFor(() => expect(server.notes).toHaveLength(2));
  expect(server.notes[0]).toMatchObject({
    title: 'Recipe copy', content: 'Recipe text', tags: ['food'], group_name: 'Kitchen',
  });
  await waitFor(() => expect(sidebar.getByRole('button', { name: /^Recipe copy/ })).toHaveAttribute('aria-current', 'true'));
});

test('moves several selected notes to Trash at once and can undo it', async () => {
  const server = fakeServer([note(1, 'One'), note(2, 'Two'), note(3, 'Three')]);
  await openNotes();
  const sidebar = within(screen.getByLabelText('Note list'));
  fireEvent.click(sidebar.getByRole('button', { name: 'Select' }));
  fireEvent.click(sidebar.getByLabelText('Select One'));
  fireEvent.click(sidebar.getByLabelText('Select Three'));
  const bar = within(sidebar.getByRole('group', { name: 'Selected notes' }));
  expect(bar.getByText('2 selected')).toBeInTheDocument();
  fireEvent.click(bar.getByRole('button', { name: 'Move to Trash' }));
  await waitFor(() => expect(listTitles()).toEqual(['Two']));
  expect(server.notes.filter((item) => item.is_trash).map((item) => item.title).sort()).toEqual(['One', 'Three']);
  expect(screen.getByText('Moved 2 notes to Trash.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(listTitles()).toHaveLength(3));
});

test('shows note dates and word counts with the open note', async () => {
  fakeServer([note(1, 'Words', { content: 'One two three', tags: ['ideas'] })]);
  await openNotes();
  const details = within(await screen.findByRole('group', { name: 'Note details' }));
  expect(details.getByText(/^Created .* · Edited /)).toBeInTheDocument();
  expect(await details.findByText('3 words · 13 characters')).toBeInTheDocument();
  expect(details.getByRole('button', { name: /Tags: #ideas/ })).toBeInTheDocument();
});

async function placeCursorIn(content, text) {
  await act(async () => {
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(within(content).getByText(text, { selector: 'p' }));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

test('adds a link to selected text and saves it', async () => {
  const server = fakeServer([note(1, 'Links', { content: 'Visit our site' })]);
  await openNotes();
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await placeCursorIn(content, 'Visit our site');
  const toolbar = within(screen.getByRole('toolbar', { name: 'Note formatting' }));
  fireEvent.click(toolbar.getByText('Text styles'));
  fireEvent.click(toolbar.getByRole('button', { name: 'Link…' }));
  const address = toolbar.getByLabelText('Link address');
  fireEvent.change(address, { target: { value: 'javascript:alert(1)' } }); // eslint-disable-line no-script-url
  fireEvent.keyDown(address, { key: 'Enter' });
  expect(toolbar.getByRole('alert')).toHaveTextContent('Enter a web address');
  fireEvent.change(address, { target: { value: 'example.com' } });
  fireEvent.keyDown(address, { key: 'Enter' });
  expect(content.querySelector('a')).toHaveAttribute('href', 'https://example.com');
  await waitFor(() => expect(server.notes[0].content).toBe('[Visit our site](https://example.com)'), { timeout: 3000 });
});

test('moves checked items to the bottom and converts a checklist to bullets', async () => {
  const server = fakeServer([note(1, 'Groceries', { content: '- [x] Milk\n- [ ] Eggs\n- [ ] Bread' })]);
  await openNotes();
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await placeCursorIn(content, 'Eggs');
  const toolbar = within(screen.getByRole('toolbar', { name: 'Note formatting' }));
  fireEvent.click(toolbar.getByText('Lists'));
  fireEvent.click(toolbar.getByRole('button', { name: 'Move checked to bottom' }));
  expect([...content.querySelectorAll('li > div')].map((item) => item.textContent)).toEqual(['Eggs', 'Bread', 'Milk']);
  await waitFor(() => expect(server.notes[0].content.trimEnd()).toBe('- [ ] Eggs\n- [ ] Bread\n- [x] Milk'), { timeout: 3000 });

  fireEvent.click(toolbar.getByText('Lists'));
  fireEvent.click(toolbar.getByRole('button', { name: 'Convert checklist to bullets' }));
  expect(within(content).queryAllByRole('checkbox')).toHaveLength(0);
  await waitFor(() => expect(server.notes[0].content.trimEnd()).toBe('- Eggs\n- Bread\n- Milk'), { timeout: 3000 });
  fireEvent.click(toolbar.getByText('Lists'));
  expect(toolbar.getByRole('button', { name: 'Convert checklist to bullets' })).toBeDisabled();
});

test('Cmd/Ctrl+Enter checks the checklist item at the cursor', async () => {
  fakeServer([note(1, 'Groceries', { content: '- [ ] Milk' })]);
  await openNotes();
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  await placeCursorIn(content, 'Milk');
  fireEvent.keyDown(content, { key: 'Enter', ctrlKey: true });
  expect(within(content).getByRole('checkbox')).toBeChecked();
});

test('copies the note as plain text', async () => {
  fakeServer([note(1, 'Packing', { content: '## Clothes\n\n- [x] **Socks**' })]);
  const writeText = jest.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await openNotes();
  await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(screen.getByText('More'));
  fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('Packing\n\nClothes\n\n[x] Socks\n'));
  expect(await screen.findByText('Copied the note text.')).toBeInTheDocument();
  delete navigator.clipboard;
});

test('saves right away when the page is hidden', async () => {
  const server = fakeServer([note(1, 'Draft', { content: 'Before' })]);
  await openNotes();
  fireEvent.click(await screen.findByRole('button', { name: 'Rename' }));
  fireEvent.change(within(await screen.findByRole('dialog', { name: 'Rename note' })).getByLabelText('Title'),
    { target: { value: 'Draft 2' } });
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => expect(server.notes[0].title).toBe('Draft 2'), { timeout: 500 });
  delete document.visibilityState;
});

test('stars and unstars a note from its menu in the list, not from the More menu', async () => {
  const server = fakeServer([note(1, 'Plans'), note(2, 'Ideas')]);
  await openNotes();
  await screen.findByRole('textbox', { name: 'Note content' });
  const actions = screen.getByRole('button', { name: 'Rename' }).parentElement;
  expect([...actions.children].map((child) => child.querySelector('summary')?.textContent || child.getAttribute('aria-label') || child.textContent))
    .toEqual(['Rename', 'Share note', 'Move note to Trash', 'More']);
  fireEvent.click(screen.getByText('More'));
  expect(screen.queryByRole('button', { name: /^(Star|Unstar) note$/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Duplicate note' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit group' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Move to group' })).not.toBeInTheDocument();
  const sidebar = within(screen.getByLabelText('Note list'));
  fireEvent.click(sidebar.getByRole('button', { name: 'Options for Ideas' }));
  fireEvent.click(sidebar.getByRole('button', { name: 'Star note' }));
  await waitFor(() => expect(server.notes.find((item) => item.id === 2).is_pinned).toBe(true));
  fireEvent.click(sidebar.getByRole('button', { name: 'Options for Ideas' }));
  expect(await sidebar.findByRole('button', { name: 'Unstar note' })).toBeInTheDocument();
});
