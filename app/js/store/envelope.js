// Passphrase-encrypted container for the backup file and the share link.
// Binary layout: docs/contracts/CRYPTO.md, section 1.
import { ITERATIONS, IV_BYTES, SALT_BYTES, TAG_BYTES, deriveKey, iterationsAllowed, randomBytes } from './kdf.js';

export const KIND = Object.freeze({ BACKUP: 1, SHARE: 2 });

const MAGIC = [0x4c, 0x55, 0x4e, 0x45]; // "LUNE"
const VERSION = 1;
const OFFSET = { version: 4, kind: 5, iterations: 6, salt: 10, iv: 26, body: 38 };

const isKind = (kind) => Object.values(KIND).includes(kind);

const MIN_PASSPHRASE = 12; // Unicode code points, after normalisation

const normalise = (passphrase) => passphrase.normalize('NFKC').trim();

// The header is authenticated as a whole, so it is also the AAD.
const gcm = (header) => ({
  name: 'AES-GCM',
  iv: header.slice(OFFSET.iv, OFFSET.iv + IV_BYTES),
  additionalData: header,
  tagLength: TAG_BYTES * 8,
});

/**
 * Encrypts `plaintext` (Uint8Array) under a passphrase. Fresh salt and IV each time.
 * Throws Error('weak-passphrase') when the passphrase is too short.
 */
export async function seal(kind, plaintext, passphrase) {
  if (!isKind(kind)) throw new Error('bad-format');
  const secret = normalise(passphrase);
  if ([...secret].length < MIN_PASSPHRASE) throw new Error('weak-passphrase');
  const header = new Uint8Array(OFFSET.body);
  header.set(MAGIC, 0);
  header[OFFSET.version] = VERSION;
  header[OFFSET.kind] = kind;
  new DataView(header.buffer).setUint32(OFFSET.iterations, ITERATIONS, false);
  const salt = randomBytes(SALT_BYTES);
  header.set(salt, OFFSET.salt);
  header.set(randomBytes(IV_BYTES), OFFSET.iv);

  const key = await deriveKey(secret, salt, ITERATIONS, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt(gcm(header), key, plaintext));
  const out = new Uint8Array(header.length + body.length);
  out.set(header, 0);
  out.set(body, header.length);
  return out;
}

/** Decrypts an envelope of the given kind. Throws Error('bad-format' | 'bad-passphrase'). */
export async function open(kind, bytes, passphrase) {
  if (!isKind(kind) || !(bytes instanceof Uint8Array) || bytes.length < OFFSET.body + TAG_BYTES) throw new Error('bad-format');
  const header = bytes.slice(0, OFFSET.body);
  const iterations = new DataView(header.buffer).getUint32(OFFSET.iterations, false);
  if (
    MAGIC.some((byte, i) => header[i] !== byte) ||
    header[OFFSET.version] !== VERSION ||
    header[OFFSET.kind] !== kind ||
    !iterationsAllowed(iterations)
  ) {
    throw new Error('bad-format');
  }
  const body = bytes.slice(OFFSET.body);
  const salt = header.slice(OFFSET.salt, OFFSET.salt + SALT_BYTES);
  const key = await deriveKey(normalise(passphrase), salt, iterations, ['decrypt']);
  try {
    return new Uint8Array(await crypto.subtle.decrypt(gcm(header), key, body));
  } catch {
    throw new Error('bad-passphrase');
  }
}

/** base64url without padding. */
export function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** Strict inverse of toBase64Url: anything it could not have produced is 'bad-format'. */
export function fromBase64Url(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str) || str.length % 4 === 1) {
    throw new Error('bad-format');
  }
  const binary = atob(str.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  if (toBase64Url(bytes) !== str) throw new Error('bad-format'); // stray bits in the last character
  return bytes;
}
