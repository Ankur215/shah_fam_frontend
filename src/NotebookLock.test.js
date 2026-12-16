// Locked notebooks: a notebook can have its own password; its text is encrypted
// in the browser before saving, and its reminders stay visible.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Notebook from './Notebook';
import { RICH_DOCUMENT_PREFIX } from './noteDocument';
import { createLock, encryptWithSession, isEncrypted, unlockContent } from './noteLock';

jest.setTimeout(30000);

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

const CONTENT = RICH_DOCUMENT_PREFIX + JSON.stringify({
  document: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Account number 4471' }] },
    { type: 'noteReminders', attrs: { blockId: 'b1' } },
  ] },
  markdown: 'Account number 4471',
});

const reminder = {
  id: 5, title: 'Renew card', notebook_id: 1, block_id: 'b1', description: '', due_date: '2028-01-15',
  due_time: null, priority: 'None', is_completed: false, recurrence: null, snoozed_until: null,
  tags: [], subtasks: [], sort_order: 0, access: 'edit',
};

// Answers like the API: a locked notebook only accepts encrypted text. With
// `dropsLockFlag` it is an out-of-date API that ignores is_locked and lock_hint.
function fakeServer(notebook, { dropsLockFlag = false } = {}) {
  const state = { notebook: {
    id: 1, title: 'Bank', content: CONTENT, is_pinned: false, is_private: true, is_locked: false, lock_hint: null,
    access: 'edit', is_owner: true, updated_at: '2026-01-01T12:00:00', ...notebook,
  } };
  global.fetch = jest.fn(async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    if (dropsLockFlag && body) {
      delete body.is_locked;
      delete body.lock_hint;
    }
    if (url === '/api/notebooks/1' && options.method === 'PUT') {
      const locked = body.is_locked ?? state.notebook.is_locked;
      if (locked && !isEncrypted(body.content ?? state.notebook.content)) {
        return response({ error: 'This notebook is locked. Unlock it again and retry saving.' }, 400);
      }
      Object.assign(state.notebook, body, locked ? {} : { lock_hint: null });
      return response({ id: 1 });
    }
    if (url === '/api/notebooks') return response([state.notebook]);
    if (url === '/api/notebook-reminders') return response([reminder]);
    return response([]);
  });
  return state;
}

async function lockedNotebook(password, fields = {}) {
  const { session } = await createLock(password);
  return { content: await encryptWithSession(CONTENT, session), is_locked: true, ...fields };
}

const puts = () => global.fetch.mock.calls.filter(([url, options]) => url === '/api/notebooks/1' && options?.method === 'PUT')
  .map(([, options]) => JSON.parse(options.body));

function openMore() {
  fireEvent.click(screen.getByText('More'));
  return within(screen.getByLabelText('More notebook actions'));
}

