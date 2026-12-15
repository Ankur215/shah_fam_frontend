import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Notebook from './Notebook';
import NotesReminders from './NotesReminders';
import { RICH_DOCUMENT_PREFIX } from './noteDocument';
import { noteReminderBlockIds } from './NotebookReminderBlock';
import { swipe } from './swipeTestHelpers';
import {
  NOTEBOOK_TEMPLATES, dueSoon, dueToday, newNotebookContent, notebookEditorContent, notebookExportText,
} from './notebookDocument';
import { answerConfirmation } from './confirmTestHelpers';

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

function notebookContent(...blocks) {
  const document = { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Doctor said rest.' }] },
    ...blocks,
  ] };
  return RICH_DOCUMENT_PREFIX + JSON.stringify({ document, markdown: 'Doctor said rest.' });
}
const reminderBlock = (blockId = 'b1') => ({ type: 'noteReminders', attrs: { blockId } });

const momNotebook = (fields = {}) => ({
  id: 1, title: 'Mom', content: notebookContent(reminderBlock()), is_pinned: false, is_private: true,
  access: 'edit', is_owner: true, updated_at: '2026-01-01T12:00:00', ...fields,
});
const notebookReminder = (fields = {}) => ({
  id: 5, title: 'Refill tablets', notebook_id: 1, block_id: 'b1', description: '',
  due_date: '2028-01-15', due_time: null, priority: 'None', is_completed: false, recurrence: null,
  snoozed_until: null, tags: [], subtasks: [], sort_order: 0, access: 'edit', ...fields,
});

function mockApi({ notebooks = [momNotebook()], reminders = [notebookReminder()], trashNotebooks = [], trashReminders = [] } = {}) {
  global.fetch = jest.fn((url, options) => {
    if (options?.method === 'POST' && url === '/api/notebooks') return Promise.resolve(response({ id: 3 }, 201));
    if (options?.method === 'POST' && url === '/api/notebook-reminders') return Promise.resolve(response({ id: 9 }, 201));
    if (options?.method) return Promise.resolve(response({ id: 1 }));
    return Promise.resolve(response({
      '/api/notebooks': notebooks,
      '/api/notebook-reminders': reminders,
      '/api/notebooks?trash=true': trashNotebooks,
      '/api/notebook-reminders?trash=true': trashReminders,
    }[url] ?? []));
  });
}

const calls = (method, prefix) => global.fetch.mock.calls
  .filter(([url, options]) => options?.method === method && url.startsWith(prefix))
  .map(([url, options]) => [url, options.body ? JSON.parse(options.body) : null]);

async function openSectionsMenu() {
  await screen.findByRole('textbox', { name: 'Notebook content' });
  const menu = screen.getByRole('group', { name: 'Add a section' });
  fireEvent.click(within(menu).getByText('Sections'));
  return menu;
}

const notebookTab = (name) => within(screen.getByRole('navigation', { name: 'Notebook sections' })).getByRole('button', { name });

// The Notebook tab opens on Today; most tests work in All notebooks.
function renderNotebooks() {
  render(<Notebook />);
  fireEvent.click(notebookTab('All notebooks'));
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
});

test('finds the reminder block ids in a document', () => {
  expect(noteReminderBlockIds({ type: 'doc', content: [
    { type: 'paragraph' }, reminderBlock('a'),
    { type: 'blockquote', content: [reminderBlock('b')] },
  ] })).toEqual(['a', 'b']);
});

test('is the first tab of the Daily Planner, loading only notebooks', async () => {
  mockApi();
  render(<NotesReminders startView="Notebook" />);
  fireEvent.click(notebookTab('All notebooks'));
  const nav = screen.getByRole('navigation', { name: 'Notes and reminders navigation' });
  expect(within(nav).getAllByRole('button').map((button) => button.textContent))
    .toEqual(['Notebook', 'Notes', 'Reminders', 'Habits']);
  expect(await screen.findByRole('region', { name: 'Reminders in this notebook' })).toBeInTheDocument();
  expect(global.fetch.mock.calls.map(([url]) => url)).toContain('/api/notebooks');
});

