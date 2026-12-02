import {
  WrongPasswordError, createLockSession, encryptWithSession, isEncrypted, unlockContent,
} from './noteLock';

test('encrypts note text that only the right password can read', async () => {
  const session = await createLockSession('blue-door');
  const text = 'Locker code 4471 — ünïcode ✓\n'.repeat(2000);
  const stored = await encryptWithSession(text, session);
  expect(isEncrypted(stored)).toBe(true);
  expect(stored).not.toContain('4471');
  // A fresh IV each time: the same text never encrypts the same way twice.
  expect(await encryptWithSession(text, session)).not.toBe(stored);
  const { plaintext, session: reopened } = await unlockContent(stored, 'blue-door');
  expect(plaintext).toBe(text);
  // The reopened session keeps saving in a form the password still opens.
  const resaved = await encryptWithSession('changed', reopened);
  expect((await unlockContent(resaved, 'blue-door')).plaintext).toBe('changed');
  await expect(unlockContent(stored, 'Blue-door')).rejects.toBeInstanceOf(WrongPasswordError);
}, 30000);

test('rejects text that is not a locked note', async () => {
  expect(isEncrypted('hello')).toBe(false);
  await expect(unlockContent('enc:v1:broken', 'x')).rejects.toThrow('could not be read');
});
