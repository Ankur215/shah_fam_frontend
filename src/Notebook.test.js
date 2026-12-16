import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Notebook from './Notebook';
import NotesReminders from './NotesReminders';
import { RICH_DOCUMENT_PREFIX } from './noteDocument';
import { noteReminderBlockIds } from './NotebookReminderBlock';
import { swipe } from './swipeTestHelpers';
import {
  NOTEBOOK_TEMPLATES, dueToday, newNotebookContent, notebookEditorContent, notebookExportText,
  notebookReminderSections, reminderStatus, sortNotebooks,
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

// The Notebook tab opens on All notebooks.
function renderNotebooks() {
  render(<Notebook />);
}

// The Reminders tab, which opens on its Today view.
function renderReminders() {
  render(<Notebook />);
  fireEvent.click(notebookTab('Reminders'));
}

afterEach(() => {
  // Remembered choices (hide completed, the Reminders view) must not leak between tests.
  window.localStorage.clear();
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
    // The last line adds below the section's last open reminder, not at the top.
    ['/api/notebook-reminders', expect.objectContaining({ title: 'Eye check-up', notebook_id: 1, block_id: 'b1', after_id: 5 })],
  ]));

  const complete = within(block).getByRole('button', { name: 'Complete Refill tablets' });
  await waitFor(() => expect(complete).toBeEnabled());
  fireEvent.click(complete);
  await waitFor(() => expect(calls('PUT', '/api/notebook-reminders/5')).toEqual([['/api/notebook-reminders/5', { is_completed: true }]]));
});

test('Enter on a reminder opens a line below it that adds there, one after another', async () => {
  mockApi({ reminders: [notebookReminder(), notebookReminder({ id: 6, title: 'Book scan', sort_order: 1 })] });
  renderNotebooks();
  const block = await screen.findByRole('region', { name: 'Reminders in this notebook' });
  fireEvent.keyDown(within(block).getByRole('textbox', { name: 'Reminder Refill tablets' }), { key: 'Enter' });
  const below = await within(block).findByRole('textbox', { name: 'New reminder after Refill tablets' });
  expect(below).toHaveFocus();
  // It sits between the reminder and the next one.
  const lines = within(block).getAllByRole('textbox').map((box) => box.getAttribute('aria-label'));
  expect(lines.slice(0, 3)).toEqual(['Reminder Refill tablets', 'New reminder after Refill tablets', 'Reminder Book scan']);

  fireEvent.change(below, { target: { value: 'Call pharmacy' } });
  fireEvent.keyDown(below, { key: 'Enter' });
  await waitFor(() => expect(calls('POST', '/api/notebook-reminders')).toEqual([
    ['/api/notebook-reminders', expect.objectContaining({ title: 'Call pharmacy', block_id: 'b1', after_id: 5 })],
  ]));
  // The line moves below the new reminder (id 9) for the next one.
  await waitFor(() => expect(within(block).queryByRole('textbox', { name: 'New reminder after Refill tablets' })).toBeNull());

  // Escape on an empty line closes it, without adding anything.
  fireEvent.keyDown(within(block).getByRole('textbox', { name: 'Reminder Book scan' }), { key: 'Enter' });
  const next = await within(block).findByRole('textbox', { name: 'New reminder after Book scan' });
  fireEvent.keyDown(next, { key: 'Escape' });
  await waitFor(() => expect(within(block).queryByRole('textbox', { name: 'New reminder after Book scan' })).toBeNull());
  expect(calls('POST', '/api/notebook-reminders')).toHaveLength(1);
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
    expect(menu.getAllByRole('button').map((button) => button.textContent)).toEqual(['Copy text', 'Export as text file', 'Lock notebook…']);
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
    .map((button) => button.textContent)).toEqual(['Reminders', 'All notebooks', 'Starred', 'Trash']);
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

test('Reminders opens on Today: what is due in every notebook, grouped by notebook', async () => {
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
  expect(notebookTab('All notebooks')).toHaveAttribute('aria-current', 'page');
  expect(within(screen.getByRole('navigation', { name: 'Notebook sections' })).queryByRole('button', { name: 'Today' })).toBeNull();
  fireEvent.click(notebookTab('Reminders'));
  const panel = await screen.findByRole('region', { name: 'Reminders' });
  expect(within(panel).getByRole('button', { name: 'Today (2)' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(panel).getByText('1 of 3 done')).toBeInTheDocument();
  // Starred notebooks first, as in the list; what was done today stays, last.
  expect(within(panel).getAllByRole('region').map((group) => group.getAttribute('aria-label')))
    .toEqual(['Dad', 'Mom']);
  expect(within(screen.getByRole('region', { name: 'Dad' })).getByRole('button', { name: 'Reopen Pay insurance' }))
    .toBeInTheDocument();
  const mom = within(screen.getByRole('region', { name: 'Mom' }));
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

test('Today searches what is due', async () => {
  mockApi({ reminders: [notebookReminder({ id: 5, due_date: '2020-01-01' }), notebookReminder({ id: 6, title: 'Later', due_date: '2099-01-01' })] });
  renderReminders();
  await screen.findByRole('region', { name: 'Mom' });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search notebooks' }), { target: { value: 'later' } });
  expect(await screen.findByText('No reminder matches.')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search notebooks' }), { target: { value: 'refill' } });
  expect(await screen.findByRole('region', { name: 'Mom' })).toBeInTheDocument();
});

test('Today with nothing due', async () => {
  mockApi({ reminders: [] });
  renderReminders();
  expect(await screen.findByText('Nothing due today.')).toBeInTheDocument();
});

test('a view-only notebook’s reminders show in Today without letting them change', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })],
    reminders: [notebookReminder({ due_date: '2020-01-01', access: 'view' })] });
  renderReminders();
  const mom = within(await screen.findByRole('region', { name: 'Mom' }));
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

// --- Reminders like the Reminders tab ---------------------------------------

const dadNotebook = (fields = {}) => momNotebook({
  id: 2, title: 'Dad', content: notebookContent(reminderBlock('b2')), ...fields,
});

test('names each reminders section after the heading above it', () => {
  const heading = (text) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] });
  const stored = RICH_DOCUMENT_PREFIX + JSON.stringify({ markdown: '', document: { type: 'doc', content: [
    heading('Reminders'), reminderBlock('a'), heading('To do'), reminderBlock('b'), heading('Reminders'), reminderBlock('c'),
  ] } });
  expect(notebookReminderSections(stored)).toEqual([
    { blockId: 'a', label: 'Reminders (1)' }, { blockId: 'b', label: 'To do' }, { blockId: 'c', label: 'Reminders (2)' },
  ]);
  expect(notebookReminderSections('Plain text')).toEqual([]);
  expect(notebookReminderSections(notebookContent(reminderBlock('x')))).toEqual([{ blockId: 'x', label: 'Reminders' }]);
});

