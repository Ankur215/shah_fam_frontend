// Locked notes: each note can have its own password; its text is encrypted
// in the browser before saving.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import NotesReminders from './NotesReminders';
import { createLock, encryptWithSession, isEncrypted, unlockContent, unlockWithRecoveryKey } from './noteLock';

jest.setTimeout(30000);

function response(data, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) };
}

function fakeServer(notes) {
  const state = { notes: notes.map((note) => ({
    tags: [], group_name: null, is_pinned: false, is_locked: false, lock_hint: null,
    created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-01T12:00:00Z', ...note,
  })) };
  global.fetch = jest.fn(async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    const match = url.match(/^\/api\/notes\/(\d+)$/);
    if (match && options.method === 'PUT') {
      const target = state.notes.find((note) => note.id === Number(match[1]));
      // Like the server: a locked note only accepts encrypted text.
      const locked = body.is_locked ?? target.is_locked;
      if (locked && !isEncrypted(body.content ?? target.content)) return response({ error: 'Locked' }, 400);
      Object.assign(target, body, locked ? {} : { lock_hint: null });
      return response({ id: target.id });
    }
    if (url === '/api/notes') return response(state.notes);
    return response([]);
  });
  return state;
}

async function lockedNote(id, title, text, password, hint = null) {
  const { session, recoveryKey } = await createLock(password);
  return {
    id, title, content: await encryptWithSession(text, session), is_locked: true, lock_hint: hint,
    recoveryKey,
  };
}

