// Password locks for notes. Each locked note has its own password and its own
// recovery key. The note's text is encrypted in this browser before it is
// saved, so the server (and anyone with database access) only stores
// unreadable text. Neither the password nor the recovery key is sent anywhere;
// if both are lost, the note cannot be recovered.
//
// Format v2 (current): "enc:v2:" + base64(JSON). A random note key encrypts the
// text (AES-GCM). That note key is stored twice, each copy encrypted with a key
// derived (PBKDF2-SHA-256) from the password or from the recovery key, so
// either one opens the note.
//
// Format v1 (older locks): "enc:v1:<iterations>:<salt>:<iv>:<ciphertext>", the
// text encrypted directly with the password-derived key and no recovery key.
// Such notes still open; changing their password upgrades them to v2.

const V1_PREFIX = 'enc:v1:';
const V2_PREFIX = 'enc:v2:';
const ITERATIONS = 600000;
// Recovery keys are long random values, so fewer derivation rounds are enough.
const RECOVERY_ITERATIONS = 100000;
export const MIN_PASSWORD_LENGTH = 4;
// An unlocked note or notebook locks again after this long without use.
export const AUTO_LOCK_MS = 10 * 60000;
// Recovery key alphabet without look-alikes (no 0/O, 1/I/L).
const KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class WrongPasswordError extends Error {
  constructor(message = 'Wrong password.') {
    super(message);
    this.name = 'WrongPasswordError';
  }
}

export function isEncrypted(content) {
  return typeof content === 'string' && (content.startsWith(V1_PREFIX) || content.startsWith(V2_PREFIX));
}

// Notes locked before recovery keys existed cannot be opened with one.
export function hasRecoveryKey(content) {
  return typeof content === 'string' && content.startsWith(V2_PREFIX);
}

// Web Crypto is only available on https:// pages and on localhost.
export function canLockNotes() {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

const subtle = () => window.crypto.subtle;
const random = (length) => window.crypto.getRandomValues(new Uint8Array(length));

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

async function deriveKey(secret, salt, iterations) {
  const material = await subtle().importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

async function seal(key, bytes) {
  const iv = random(12);
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return [toBase64(iv), toBase64(data)];
}

async function open(key, [iv, data]) {
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(data)));
}

const importNoteKey = (raw) => subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

// "K7QM-2XRT-…": 8 groups of 4 characters (about 158 bits of randomness).
export function generateRecoveryKey() {
  const bytes = random(32);
  const chars = [...bytes].map((byte) => KEY_ALPHABET[byte % KEY_ALPHABET.length]);
  return chars.join('').match(/.{4}/g).join('-');
}

// Spaces, dashes, and letter case do not matter when typing a recovery key.
export function normalizeRecoveryKey(value) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// A new lock: a fresh note key stored under the password and a new recovery
// key. Returns { session, recoveryKey }. The session lives only in memory and
// keeps saving the note in a form both secrets still open.
export async function createLock(password) {
  const recoveryKey = generateRecoveryKey();
  const raw = random(32);
  const passwordSalt = random(16);
  const recoverySalt = random(16);
  const header = {
    v: 2,
    i: ITERATIONS,
    ps: toBase64(passwordSalt),
    pw: await seal(await deriveKey(password, passwordSalt, ITERATIONS), raw),
    ri: RECOVERY_ITERATIONS,
    rs: toBase64(recoverySalt),
    rw: await seal(await deriveKey(normalizeRecoveryKey(recoveryKey), recoverySalt, RECOVERY_ITERATIONS), raw),
  };
  return { session: { key: await importNoteKey(raw), header }, recoveryKey };
}

export async function encryptWithSession(plaintext, session) {
  const sealed = await seal(session.key, new TextEncoder().encode(plaintext));
  if (session.header) {
    return V2_PREFIX + toBase64(new TextEncoder().encode(JSON.stringify({ ...session.header, c: sealed })));
  }
  // An older (v1) lock keeps its format until its password is changed.
  return `${V1_PREFIX}${session.iterations}:${toBase64(session.salt)}:${sealed[0]}:${sealed[1]}`;
}

function readV2(content) {
  try {
    const data = JSON.parse(new TextDecoder().decode(fromBase64(content.slice(V2_PREFIX.length))));
    if (data.v === 2 && Array.isArray(data.c) && Array.isArray(data.pw) && Array.isArray(data.rw)) return data;
  } catch {
    // Fall through to the error below.
  }
  throw new Error('This locked note could not be read.');
}

async function openV2(data, wrapped, secret, salt, iterations, error) {
  let raw;
  try {
    raw = await open(await deriveKey(secret, fromBase64(salt), iterations), wrapped);
  } catch {
    throw error;
  }
  const key = await importNoteKey(raw);
  const { c, ...header } = data;
  const plaintext = new TextDecoder().decode(await open(key, c));
  return { plaintext, session: { key, header } };
}

// Returns { plaintext, session } or throws WrongPasswordError.
export async function unlockContent(content, password) {
  if (hasRecoveryKey(content)) {
    const data = readV2(content);
    return openV2(data, data.pw, password, data.ps, data.i, new WrongPasswordError());
  }
  const parts = isEncrypted(content) ? content.slice(V1_PREFIX.length).split(':') : [];
  if (parts.length !== 4) throw new Error('This locked note could not be read.');
  const [iterations, salt, iv, data] = [Number(parts[0]), ...parts.slice(1).map(fromBase64)];
  const key = await deriveKey(password, salt, iterations);
  try {
    const decrypted = await subtle().decrypt({ name: 'AES-GCM', iv }, key, data);
    return { plaintext: new TextDecoder().decode(decrypted), session: { key, salt, iterations } };
  } catch {
    throw new WrongPasswordError();
  }
}

// Opens a note with its recovery key instead of its password.
export async function unlockWithRecoveryKey(content, recoveryKey) {
  if (!hasRecoveryKey(content)) throw new Error('This note was locked before recovery keys existed.');
  const data = readV2(content);
  return openV2(data, data.rw, normalizeRecoveryKey(recoveryKey), data.rs, data.ri,
    new WrongPasswordError('That recovery key does not match this note.'));
}
