// Encrypted backup file: export and restore (docs/contracts/CRYPTO.md, section 1).
import { today } from '../core/dates.js';
import { KIND, open, seal } from './envelope.js';

/** Encrypts the whole Data document. The caller offers `bytes` as a download. */
export async function exportBackup(data, passphrase) {
  if (data === null || typeof data !== 'object') throw new Error('invalid-data');
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  return { filename: `lune-${today()}.lune`, bytes: await seal(KIND.BACKUP, plaintext, passphrase) };
}

/**
 * Decrypts a backup and returns the parsed JSON, not validated: the caller runs validateData.
 * Throws Error('bad-format' | 'bad-passphrase').
 */
export async function importBackup(bytes, passphrase) {
  const plaintext = await open(KIND.BACKUP, bytes, passphrase);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
  } catch {
    // The parser's own message quotes the text it read: it must not get out.
    throw new Error('bad-format');
  }
}
