// What the vault and the backup encrypt: JSON padded with spaces, which JSON.parse ignores,
// so that the size does not tell how many periods are recorded (docs/contracts/CRYPTO.md).
// Internal to store/.

const BLOCK_BYTES = 4096;
const SPACE = 0x20;

/** UTF-8 JSON of a document, padded to a multiple of 4096 bytes. */
export function toPaddedJson(data) {
  if (data === null || typeof data !== 'object') throw new Error('invalid-data');
  const json = new TextEncoder().encode(JSON.stringify(data));
  const padded = new Uint8Array(Math.ceil(json.length / BLOCK_BYTES) * BLOCK_BYTES).fill(SPACE);
  padded.set(json);
  return padded;
}