test('shows a notebook’s reminders in its section, and adds and completes them there', async () => {
  mockApi();
  renderNotebooks();
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  expect(within(block).getByRole('textbox', { name: 'Reminder Refill tablets' })).toBeInTheDocument();

  const line = within(block).getByRole('textbox', { name: 'Add a reminder to this notebook' });
  fireEvent.change(line, { target: { value: 'Eye check-up' } });
  fireEvent.keyDown(line, { key: 'Enter' });
  await waitFor(() => expect(calls('POST', '/api/notebook-reminders')).toEqual([
    ['/api/notebook-reminders', expect.objectContaining({ title: 'Eye check-up', notebook_id: 1, block_id: 'b1' })],
  ]));

  const complete = within(block).getByRole('button', { name: 'Complete Refill tablets' });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() => expect(calls('PUT', '/api/notebook-reminders/5')).toEqual([['/api/notebook-reminders/5', { is_completed: true }]]));
});

test('a view-only notebook shows its reminders without letting them change', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })], reminders: [notebookReminder({ access: 'view' })] });
  renderNotebooks();
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  expect(within(block).getByRole('button', { name: 'Complete Refill tablets' })).toBeDisabled();
  expect(within(block).queryByRole('textbox', { name: 'Add a reminder to this notebook' })).not.toBeInTheDocument();
  expect(screen.getByText('Shared with you (view only).')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Move notebook to Trash' })).not.toBeInTheDocument();
});

test('adds a reminders section under its own heading and saves the notebook', async () => {
  mockApi({ notebooks: [momNotebook({ content: '' })], reminders: [] });
  renderNotebooks();
  const menu = await openSectionsMenu();
  fireEvent.click(within(menu).getByRole('button', { name: 'Reminders section' }));

  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  const editor = screen.getByRole('textbox', { name: 'Notebook content' });
  expect(within(editor).getByRole('heading', { name: 'Reminders', level: 2 })).toBeInTheDocument();
  await waitFor(() => expect(window.getSelection().toString()).toBe('Reminders'));
  await waitFor(() => expect(calls('PUT', '/api/notebooks/1').length).toBeGreaterThan(0), { timeout: 3000 });
  const [, saved] = calls('PUT', '/api/notebooks/1').at(-1);
  expect(saved.content.startsWith(RICH_DOCUMENT_PREFIX)).toBe(true);
  expect(saved.content).toContain('"type":"noteReminders"');

  // An empty reminders box can be taken out again; the heading stays.
  fireEvent.click(within(block).getByRole('button', { name: 'Remove reminders' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Reminders in this notebook' })).not.toBeInTheDocument());
});

test('adds a notes section: a heading to rename, with a line to write in below it', async () => {
  mockApi({ notebooks: [momNotebook({ content: 'Plain text' })], reminders: [] });
  renderNotebooks();
  const menu = await openSectionsMenu();
  fireEvent.click(within(menu).getByRole('button', { name: 'Notes section' }));
  const editor = screen.getByRole('textbox', { name: 'Notebook content' });
  const heading = await within(editor).findByRole('heading', { name: 'Notes', level: 2 });
  await waitFor(() => expect(window.getSelection().toString()).toBe('Notes'));
  expect(heading.nextElementSibling.tagName).toBe('P');
  // Added at the start, the section holds the text below it, and folds.
  fireEvent.click(within(editor).getByRole('button', { name: 'Collapse section Notes' }));
  await waitFor(() => expect(within(editor).getByText('Plain text').closest('.nr-folded-content')).not.toBeNull());
});

test('cannot add a reminders section to a notebook the person can only view', async () => {
  mockApi({ notebooks: [momNotebook({ content: 'Plain text', access: 'view', is_owner: false })], reminders: [] });
  renderNotebooks();
  await screen.findByRole('textbox', { name: 'Notebook content' });
  expect(within(screen.getByRole('group', { name: 'Add a section' })).getByText('Sections'))
    .toHaveAttribute('aria-disabled', 'true');
});

test('folding a heading hides the reminders under it', async () => {
  const document = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'To do' }] }, reminderBlock(),
  ] };
  mockApi({ notebooks: [momNotebook({ content: RICH_DOCUMENT_PREFIX + JSON.stringify({ document, markdown: '## To do' }) })] });
  renderNotebooks();
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(screen.getByRole('button', { name: 'Collapse section To do' }));
  await waitFor(() => expect(block.closest('.nr-folded-content')).not.toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Expand section To do' }));
  await waitFor(() => expect(block.closest('.nr-folded-content')).toBeNull());
});