async function unlock(password) {
  fireEvent.change(await screen.findByLabelText('Notebook password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
}

afterEach(() => {
  window.localStorage.clear();
  jest.restoreAllMocks();
});

test('locks a notebook with its own password, encrypting its text but not its reminders', async () => {
  const state = fakeServer();
  render(<Notebook />);
  await screen.findByRole('textbox', { name: 'Notebook content' });
  fireEvent.click(openMore().getByRole('button', { name: 'Lock notebook…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Lock notebook' }));
  expect(dialog.getByText(/still show in the Reminders tab and still send notifications/)).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Password'), { target: { value: 'tulip7' } });
  fireEvent.change(dialog.getByLabelText('Confirm password'), { target: { value: 'tulip7' } });
  fireEvent.change(dialog.getByLabelText(/Hint/), { target: { value: 'a flower' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lock notebook' }));

  const keyDialog = within(await screen.findByRole('dialog', { name: 'Save your recovery key' }));
  fireEvent.click(keyDialog.getByLabelText('I have saved this recovery key'));
  fireEvent.click(keyDialog.getByRole('button', { name: 'Done' }));

  const [sent] = puts();
  expect(sent).toMatchObject({ is_locked: true, lock_hint: 'a flower' });
  expect(isEncrypted(sent.content)).toBe(true);
  expect(sent.content).not.toContain('4471');
  expect((await unlockContent(state.notebook.content, 'tulip7')).plaintext).toBe(CONTENT);
  // The notebook locks at once: its text is hidden in the list and the editor.
  expect(await screen.findByRole('heading', { name: 'This notebook is locked' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Notebook content' })).not.toBeInTheDocument();
  expect(screen.getByText('🔒 Locked')).toBeInTheDocument();
  expect(screen.queryByText(/4471/)).not.toBeInTheDocument();
  // Its reminders still show in the Reminders tab.
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Notebook sections' })).getByRole('button', { name: 'Reminders' }));
  fireEvent.click(screen.getByRole('button', { name: /^Scheduled/ }));
  expect(await screen.findByLabelText('Reminder Renew card')).toBeInTheDocument();
});

test('unlocks a notebook with its password, saves its text encrypted, and locks it again', async () => {
  fakeServer(await lockedNotebook('tulip7', { lock_hint: 'a flower' }));
  render(<Notebook />);
  expect(await screen.findByRole('heading', { name: 'This notebook is locked' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show password hint' }));
  expect(screen.getByText('Hint: a flower')).toBeInTheDocument();
  // Copying or exporting needs it unlocked, so those wait until then.
  expect(openMore().queryByRole('button', { name: 'Copy text' })).not.toBeInTheDocument();

  await unlock('wrong-pass');
  expect(await screen.findByText('Wrong password. Try again.')).toBeInTheDocument();
  await unlock('tulip7');
  expect(await screen.findByText('Account number 4471')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Notebook title'), { target: { value: 'Bank details' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lock now' }));
  expect(await screen.findByRole('heading', { name: 'This notebook is locked' })).toBeInTheDocument();
  // The title saved before locking; the server never got readable text.
  expect(puts()).toEqual([{ title: 'Bank details' }]);
});

test('typing in an unlocked notebook is saved encrypted', async () => {
  const state = fakeServer(await lockedNotebook('tulip7'));
  render(<Notebook />);
  await unlock('tulip7');
  const editor = await screen.findByRole('textbox', { name: 'Notebook content' });
  await screen.findByText('Account number 4471');
  act(() => editor.editor.commands.insertContent(' and PIN 9090'));
  fireEvent.click(screen.getByRole('button', { name: 'Lock now' }));
  await screen.findByRole('heading', { name: 'This notebook is locked' });
  const [sent] = puts();
  expect(isEncrypted(sent.content)).toBe(true);
  expect(sent.content).not.toContain('9090');
  expect((await unlockContent(state.notebook.content, 'tulip7')).plaintext).toContain('PIN 9090');
});

test('removes a lock only with the current password', async () => {
  const state = fakeServer(await lockedNotebook('tulip7'));
  render(<Notebook />);
  await screen.findByRole('heading', { name: 'This notebook is locked' });
  fireEvent.click(openMore().getByRole('button', { name: 'Remove lock…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Remove lock' }));
  fireEvent.change(dialog.getByLabelText('Current password'), { target: { value: 'nope1' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Remove lock' }));
  expect(await dialog.findByText('The current password is wrong.')).toBeInTheDocument();
  expect(puts()).toEqual([]);

  fireEvent.change(dialog.getByLabelText('Current password'), { target: { value: 'tulip7' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Remove lock' }));
  const editor = await screen.findByRole('textbox', { name: 'Notebook content' });
  expect(within(editor).getByText('Account number 4471')).toBeInTheDocument();
  expect(puts()).toEqual([{ content: CONTENT, is_locked: false, lock_hint: null }]);
  expect(state.notebook.is_locked).toBe(false);
});

test('encrypted text without the lock flag still shows the lock screen, and saving puts the flag back', async () => {
  const { content } = await lockedNotebook('tulip7');
  const state = fakeServer({ content, is_locked: false });
  render(<Notebook />);
  expect(await screen.findByRole('heading', { name: 'This notebook is locked' })).toBeInTheDocument();
  expect(screen.getByText('🔒 Locked')).toBeInTheDocument();
  expect(screen.queryByText(/enc:v2:/)).not.toBeInTheDocument();
  await unlock('tulip7');
  const editor = await screen.findByRole('textbox', { name: 'Notebook content' });
  await screen.findByText('Account number 4471');
  act(() => editor.editor.commands.insertContent(' and PIN 9090'));
  fireEvent.click(screen.getByRole('button', { name: 'Lock now' }));
  await screen.findByRole('heading', { name: 'This notebook is locked' });
  const [sent] = puts();
  expect(sent.is_locked).toBe(true);
  expect(isEncrypted(sent.content)).toBe(true);
  expect(state.notebook.is_locked).toBe(true);
});

test('says so when the server does not keep the lock, and still gives the recovery key', async () => {
  const state = fakeServer({}, { dropsLockFlag: true });
  render(<Notebook />);
  await screen.findByRole('textbox', { name: 'Notebook content' });
  fireEvent.click(openMore().getByRole('button', { name: 'Lock notebook…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Lock notebook' }));
  fireEvent.change(dialog.getByLabelText('Password'), { target: { value: 'tulip7' } });
  fireEvent.change(dialog.getByLabelText('Confirm password'), { target: { value: 'tulip7' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lock notebook' }));
  expect(await screen.findByRole('dialog', { name: 'Save your recovery key' })).toBeInTheDocument();
  expect(screen.getByText(/the server did not save the lock\. Restart the API/)).toBeInTheDocument();
  expect(state.notebook.is_locked).toBe(false);
  expect(isEncrypted(state.notebook.content)).toBe(true);
  // The encrypted text is never shown as the notebook's text.
  expect(screen.getByRole('heading', { name: 'This notebook is locked' })).toBeInTheDocument();
});

test('search finds a locked notebook by its title and reminders, never its text', async () => {
  fakeServer(await lockedNotebook('tulip7'));
  render(<Notebook />);
  await screen.findByRole('heading', { name: 'This notebook is locked' });
  const search = screen.getByLabelText('Search notebooks');
  fireEvent.change(search, { target: { value: '4471' } });
  expect(await screen.findByText('No matching notebooks.')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'renew' } });
  expect(within(screen.getByLabelText('Notebook list')).getByText('Bank')).toBeInTheDocument();
});

test('someone who can only view a notebook cannot lock it', async () => {
  fakeServer({ access: 'view', is_owner: false });
  render(<Notebook />);
  await screen.findByRole('textbox', { name: 'Notebook content' });
  expect(openMore().queryByRole('button', { name: 'Lock notebook…' })).not.toBeInTheDocument();
});
