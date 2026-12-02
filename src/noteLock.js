// Password locks for notes. Each locked note has its own password. The note's
// text is encrypted in this browser before it is saved, so the server (and
// anyone with database access) only stores unreadable text. The password is
// never sent anywhere, so a forgotten password cannot be recovered.
//
// Stored format: "enc:v1:<iterations>:<salt>:<iv>:<ciphertext>" (base64 parts).
// The key is derived from the password with PBKDF2-SHA-256 and a random salt;
// the text is encrypted with AES-GCM, which also detects a wrong password.

export const LOCKED_PREFIX = 'enc:v1:';
const ITERATIONS = 600000;
export const MIN_PASSWORD_LENGTH = 4;

export class WrongPasswordError extends Error {
  constructor() {
    super('Wrong password.');
    this.name = 'WrongPasswordError';
  }
}

export function isEncrypted(content) {
  return typeof content === 'string' && content.startsWith(LOCKED_PREFIX);
}

// Web Crypto is only available on https:// pages and on localhost.
export function canLockNotes() {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

function toBase64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return window.btoa(binary);
}

function fromBase64(text) {
  return Uint8Array.from(window.atob(text), (char) => char.charCodeAt(0));
}

async function deriveKey(password, salt, iterations) {
  const material = await window.crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'],
  );
  return window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

// A session holds the derived key while a note is unlocked, so saving while
// editing does not re-run the slow password step. It lives only in memory.
export async function createLockSession(password) {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  return { key: await deriveKey(password, salt, ITERATIONS), salt, iterations: ITERATIONS };
}

export async function encryptWithSession(plaintext, session) {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, session.key, new TextEncoder().encode(plaintext),
  );
  return `${LOCKED_PREFIX}${session.iterations}:${toBase64(session.salt)}:${toBase64(iv)}:${toBase64(new Uint8Array(encrypted))}`;
}

// Returns { plaintext, session } or throws WrongPasswordError.
export async function unlockContent(content, password) {
  const parts = isEncrypted(content) ? content.slice(LOCKED_PREFIX.length).split(':') : [];
  if (parts.length !== 4) throw new Error('This locked note could not be read.');
  const [iterations, salt, iv, data] = [Number(parts[0]), ...parts.slice(1).map(fromBase64)];
  const key = await deriveKey(password, salt, iterations);
  try {
    const decrypted = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return { plaintext: new TextDecoder().decode(decrypted), session: { key, salt, iterations } };
  } catch {
    throw new WrongPasswordError();
  }
}