// The recovery key dialog cannot be closed until the key is marked as saved.
async function saveRecoveryKey() {
  const dialog = within(await screen.findByRole('dialog', { name: 'Save your recovery key' }));
  const key = dialog.getByLabelText('Recovery key').textContent;
  expect(key).toMatch(/^([A-Z2-9]{4}-){7}[A-Z2-9]{4}$/);
  expect(dialog.getByRole('button', { name: 'Done' })).toBeDisabled();
  expect(dialog.getByRole('button', { name: 'Close form' })).toBeDisabled();
  fireEvent.click(dialog.getByLabelText('I have saved this recovery key'));
  fireEvent.click(dialog.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your recovery key' })).not.toBeInTheDocument());
  return key;
}

async function openNotes() {
  render(<NotesReminders />);
  await waitFor(() => expect(screen.getByLabelText('Search notes and reminders')).toBeEnabled());
}

function lastPut(state, id) {
  const calls = global.fetch.mock.calls.filter(([url, options]) => url === `/api/notes/${id}` && options?.method === 'PUT');
  return calls.length ? JSON.parse(calls.at(-1)[1].body) : null;
}

async function unlock(password) {
  fireEvent.change(screen.getByLabelText('Note password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
}

test('locks a note with its own password and encrypts its text', async () => {
  const state = fakeServer([{ id: 1, title: 'Bank', content: 'PIN 4471' }]);
  await openNotes();
  await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(screen.getByText('More'));
  fireEvent.click(screen.getByRole('button', { name: 'Lock note…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Lock note' }));
  expect(dialog.getByText('recovery key')).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Password'), { target: { value: 'abc' } });
  fireEvent.change(dialog.getByLabelText('Confirm password'), { target: { value: 'abc' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lock note' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('at least 4 characters');
  fireEvent.change(dialog.getByLabelText('Password'), { target: { value: 'river-stone' } });
  fireEvent.change(dialog.getByLabelText('Confirm password'), { target: { value: 'river-stones' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lock note' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('do not match');
  fireEvent.change(dialog.getByLabelText('Confirm password'), { target: { value: 'river-stone' } });
  fireEvent.change(dialog.getByLabelText(/^Hint/), { target: { value: 'where we hiked' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Lock note' }));

  const recoveryKey = await saveRecoveryKey();
  expect(await screen.findByRole('heading', { name: 'This note is locked' })).toBeInTheDocument();
  const saved = state.notes[0];
  expect((await unlockWithRecoveryKey(saved.content, recoveryKey)).plaintext).toBe('PIN 4471');
  expect(saved.is_locked).toBe(true);
  expect(saved.lock_hint).toBe('where we hiked');
  expect(saved.content).not.toContain('4471');
  expect((await unlockContent(saved.content, 'river-stone')).plaintext).toBe('PIN 4471');
  expect(screen.queryByRole('textbox', { name: 'Note content' })).not.toBeInTheDocument();
  expect(within(screen.getByLabelText('Note list')).getByText('Locked')).toBeInTheDocument();
});

test('unlocks with the right password, saves edits encrypted, and locks again', async () => {
  const state = fakeServer([await lockedNote(1, 'Bank', 'PIN 4471', 'river-stone', 'where we hiked')]);
  await openNotes();
  expect(await screen.findByRole('heading', { name: 'This note is locked' })).toBeInTheDocument();
  // Text-only actions are hidden while the note is locked.
  fireEvent.click(screen.getByText('More'));
  expect(screen.queryByRole('button', { name: 'Copy text' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Lock note…' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Show password hint' }));
  expect(screen.getByText('Hint: where we hiked')).toBeInTheDocument();
  await unlock('wrong-one');
  expect(await screen.findByText('Wrong password. Try again.')).toBeInTheDocument();
  await unlock('river-stone');
  const content = await screen.findByRole('textbox', { name: 'Note content' });
  expect(content).toHaveTextContent('PIN 4471');

  // Renaming saves the whole note, so its text is saved again: encrypted.
  fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
  fireEvent.change(await screen.findByPlaceholderText('Note title'), { target: { value: 'Bank details' } });
  await waitFor(() => expect(lastPut(state, 1)).not.toBeNull(), { timeout: 4000 });
  const put = lastPut(state, 1);
  expect(put.title).toBe('Bank details');
  expect(isEncrypted(put.content)).toBe(true);
  expect(put.content).not.toContain('4471');
  expect((await unlockContent(put.content, 'river-stone')).plaintext).toBe('PIN 4471');
  fireEvent.keyDown(document, { key: 'Escape' });

  fireEvent.click(screen.getByRole('button', { name: 'Lock now' }));
  expect(await screen.findByRole('heading', { name: 'This note is locked' })).toBeInTheDocument();
});

test('each note has its own password', async () => {
  fakeServer([
    await lockedNote(1, 'Bank', 'PIN 4471', 'river-stone'),
    await lockedNote(2, 'Diary', 'Dear diary', 'blue-door'),
  ]);
  await openNotes();
  fireEvent.click(await screen.findByRole('button', { name: /^Diary/ }));
  await screen.findByRole('form', { name: 'Diary is locked' });
  await unlock('river-stone');
  expect(await screen.findByText('Wrong password. Try again.')).toBeInTheDocument();
  await unlock('blue-door');
  expect(await screen.findByRole('textbox', { name: 'Note content' })).toHaveTextContent('Dear diary');
  // Unlocking one note does not unlock the other.
  fireEvent.click(screen.getByRole('button', { name: /^Bank/ }));
  expect(await screen.findByRole('form', { name: 'Bank is locked' })).toBeInTheDocument();
});

test('search does not look inside locked notes', async () => {
  fakeServer([await lockedNote(1, 'Bank', 'PIN 4471', 'river-stone')]);
  await openNotes();
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: '4471' } });
  expect(await screen.findByText('No matching notes.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search notes and reminders'), { target: { value: 'bank' } });
  expect(within(screen.getByLabelText('Note list')).getByText('Bank')).toBeInTheDocument();
});

test('changes the password and removes the lock after checking the current password', async () => {
  const state = fakeServer([await lockedNote(1, 'Bank', 'PIN 4471', 'river-stone', 'hike')]);
  await openNotes();
  await screen.findByRole('heading', { name: 'This note is locked' });
  await unlock('river-stone');
  await screen.findByRole('textbox', { name: 'Note content' });

  fireEvent.click(screen.getByText('More'));
  fireEvent.click(screen.getByRole('button', { name: 'Change password…' }));
  let dialog = within(screen.getByRole('dialog', { name: 'Change note password' }));
  expect(dialog.getByLabelText(/^Hint/)).toHaveValue('hike');
  fireEvent.change(dialog.getByLabelText('Current password'), { target: { value: 'nope' } });
  fireEvent.change(dialog.getByLabelText('New password'), { target: { value: 'green-gate' } });
  fireEvent.change(dialog.getByLabelText('Confirm password'), { target: { value: 'green-gate' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Change password' }));
  expect(await dialog.findByText('The current password is wrong.')).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Current password'), { target: { value: 'river-stone' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Change password' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Change note password' })).not.toBeInTheDocument());
  const newKey = await saveRecoveryKey();
  expect((await unlockWithRecoveryKey(state.notes[0].content, newKey)).plaintext).toBe('PIN 4471');
  expect((await unlockContent(state.notes[0].content, 'green-gate')).plaintext).toBe('PIN 4471');
  await expect(unlockContent(state.notes[0].content, 'river-stone')).rejects.toThrow('Wrong password');
  // Still open after changing the password.
  expect(screen.getByRole('textbox', { name: 'Note content' })).toBeInTheDocument();

  fireEvent.click(screen.getByText('More'));
  fireEvent.click(screen.getByRole('button', { name: 'Remove lock…' }));
  dialog = within(screen.getByRole('dialog', { name: 'Remove lock' }));
  fireEvent.change(dialog.getByLabelText('Current password'), { target: { value: 'green-gate' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Remove lock' }));
  await waitFor(() => expect(state.notes[0]).toEqual(expect.objectContaining({
    is_locked: false, lock_hint: null, content: 'PIN 4471',
  })));
  expect(await screen.findByText('Removed the lock from “Bank”.')).toBeInTheDocument();
});

test('a forgotten password: open with the recovery key, then choose a new password', async () => {
  const note = await lockedNote(1, 'Bank', 'PIN 4471', 'river-stone');
  const state = fakeServer([note]);
  await openNotes();
  await screen.findByRole('heading', { name: 'This note is locked' });
  fireEvent.click(screen.getByRole('button', { name: 'Forgot password? Use recovery key' }));
  fireEvent.change(screen.getByLabelText('Recovery key'), { target: { value: 'AAAA-BBBB' } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
  expect(await screen.findByText('That recovery key does not match this note.')).toBeInTheDocument();
  // Typed in lowercase with spaces: still accepted.
  fireEvent.change(screen.getByLabelText('Recovery key'), { target: { value: note.recoveryKey.toLowerCase().replace(/-/g, ' ') } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));

  const dialog = within(await screen.findByRole('dialog', { name: 'Choose a new password' }));
  expect(dialog.queryByLabelText('Current password')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Note content' })).toHaveTextContent('PIN 4471');
  fireEvent.change(dialog.getByLabelText('Password'), { target: { value: 'new-gate' } });
  fireEvent.change(dialog.getByLabelText('Confirm password'), { target: { value: 'new-gate' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save new password' }));
  const newKey = await saveRecoveryKey();
  expect(newKey).not.toBe(note.recoveryKey);

  const stored = state.notes[0].content;
  expect((await unlockContent(stored, 'new-gate')).plaintext).toBe('PIN 4471');
  expect((await unlockWithRecoveryKey(stored, newKey)).plaintext).toBe('PIN 4471');
  // The old password and the old recovery key no longer open it.
  await expect(unlockContent(stored, 'river-stone')).rejects.toThrow('Wrong password');
  await expect(unlockWithRecoveryKey(stored, note.recoveryKey)).rejects.toThrow('does not match');
  // The note stays open to keep working in.
  expect(screen.getByRole('textbox', { name: 'Note content' })).toBeInTheDocument();
});