test('hides, shows and clears completed reminders in a section, with one Undo', async () => {
  mockApi({ reminders: [notebookReminder(),
    notebookReminder({ id: 6, title: 'Old scan', is_completed: true, sort_order: 1 })] });
  renderNotebooks();
  const block = within(await screen.findByRole('region', { name: 'Reminders in this notebook' }));
  expect(block.getByRole('textbox', { name: 'Reminder Old scan' })).toBeInTheDocument();

  fireEvent.click(block.getByRole('button', { name: 'Hide completed (1)' }));
  expect(block.queryByRole('textbox', { name: 'Reminder Old scan' })).toBeNull();
  expect(JSON.parse(window.localStorage.getItem('shahFamily.notebook.showCompleted'))).toBe(false);
  fireEvent.click(block.getByRole('button', { name: 'Show completed (1)' }));
  expect(block.getByRole('textbox', { name: 'Reminder Old scan' })).toBeInTheDocument();

  fireEvent.click(block.getByRole('button', { name: 'Clear completed (1)' }));
  await waitFor(() => expect(calls('DELETE', '/api/notebook-reminders')).toEqual([['/api/notebook-reminders/6', null]]));
  expect(await screen.findByText('Moved 1 completed reminder to Trash.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(calls('POST', '/api/notebook-reminders/6/restore')).toHaveLength(1));
});

test('a view-only notebook can hide completed reminders but not clear them', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })],
    reminders: [notebookReminder({ is_completed: true, access: 'view' })] });
  renderNotebooks();
  const block = within(await screen.findByRole('region', { name: 'Reminders in this notebook' }));
  expect(block.getByRole('button', { name: 'Hide completed (1)' })).toBeInTheDocument();
  expect(block.queryByRole('button', { name: /Clear completed/ })).toBeNull();
});

