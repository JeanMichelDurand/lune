// Key derivation shared by the envelope and the vault (docs/contracts/CRYPTO.md, "Primitives").
// Internal to store/: other modules use envelope.js, vault.js and backup.js.

export const ITERATIONS = 600_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;

const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 2_000_000;

/** True when a decoder may accept this iteration count. */
export function iterationsAllowed(n) {
  return Number.isInteger(n) && n >= MIN_ITERATIONS && n <= MAX_ITERATIONS;
}

/** n fresh random bytes. */
export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** PBKDF2-HMAC-SHA-256 → non-extractable AES-256-GCM key limited to `usages`. */
export async function deriveKey(secret, salt, iterations, usages) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}