test('keeps reminders whose section was removed and can put it back', async () => {
  mockApi({ notebooks: [momNotebook({ content: 'Plain text' })] });
  renderNotebooks();
  const loose = await screen.findByRole('region', { name: 'Reminders removed from the notebook text' });
  expect(within(loose).getByRole('textbox', { name: 'Reminder Refill tablets' })).toBeInTheDocument();
  fireEvent.click(within(loose).getByRole('button', { name: 'Put back in the notebook' }));
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  expect(within(block).getByRole('textbox', { name: 'Reminder Refill tablets' })).toBeInTheDocument();
});

test('creates a new notebook as a notebook and opens it', async () => {
  mockApi({ notebooks: [], reminders: [] });
  renderNotebooks();
  fireEvent.click(await screen.findByRole('button', { name: 'New notebook' }));
  await waitFor(() => expect(calls('POST', '/api/notebooks')).toHaveLength(1));
  const [[, created]] = calls('POST', '/api/notebooks');
  expect(created.title).toBe('New notebook');
  // It starts with a Notes section and a Reminders section.
  const { document } = JSON.parse(created.content.slice(RICH_DOCUMENT_PREFIX.length));
  expect(document.content.filter((node) => node.type === 'heading').map((node) => node.content[0].text))
    .toEqual(['Notes', 'Reminders']);
  expect(noteReminderBlockIds(document)).toHaveLength(1);
});

test('a template starts a notebook with its sections', async () => {
  mockApi({ notebooks: [], reminders: [] });
  renderNotebooks();
  fireEvent.click(await screen.findByLabelText('New notebook from template'));
  const templates = screen.getByLabelText('Notebook templates');
  expect(within(templates).getAllByRole('button').map((button) => button.textContent))
    .toEqual(NOTEBOOK_TEMPLATES.map((template) => template.label));
  fireEvent.click(within(templates).getByRole('button', { name: 'Trip' }));
  await waitFor(() => expect(calls('POST', '/api/notebooks')).toHaveLength(1));
  const [[, created]] = calls('POST', '/api/notebooks');
  expect(created.title).toBe('New trip');
  const { document, markdown } = JSON.parse(created.content.slice(RICH_DOCUMENT_PREFIX.length));
  expect(markdown).toBe('## Plan\n\n## Packing\n\n## To do');
  expect(noteReminderBlockIds(document)).toHaveLength(1);
});

test('the starting text of every template is a valid notebook', () => {
  NOTEBOOK_TEMPLATES.forEach((template) => {
    expect(notebookEditorContent(newNotebookContent(template.sections))).not.toBeNull();
  });
});

test('moving a notebook to Trash can be undone', async () => {
  mockApi();
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(screen.getByRole('button', { name: 'Move notebook to Trash' }));
  await waitFor(() => expect(calls('DELETE', '/api/notebooks/1')).toHaveLength(1));
  expect(await screen.findByText('Moved "Mom" to Trash.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(calls('POST', '/api/notebooks/1/restore')).toHaveLength(1));
});

test('moving a reminder to Trash can be undone', async () => {
  mockApi();
  renderNotebooks();
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  const trash = within(block).getByRole('button', { name: 'Trash Refill tablets' });
  await waitFor(() => expect(trash).toBeEnabled());
  fireEvent.click(trash);
  await waitFor(() => expect(calls('DELETE', '/api/notebook-reminders/5')).toHaveLength(1));
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(calls('POST', '/api/notebook-reminders/5/restore')).toHaveLength(1));
});

test('saving a notebook updates the list without loading everything again', async () => {
  mockApi();
  renderNotebooks();
  const title = await screen.findByRole('textbox', { name: 'Notebook title' });
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  const loads = () => global.fetch.mock.calls.filter(([, options]) => !options?.method).length;
  const before = loads();
  fireEvent.change(title, { target: { value: 'Mother' } });
  await waitFor(() => expect(calls('PUT', '/api/notebooks/1')).toEqual([['/api/notebooks/1', { title: 'Mother' }]]),
    { timeout: 3000 });
  expect(await screen.findByRole('button', { name: /^Mother/ })).toBeInTheDocument();
  expect(loads()).toBe(before);
});

test('a notebook shared with you is marked in the list', async () => {
  mockApi({ notebooks: [momNotebook({ is_owner: false })] });
  renderNotebooks();
  expect(await screen.findByRole('button', { name: /^Mom.*Shared with you/ })).toBeInTheDocument();
});

test('a failed load says so', async () => {
  global.fetch = jest.fn(() => Promise.resolve(response({ error: 'Offline' }, 503)));
  renderNotebooks();
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load notebooks: Offline');
});

test('search finds a notebook by the reminders in it', async () => {
  mockApi({ notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Recipes', content: 'Soup' })] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  expect(screen.getByRole('button', { name: /^Recipes/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search notebooks'), { target: { value: 'refill' } });
  expect(await screen.findByText('1 result')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Recipes/ })).not.toBeInTheDocument();
});

