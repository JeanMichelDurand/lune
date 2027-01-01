// Encrypted backup file: export and restore (docs/contracts/CRYPTO.md, section 1).
// The file is one line of text, because phones share and keep text files without trouble.
import { today } from '../core/dates.js';
import { KIND, fromBase64Url, open, seal, toBase64Url } from './envelope.js';

const PREFIX = 'LUNE-BACKUP-1:';
const DASH = PREFIX.charCodeAt(4); // the binary envelope has its version number there

/** First 16 hex digits of the SHA-256: tells a damaged file from a wrong passphrase. */
async function checksum(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash.subarray(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Encrypts the whole Data document. The caller shares or downloads `bytes`. */
export async function exportBackup(data, passphrase) {
  if (data === null || typeof data !== 'object') throw new Error('invalid-data');
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const envelope = await seal(KIND.BACKUP, plaintext, passphrase);
  return {
    filename: `lune-${today()}.txt`,
    type: 'text/plain',
    bytes: new TextEncoder().encode(`${PREFIX}${toBase64Url(envelope)}:${await checksum(envelope)}`),
  };
}

const isBinary = (bytes) => bytes[0] === 0x4c && bytes[1] === 0x55 && bytes[2] === 0x4e && bytes[3] === 0x45 && bytes[4] !== DASH;

/** False for a bare binary envelope: damage then looks like a wrong passphrase. */
export const hasChecksum = (bytes) => !isBinary(bytes);

/** The envelope held by a backup file, text or binary. */
async function envelopeOf(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new Error('bad-format');
  if (isBinary(bytes)) return bytes;
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('bad-format');
  }
  // Mail and note applications can add line breaks.
  const line = text.replace(/\s+/g, '');
  if (!line.startsWith(PREFIX)) throw new Error('bad-format');
  const [, encoded, expected] = /^([\w-]+):([0-9a-f]{16})$/.exec(line.slice(PREFIX.length)) ?? [];
  let envelope;
  try {
    envelope = fromBase64Url(encoded);
  } catch {
    throw new Error('damaged');
  }
  if ((await checksum(envelope)) !== expected) throw new Error('damaged');
  return envelope;
}

/**
 * Decrypts a backup and returns the parsed JSON, not validated: the caller runs validateData.
 * Throws Error('bad-format' | 'damaged' | 'bad-passphrase'); the first two do not depend on
 * the passphrase. A damaged binary envelope gives 'bad-passphrase' (see hasChecksum).
 */
export async function importBackup(bytes, passphrase) {
  const plaintext = await open(KIND.BACKUP, await envelopeOf(bytes), passphrase);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
  } catch {
    // The parser's own message quotes the text it read: it must not get out.
    throw new Error('bad-format');
  }
}
