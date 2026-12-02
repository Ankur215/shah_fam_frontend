import {
  WrongPasswordError, createLock, encryptWithSession, generateRecoveryKey, hasRecoveryKey, isEncrypted,
  normalizeRecoveryKey, unlockContent, unlockWithRecoveryKey,
} from './noteLock';

jest.setTimeout(30000);

test('encrypts note text that only the right password or recovery key can read', async () => {
  const { session, recoveryKey } = await createLock('blue-door');
  expect(recoveryKey).toMatch(/^([A-HJ-KM-NP-Z2-9]{4}-){7}[A-HJ-KM-NP-Z2-9]{4}$/);
  const text = 'Locker code 4471 — ünïcode ✓\n'.repeat(2000);
  const stored = await encryptWithSession(text, session);
  expect(isEncrypted(stored)).toBe(true);
  expect(hasRecoveryKey(stored)).toBe(true);
  expect(stored).not.toContain('4471');
  // A fresh IV each time: the same text never encrypts the same way twice.
  expect(await encryptWithSession(text, session)).not.toBe(stored);

  const byPassword = await unlockContent(stored, 'blue-door');
  expect(byPassword.plaintext).toBe(text);
  // Spaces, dashes, and case do not matter in a typed recovery key.
  const byRecovery = await unlockWithRecoveryKey(stored, ` ${recoveryKey.toLowerCase().replace(/-/g, ' ')} `);
  expect(byRecovery.plaintext).toBe(text);

  // Saving from either session keeps both ways in working.
  for (const opened of [byPassword, byRecovery]) {
    const resaved = await encryptWithSession('changed', opened.session);
    expect((await unlockContent(resaved, 'blue-door')).plaintext).toBe('changed');
    expect((await unlockWithRecoveryKey(resaved, recoveryKey)).plaintext).toBe('changed');
  }
  await expect(unlockContent(stored, 'Blue-door')).rejects.toBeInstanceOf(WrongPasswordError);
  await expect(unlockWithRecoveryKey(stored, generateRecoveryKey())).rejects.toThrow('does not match');
});

test('notes locked before recovery keys still open with their password', async () => {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const material = await window.crypto.subtle.importKey('raw', new TextEncoder().encode('old-pass'), 'PBKDF2', false, ['deriveKey']);
  const key = await window.crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 1000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const data = new Uint8Array(await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('legacy')));
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const legacy = `enc:v1:1000:${b64(salt)}:${b64(iv)}:${b64(data)}`;
  expect(hasRecoveryKey(legacy)).toBe(false);
  const opened = await unlockContent(legacy, 'old-pass');
  expect(opened.plaintext).toBe('legacy');
  // Saving keeps the old format, which the same password still opens.
  const resaved = await encryptWithSession('edited', opened.session);
  expect(resaved.startsWith('enc:v1:')).toBe(true);
  expect((await unlockContent(resaved, 'old-pass')).plaintext).toBe('edited');
  await expect(unlockWithRecoveryKey(legacy, 'ABCD')).rejects.toThrow('before recovery keys');
});

test('rejects text that is not a locked note', async () => {
  expect(isEncrypted('hello')).toBe(false);
  expect(normalizeRecoveryKey('ab-cd ef')).toBe('ABCDEF');
  await expect(unlockContent('enc:v1:broken', 'x')).rejects.toThrow('could not be read');
  await expect(unlockContent('enc:v2:bm90IGpzb24=', 'x')).rejects.toThrow('could not be read');
});