test('Trash lists deleted notebooks and their reminders, to restore', async () => {
  mockApi({ trashNotebooks: [momNotebook({ id: 4, title: 'Old notebook' })], trashReminders: [notebookReminder({ id: 7, title: 'Old errand' })] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notebook sections' })).getByRole('button', { name: 'Trash' }));
  expect(await screen.findByRole('heading', { name: 'Old notebook' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Old errand' })).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Restore' })[1]);
  await waitFor(() => expect(calls('POST', '/api/notebook-reminders/7/restore')).toHaveLength(1));
});

test('Trash names a reminder’s notebook, and warns that a notebook goes with its reminders', async () => {
  mockApi({ trashNotebooks: [momNotebook({ id: 4, title: 'Old notebook' })],
    trashReminders: [notebookReminder({ id: 7, title: 'Old errand' }), notebookReminder({ id: 8, title: 'Lost one', notebook_id: 99 })] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(notebookTab('Trash'));
  expect(await screen.findByText('Reminder in Mom')).toBeInTheDocument();
  expect(screen.getByText('Reminder in a notebook')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete Old notebook permanently' }));
  const question = await answerConfirmation('Permanently delete "Old notebook" and its reminders?', 'Cancel');
  expect(question).toHaveTextContent('This cannot be undone.');
  expect(calls('DELETE', '/api/notebooks/4')).toEqual([]);
});

test('the notebook text for copying lists its reminders after its text', () => {
  expect(notebookExportText({ title: 'Mom', content: 'Doctor said rest.' }, [
    notebookReminder(), notebookReminder({ id: 6, title: 'Book check-up', is_completed: true, due_date: null }),
  ])).toBe('Mom\n\nDoctor said rest.\n\nReminders\n[ ] Refill tablets (due 2028-01-15)\n[x] Book check-up\n');
  expect(notebookExportText({ title: 'Mom', content: '' })).toBe('Mom\n');
});

test('the More menu copies the notebook text, and leaves pinning and copying to the ⋯ menu', async () => {
  mockApi({ notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Dad', content: '' })] });
  const writeText = jest.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  try {
    renderNotebooks();
    await screen.findByRole('region', { name: 'Reminders in this notebook' });
    fireEvent.click(screen.getByText('More'));
    fireEvent.click(within(screen.getByLabelText('More notebook actions')).getByRole('button', { name: 'Copy text' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('[ ] Refill tablets')));
    expect(await screen.findByText('Copied the notebook text.')).toBeInTheDocument();

    fireEvent.click(screen.getByText('More'));
    const menu = within(screen.getByLabelText('More notebook actions'));
    expect(menu.getAllByRole('button').map((button) => button.textContent)).toEqual(['Copy text', 'Export as text file']);
  } finally {
    delete navigator.clipboard;
  }
});

test('starred notebooks come first in the list', async () => {
  mockApi({ notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Dad', content: '', is_pinned: true })] });
  renderNotebooks();
  const list = await screen.findByRole('complementary', { name: 'Notebook list' });
  await waitFor(() => expect(within(list).getAllByRole('button').filter((button) => button.querySelector('strong'))
    .map((button) => button.querySelector('strong').textContent)).toEqual(['Dad', 'Mom']));
  expect(within(list).getByText(/Starred/)).toBeInTheDocument();
});

test('a view-only notebook can be copied but not starred', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(screen.getByText('More'));
  const menu = screen.getByLabelText('More notebook actions');
  expect(within(menu).getByRole('button', { name: 'Copy text' })).toBeInTheDocument();
  expect(within(menu).queryByRole('button', { name: 'Star notebook' })).not.toBeInTheDocument();
});


test('the Starred tab lists only starred notebooks', async () => {
  mockApi({ notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Dad', content: '', is_pinned: true })] });
  renderNotebooks();
  await screen.findByRole('button', { name: 'Options for Mom' });
  expect(within(screen.getByRole('navigation', { name: 'Notebook sections' })).getAllByRole('button')
    .map((button) => button.textContent)).toEqual(['Today', 'All notebooks', 'Starred', 'Trash']);
  fireEvent.click(notebookTab('Starred'));
  const list = await screen.findByRole('complementary', { name: 'Notebook list' });
  expect(await within(list).findByRole('heading', { name: 'Starred notebooks' })).toBeInTheDocument();
  expect(within(list).getByRole('button', { name: /^Dad/ })).toHaveAttribute('aria-current', 'true');
  expect(within(list).queryByRole('button', { name: /^Mom/ })).not.toBeInTheDocument();
});

test('the Starred tab says how to star when nothing is starred', async () => {
  mockApi();
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(notebookTab('Starred'));
  expect(await screen.findByText('No starred notebooks')).toBeInTheDocument();
  expect(screen.getByText('Star a notebook to keep it close.')).toBeInTheDocument();
});

test('a notebook’s row menu stars it', async () => {
  mockApi({ notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Dad', content: '' })] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(screen.getByRole('button', { name: 'Options for Dad' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'Options for Dad' })).getByRole('button', { name: 'Star notebook' }));
  await waitFor(() => expect(calls('PUT', '/api/notebooks/2')).toEqual([['/api/notebooks/2', { is_pinned: true }]]));
  expect(screen.queryByRole('group', { name: 'Options for Dad' })).not.toBeInTheDocument();
});

test('the row menu closes with Escape', async () => {
  mockApi();
  renderNotebooks();
  fireEvent.click(await screen.findByRole('button', { name: 'Options for Mom' }));
  expect(screen.getByRole('group', { name: 'Options for Mom' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('group', { name: 'Options for Mom' })).not.toBeInTheDocument();
});

test('Duplicate copies the notebook’s text and its open reminders into a new notebook', async () => {
  mockApi({ reminders: [
    notebookReminder({ id: 5, sort_order: 1, recurrence: 'weekly', recurrence_interval: 2, recurrence_days: ['mon'] }),
    notebookReminder({ id: 6, title: 'Done already', is_completed: true }),
    notebookReminder({ id: 7, title: 'Call clinic', sort_order: 0, block_id: 'b2', due_date: null }),
  ] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.click(screen.getByRole('button', { name: 'Options for Mom' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'Options for Mom' })).getByRole('button', { name: 'Duplicate' }));
  await waitFor(() => expect(calls('POST', '/api/notebook-reminders')).toHaveLength(2));
  expect(calls('POST', '/api/notebooks')).toEqual([['/api/notebooks', { title: 'Mom copy', content: momNotebook().content }]]);
  expect(calls('POST', '/api/notebook-reminders')).toEqual([
    ['/api/notebook-reminders', expect.objectContaining({ title: 'Call clinic', notebook_id: 3, block_id: 'b2', due_date: null })],
    ['/api/notebook-reminders', expect.objectContaining({
      title: 'Refill tablets', notebook_id: 3, block_id: 'b1', due_date: '2028-01-15',
      recurrence: 'weekly', recurrence_interval: 2, recurrence_days: ['mon'],
    })],
  ]);
  expect(calls('POST', '/api/notebook-reminders')[0][1]).not.toHaveProperty('id');
  expect(calls('POST', '/api/notebook-reminders')[0][1]).not.toHaveProperty('is_completed');
});

test('a view-only notebook can be duplicated but not starred', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })], reminders: [] });
  renderNotebooks();
  fireEvent.click(await screen.findByRole('button', { name: 'Options for Mom' }));
  const rowMenu = screen.getByRole('group', { name: 'Options for Mom' });
  expect(within(rowMenu).queryByRole('button', { name: 'Star notebook' })).not.toBeInTheDocument();
  fireEvent.click(within(rowMenu).getByRole('button', { name: 'Duplicate' }));
  await waitFor(() => expect(calls('POST', '/api/notebooks')).toEqual([
    ['/api/notebooks', expect.objectContaining({ title: 'Mom copy' })],
  ]));
});

test('a failed duplicate says so', async () => {
  mockApi();
  const loaded = global.fetch.getMockImplementation();
  global.fetch.mockImplementation((url, options) => (options?.method === 'POST' && url === '/api/notebooks'
    ? Promise.resolve(response({ error: 'Could not create note.' }, 503)) : loaded(url, options)));
  renderNotebooks();
  fireEvent.click(await screen.findByRole('button', { name: 'Options for Mom' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'Options for Mom' })).getByRole('button', { name: 'Duplicate' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not duplicate the notebook: Could not create note.');
  expect(calls('POST', '/api/notebook-reminders')).toEqual([]);
});

test('the Notebook tab counts its reminders that are overdue or due today', async () => {
  mockApi({ reminders: [
    notebookReminder({ id: 5, due_date: '2020-01-01' }),
    notebookReminder({ id: 6, title: 'Done', due_date: '2020-01-01', is_completed: true }),
    notebookReminder({ id: 7, title: 'Later', due_date: '2099-01-01' }),
  ] });
  render(<NotesReminders startView="Habits" />);
  const tab = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: /^Notebook/ });
  await waitFor(() => expect(tab).toHaveTextContent('Notebook1'));
  expect(tab).toHaveAccessibleDescription('1 reminder in notebooks overdue or due today');
});

test('the Notebook tab’s count follows changes made in the Notebook', async () => {
  let reminders = [notebookReminder({ id: 5, due_date: '2020-01-01' })];
  mockApi();
  const loaded = global.fetch.getMockImplementation();
  global.fetch.mockImplementation((url, options) => {
    if (options?.method === 'PUT' && url === '/api/notebook-reminders/5') reminders = [];
    if (!options?.method && url === '/api/notebook-reminders') return Promise.resolve(response(reminders));
    return loaded(url, options);
  });
  render(<NotesReminders startView="Notebook" />);
  fireEvent.click(notebookTab('All notebooks'));
  const tab = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: /^Notebook/ });
  await waitFor(() => expect(tab).toHaveTextContent('Notebook1'));
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  const complete = within(block).getByRole('button', { name: 'Complete Refill tablets' });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() => expect(tab).toHaveTextContent(/^Notebook$/));
});

const at = (hours, days = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hours, 0, 0, 0);
  return date;
};
const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

test('a reminder is due today when it is open and due by the end of today, or was done today', () => {
  const now = at(12);
  const today = dayOf(now);
  expect(dueToday(notebookReminder({ due_date: today }), now)).toBe(true);
  expect(dueToday(notebookReminder({ due_date: '2020-01-01' }), now)).toBe(true);
  expect(dueToday(notebookReminder({ due_date: dayOf(at(12, 1)) }), now)).toBe(false);
  expect(dueToday(notebookReminder({ due_date: null }), now)).toBe(false);
  // Snoozed until tomorrow: not today.
  expect(dueToday(notebookReminder({ due_date: today, snoozed_until: at(9, 1).toISOString() }), now)).toBe(false);
  expect(dueToday(notebookReminder({ due_date: today, is_completed: true, completed_at: at(8).toISOString() }), now)).toBe(true);
  expect(dueToday(notebookReminder({ due_date: '2020-01-01', is_completed: true, completed_at: at(8, -1).toISOString() }), now))
    .toBe(false);
});

test('Today is the first tab: what is due in every notebook, grouped by notebook', async () => {
  const today = dayOf(new Date());
  mockApi({
    notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Dad', content: '', is_pinned: true })],
    reminders: [
      notebookReminder({ id: 5, due_date: '2020-01-01' }),
      notebookReminder({ id: 6, title: 'Book eye check-up', due_date: today }),
      notebookReminder({ id: 7, title: 'Pay insurance', notebook_id: 2, due_date: today,
        is_completed: true, completed_at: new Date().toISOString() }),
      notebookReminder({ id: 8, title: 'Next month', due_date: '2099-01-01' }),
    ],
  });
  render(<Notebook />);
  expect(notebookTab('Today')).toHaveAttribute('aria-current', 'page');
  const panel = await screen.findByRole('region', { name: 'Due today' });
  expect(within(panel).getByText('1 of 3 done')).toBeInTheDocument();
  // Starred notebooks first, as in the list.
  expect(within(panel).getAllByRole('region').map((group) => group.getAttribute('aria-label')))
    .toEqual(['Due in Dad', 'Due in Mom']);
  const mom = within(screen.getByRole('region', { name: 'Due in Mom' }));
  expect(mom.getByRole('textbox', { name: 'Reminder Refill tablets' })).toBeInTheDocument();
  expect(mom.getByRole('textbox', { name: 'Reminder Book eye check-up' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Reminder Next month' })).not.toBeInTheDocument();
  // Reminders from different sections are not reordered here.
  screen.getAllByRole('button', { name: /^Move .* (up|down)$/ }).forEach((button) => expect(button).toBeDisabled());

  const complete = mom.getByRole('button', { name: 'Complete Refill tablets' });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() => expect(calls('PUT', '/api/notebook-reminders/5'))
    .toEqual([['/api/notebook-reminders/5', { is_completed: true }]]));

  fireEvent.click(mom.getByRole('button', { name: 'Open Mom' }));
  expect(notebookTab('All notebooks')).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('textbox', { name: 'Notebook title' })).toHaveValue('Mom');
});

test('Today says when nothing is due, and searches what is due', async () => {
  mockApi({ reminders: [notebookReminder({ id: 5, due_date: '2020-01-01' }), notebookReminder({ id: 6, title: 'Later', due_date: '2099-01-01' })] });
  render(<Notebook />);
  await screen.findByRole('region', { name: 'Due in Mom' });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search notebooks' }), { target: { value: 'later' } });
  expect(await screen.findByText('No reminder due today matches your search.')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search notebooks' }), { target: { value: 'refill' } });
  expect(await screen.findByRole('region', { name: 'Due in Mom' })).toBeInTheDocument();
});

test('Today with nothing due', async () => {
  mockApi({ reminders: [] });
  render(<Notebook />);
  expect(await screen.findByText('Nothing due today.')).toBeInTheDocument();
});

test('a view-only notebook’s reminders show in Today without letting them change', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })],
    reminders: [notebookReminder({ due_date: '2020-01-01', access: 'view' })] });
  render(<Notebook />);
  const mom = within(await screen.findByRole('region', { name: 'Due in Mom' }));
  expect(mom.getByRole('button', { name: 'Complete Refill tablets' })).toBeDisabled();
});

test('on a phone, opening a notebook shows it, and ‹ Notebooks goes back to the list', async () => {
  mockApi({ notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Dad', content: '' })] });
  renderNotebooks();
  const list = await screen.findByRole('complementary', { name: 'Notebook list' });
  // The workspace marks when the open notebook takes the screen (NotesReminders.css hides the list then).
  const workspace = list.parentElement;
  expect(workspace).not.toHaveClass('nr-note-detail-open');
  fireEvent.click(within(list).getByRole('button', { name: /^Dad/ }));
  await waitFor(() => expect(workspace).toHaveClass('nr-note-detail-open'));
  expect(await screen.findByRole('textbox', { name: 'Notebook title' })).toHaveValue('Dad');
  fireEvent.click(screen.getByRole('button', { name: '‹ Notebooks' }));
  await waitFor(() => expect(workspace).not.toHaveClass('nr-note-detail-open'));
});

test('the back button, Sections, formatting and the notebook actions share one toolbar', async () => {
  mockApi({ notebooks: [momNotebook()] });
  renderNotebooks();
  const list = await screen.findByRole('complementary', { name: 'Notebook list' });
  fireEvent.click(within(list).getByRole('button', { name: /^Mom/ }));
  const editor = await screen.findByRole('region', { name: 'Notebook editor' });
  const toolbar = within(editor).getByRole('group', { name: 'Add a section' }).parentElement;
  for (const name of ['‹ Notebooks', 'Share notebook', 'Move notebook to Trash', 'Indent']) {
    expect(within(toolbar).getByRole('button', { name })).toBeInTheDocument();
  }
  expect(within(toolbar).getByLabelText('More notebook actions')).toBeInTheDocument();
});

test('a reminder is coming up when it is open and due after today, within 7 days', () => {
  const now = new Date(2026, 5, 10, 9, 0);
  expect(dueSoon(notebookReminder({ due_date: '2026-06-11' }), now)).toBe(true);
  expect(dueSoon(notebookReminder({ due_date: '2026-06-17' }), now)).toBe(true);
  expect(dueSoon(notebookReminder({ due_date: '2026-06-18' }), now)).toBe(false);
  expect(dueSoon(notebookReminder({ due_date: '2026-06-10' }), now)).toBe(false);
  expect(dueSoon(notebookReminder({ due_date: '2026-06-12', is_completed: true }), now)).toBe(false);
  expect(dueSoon(notebookReminder({ due_date: null }), now)).toBe(false);
});

test('Today lists the next 7 days under a fold', async () => {
  const soon = new Date();
  soon.setDate(soon.getDate() + 3);
  mockApi({ reminders: [notebookReminder({ id: 6, title: 'Book eye check-up', due_date: dayOf(soon) }),
    notebookReminder({ id: 8, title: 'Next month', due_date: '2099-01-01' })] });
  render(<Notebook />);
  fireEvent.click(await screen.findByText('Next 7 days (1)'));
  const group = within(screen.getByRole('region', { name: 'Coming up in Mom' }));
  expect(group.getByRole('textbox', { name: 'Reminder Book eye check-up' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Reminder Next month' })).not.toBeInTheDocument();
});

test('Quick Add creates one new notebook, even after leaving the tab and coming back', async () => {
  mockApi();
  render(<NotesReminders startView="Notebook" createRequest={{ kind: 'notebook', at: 1 }} />);
  await waitFor(() => expect(calls('POST', '/api/notebooks')).toHaveLength(1));
  const nav = within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }));
  fireEvent.click(nav.getByRole('button', { name: 'Habits' }));
  fireEvent.click(nav.getByRole('button', { name: 'Notebook' }));
  await screen.findByRole('navigation', { name: 'Notes and reminders navigation' });
  await waitFor(() => expect(global.fetch.mock.calls.filter(([url]) => url === '/api/notebooks').length).toBeGreaterThan(2));
  expect(calls('POST', '/api/notebooks')).toHaveLength(1);
});

// Swiping on a touch screen.
const notebookRow = (title) => screen.getByRole('button', { name: `Options for ${title}` }).closest('.nr-note-list-row');

test('swiping a reminder right completes it and swiping left moves it to Trash', async () => {
  mockApi();
  renderNotebooks();
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  const complete = within(block).getByRole('button', { name: 'Complete Refill tablets' });
  await waitFor(() => expect(complete).toBeEnabled());
  swipe(complete.closest('li'), 100);
  await waitFor(() => expect(calls('PUT', '/api/notebook-reminders/5')).toEqual([['/api/notebook-reminders/5', { is_completed: true }]]));
  // Rows do not swipe while a change is being saved.
  await waitFor(() => expect(within(block).getByRole('button', { name: 'Trash Refill tablets' })).toBeEnabled());
  swipe(complete.closest('li'), -100);
  await waitFor(() => expect(calls('DELETE', '/api/notebook-reminders/5')).toHaveLength(1));
});

test('a view-only reminder does not swipe', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })], reminders: [notebookReminder({ access: 'view' })] });
  renderNotebooks();
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  const line = within(block).getByRole('textbox', { name: 'Reminder Refill tablets' }).closest('li');
  swipe(line, 100);
  swipe(line, -100);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(calls('PUT', '/api/notebook-reminders/5')).toEqual([]);
  expect(calls('DELETE', '/api/notebook-reminders/5')).toEqual([]);
});

test('swiping a notebook right stars it, and left moves it to Trash with Undo while the open one stays open', async () => {
  mockApi({ notebooks: [momNotebook(), momNotebook({ id: 2, title: 'Dad', content: '' })] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  swipe(notebookRow('Dad'), 100);
  await waitFor(() => expect(calls('PUT', '/api/notebooks/2')).toEqual([['/api/notebooks/2', { is_pinned: true }]]));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Move notebook to Trash' })).toBeEnabled());
  swipe(notebookRow('Dad'), -100);
  await waitFor(() => expect(calls('DELETE', '/api/notebooks/2')).toHaveLength(1));
  expect(await screen.findByText('Moved "Dad" to Trash.')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Reminders in this notebook' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(calls('POST', '/api/notebooks/2/restore')).toHaveLength(1));
});

test('a view-only notebook does not swipe', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })] });
  renderNotebooks();
  await screen.findByRole('region', { name: 'Reminders in this notebook' });
  swipe(notebookRow('Mom'), 100);
  swipe(notebookRow('Mom'), -100);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(calls('PUT', '/api/notebooks/1')).toEqual([]);
  expect(calls('DELETE', '/api/notebooks/1')).toEqual([]);
});