test('moves a reminder to another notebook’s section', async () => {
  mockApi({ notebooks: [momNotebook(), dadNotebook()] });
  renderNotebooks();
  const block = within(await screen.findByRole('region', { name: 'Reminders in this notebook' }));
  fireEvent.click(block.getByRole('button', { name: 'Move Refill tablets to another notebook or section' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Move reminder' }));
  // Its own section is not offered, so Dad is the only choice.
  expect(dialog.getByRole('combobox', { name: 'Notebook' })).toHaveDisplayValue('Dad');
  fireEvent.click(dialog.getByRole('button', { name: 'Move' }));
  await waitFor(() => expect(calls('PUT', '/api/notebook-reminders/5')).toEqual([
    ['/api/notebook-reminders/5', { notebook_id: 2, block_id: 'b2' }],
  ]));
  expect(await screen.findByText('Moved "Refill tablets" to Dad.')).toBeInTheDocument();
});

test('offers no move when there is no other section, or the target is view-only', async () => {
  mockApi({ notebooks: [momNotebook(), dadNotebook({ access: 'view', is_owner: false })] });
  renderNotebooks();
  const block = within(await screen.findByRole('region', { name: 'Reminders in this notebook' }));
  expect(block.getByRole('button', { name: 'Details for Refill tablets' })).toBeInTheDocument();
  expect(block.queryByRole('button', { name: /^Move Refill tablets to another/ })).toBeNull();
});

test('the Reminders tab shows every notebook’s reminders by view, with filters', async () => {
  mockApi({ notebooks: [momNotebook(), dadNotebook()], reminders: [
    notebookReminder(),
    notebookReminder({ id: 6, title: 'Call clinic', notebook_id: 2, block_id: 'b2', due_date: null, is_flagged: true, priority: 'High' }),
    notebookReminder({ id: 7, title: 'Buy socks', notebook_id: 2, block_id: 'b2', due_date: null }),
    notebookReminder({ id: 8, title: 'Done thing', is_completed: true }),
  ] });
  renderReminders();
  const views = within(await screen.findByRole('group', { name: 'Reminder views' }));
  expect(views.getAllByRole('button').map((button) => button.textContent))
    .toEqual(['Today (0)', 'Scheduled (1)', 'All (3)', 'Flagged (1)', 'Completed (1)']);
  // Scheduled groups by day and names each reminder's notebook.
  fireEvent.click(views.getByRole('button', { name: 'Scheduled (1)' }));
  expect(screen.getByRole('textbox', { name: 'Reminder Refill tablets' }).closest('.nr-line')).toHaveTextContent('Mom');

  fireEvent.click(views.getByRole('button', { name: 'Flagged (1)' }));
  const dad = within(screen.getByRole('region', { name: 'Dad' }));
  expect(dad.getByRole('textbox', { name: 'Reminder Call clinic' })).toBeInTheDocument();
  expect(dad.getByRole('button', { name: 'Open Dad' })).toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem('shahFamily.notebook.remindersView'))).toBe('flagged');

  fireEvent.click(views.getByRole('button', { name: 'All (3)' }));
  expect(screen.getByRole('textbox', { name: 'Reminder Buy socks' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Priority' }), { target: { value: 'High' } });
  expect(screen.queryByRole('textbox', { name: 'Reminder Buy socks' })).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Reminder Call clinic' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByRole('textbox', { name: 'Reminder Buy socks' })).toBeInTheDocument();

  fireEvent.click(views.getByRole('button', { name: 'Completed (1)' }));
  expect(screen.getByRole('textbox', { name: 'Reminder Done thing' })).toBeInTheDocument();
});

test('Quick Add asks for a new reminder and adds it below the section’s last open one', async () => {
  mockApi();
  render(<Notebook createRequest={{ kind: 'reminder', at: 1 }} onCreateHandled={jest.fn()} />);
  const dialog = within(await screen.findByRole('dialog', { name: 'New reminder' }));
  expect(dialog.getByRole('combobox', { name: 'Notebook' })).toHaveDisplayValue('Mom');
  fireEvent.click(dialog.getByRole('button', { name: 'Add' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('Enter what to be reminded about.');
  expect(calls('POST', '/api/notebook-reminders')).toEqual([]);

  fireEvent.change(dialog.getByRole('textbox', { name: 'Reminder' }), { target: { value: 'Call clinic' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(calls('POST', '/api/notebook-reminders')).toEqual([
    ['/api/notebook-reminders', expect.objectContaining({ title: 'Call clinic', notebook_id: 1, block_id: 'b1', after_id: 5 })],
  ]));
  expect(await screen.findByText('Added "Call clinic" to Mom.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'New reminder' })).toBeNull();
});

test('Quick Add offers a new notebook when no notebook it can edit has a reminders section', async () => {
  mockApi({ notebooks: [momNotebook({ content: notebookContent() }), dadNotebook({ access: 'view', is_owner: false })] });
  render(<Notebook createRequest={{ kind: 'reminder', at: 1 }} onCreateHandled={jest.fn()} />);
  const dialog = within(await screen.findByRole('dialog', { name: 'New reminder' }));
  expect(dialog.getByText('No notebook has a reminders section yet.')).toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'New notebook' }));
  await waitFor(() => expect(calls('POST', '/api/notebooks')).toHaveLength(1));
});

test('"n" jumps to the new-reminder line, but not while typing', async () => {
  mockApi();
  renderNotebooks();
  const line = await screen.findByRole('textbox', { name: 'Add a reminder to this notebook' });
  const search = screen.getByRole('searchbox', { name: 'Search notebooks' });
  search.focus();
  fireEvent.keyDown(search, { key: 'n' });
  expect(search).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('complementary', { name: 'Notebook list' }), { key: 'n' });
  expect(line).toHaveFocus();
});

test('a notebook’s reminder status counts what is open and what is overdue', () => {
  const now = new Date(2026, 5, 10, 9, 0);
  expect(reminderStatus([
    notebookReminder({ due_date: '2026-06-01' }),
    notebookReminder({ due_date: '2026-06-20' }),
    notebookReminder({ due_date: null }),
    notebookReminder({ due_date: '2026-06-01', is_completed: true }),
  ], now)).toEqual({ open: 3, overdue: 1 });
  expect(reminderStatus([], now)).toEqual({ open: 0, overdue: 0 });
});

test('notebooks sort by recent edits, title or open reminders, starred first', () => {
  const notebooks = [
    momNotebook({ id: 1, title: 'mom', updated_at: '2026-01-02T00:00:00' }),
    momNotebook({ id: 2, title: 'Dad', updated_at: '2026-01-03T00:00:00' }),
    momNotebook({ id: 3, title: 'Zed', updated_at: '2026-01-01T00:00:00', is_pinned: true }),
  ];
  const open = { 1: 5, 2: 1, 3: 0 };
  const ids = (sort) => sortNotebooks(notebooks, sort, (notebook) => open[notebook.id]).map((notebook) => notebook.id);
  expect(ids('recent')).toEqual([3, 2, 1]);
  expect(ids('title')).toEqual([3, 2, 1]);
  expect(ids('reminders')).toEqual([3, 1, 2]);
  expect(ids('unknown')).toEqual([3, 2, 1]);
});

test('each notebook in the list says how its reminders stand, and the list can be sorted', async () => {
  mockApi({
    notebooks: [momNotebook({ updated_at: '2026-01-02T00:00:00' }),
      dadNotebook({ title: 'Ann', updated_at: '2026-01-03T00:00:00' })],
    reminders: [notebookReminder({ due_date: '2020-01-01' }), notebookReminder({ id: 6, title: 'Later', due_date: '2099-01-01' }),
      notebookReminder({ id: 7, notebook_id: 2, block_id: 'b2', is_completed: true })],
  });
  renderNotebooks();
  const list = within(await screen.findByRole('complementary', { name: 'Notebook list' }));
  const rows = () => list.getAllByRole('button', { name: /^(Mom|Ann)/ }).map((button) => button.textContent);
  expect(rows()[1]).toMatch(/◷ 2 open · 1 overdue$/);
  // All of Ann's reminders are done: no status.
  expect(rows()[0]).not.toMatch(/open/);
  const sortBy = list.getByRole('combobox', { name: 'Sort notebooks by' });
  expect(sortBy).toHaveDisplayValue('Recently edited');
  fireEvent.change(sortBy, { target: { value: 'reminders' } });
  expect(rows()[0]).toMatch(/^Mom/);
  expect(JSON.parse(window.localStorage.getItem('shahFamily.notebook.sort'))).toBe('reminders');
});

// jsdom has no PointerEvent; a MouseEvent with the pointer fields is enough here.
class TestPointerEvent extends MouseEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.pointerType = init.pointerType || 'mouse';
    this.pointerId = init.pointerId || 1;
  }
}

test('drags a reminder into place, or moves it with the arrow keys on its handle', async () => {
  const original = window.PointerEvent;
  window.PointerEvent = TestPointerEvent;
  // Reminder lines are 40px tall, one under the other (other elements keep jsdom's empty box).
  const realBox = HTMLElement.prototype.getBoundingClientRect;
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function box() {
    if (!this.classList.contains('nr-line')) return realBox.call(this);
    const index = [...this.parentElement.children].indexOf(this);
    return { top: index * 40, height: 40, bottom: index * 40 + 40, left: 0, right: 0, width: 0, x: 0, y: index * 40 };
  });
  try {
    mockApi({ reminders: [
      notebookReminder({ id: 5, title: 'First', sort_order: 0 }),
      notebookReminder({ id: 6, title: 'Second', sort_order: 1 }),
      notebookReminder({ id: 7, title: 'Third', sort_order: 2 }),
      notebookReminder({ id: 8, title: 'Done', sort_order: 3, is_completed: true }),
    ] });
    renderNotebooks();
    const block = within(await screen.findByRole('region', { name: 'Reminders in this notebook' }));
    // Completed reminders stay last, so they have no handle.
    expect(block.queryByRole('button', { name: /^Reorder Done/ })).toBeNull();
    const handle = block.getByRole('button', { name: 'Reorder First (drag, or use the arrow keys)' });
    await waitFor(() => expect(handle).toBeEnabled());

    // Drag First below Second (Second's middle is at 60px, Third's at 100px).
    fireEvent.pointerDown(handle, { clientY: 20, button: 0 });
    fireEvent.pointerMove(window, { clientY: 90 });
    expect(block.getByRole('textbox', { name: 'Reminder First' }).closest('.nr-line')).toHaveClass('nr-line-dragging');
    expect(block.getByRole('textbox', { name: 'Reminder Third' }).closest('.nr-line')).toHaveClass('nr-line-drop-before');
    fireEvent.pointerUp(window, { clientY: 90 });
    await waitFor(() => expect(calls('PUT', '/api/notebook-reminders/order')).toEqual([
      ['/api/notebook-reminders/order', { ids: [6, 5, 7, 8] }],
    ]));

    // A cancelled drag changes nothing.
    fireEvent.pointerDown(handle, { clientY: 20, button: 0 });
    fireEvent.pointerMove(window, { clientY: 130 });
    fireEvent(window, new TestPointerEvent('pointercancel'));
    expect(calls('PUT', '/api/notebook-reminders/order')).toHaveLength(1);

    // The arrow keys move one place; nothing moves past the end.
    await waitFor(() => expect(handle).toBeEnabled());
    fireEvent.keyDown(block.getByRole('button', { name: /^Reorder Third/ }), { key: 'ArrowDown' });
    fireEvent.keyDown(block.getByRole('button', { name: /^Reorder Third/ }), { key: 'ArrowUp' });
    await waitFor(() => expect(calls('PUT', '/api/notebook-reminders/order')).toHaveLength(2));
    expect(calls('PUT', '/api/notebook-reminders/order')[1][1]).toEqual({ ids: [5, 7, 6, 8] });
  } finally {
    window.PointerEvent = original;
  }
});

test('a view-only notebook’s reminders have no drag handle', async () => {
  mockApi({ notebooks: [momNotebook({ access: 'view', is_owner: false })], reminders: [
    notebookReminder({ id: 5, title: 'First', access: 'view' }), notebookReminder({ id: 6, title: 'Second', access: 'view' }),
  ] });
  renderNotebooks();
  const block = within(await screen.findByRole('region', { name: 'Reminders in this notebook' }));
  expect(block.queryByRole('button', { name: /^Reorder/ })).toBeNull();
});
