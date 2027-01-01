// The share link: docs/contracts/CRYPTO.md, section 2. No DOM, no storage.
// Errors carry a code only, never a part of the link, the passphrase or the snapshot.
import { isDate, diffDays } from '../core/dates.js';
import { KIND, seal, open, toBase64Url, fromBase64Url } from '../store/envelope.js';

const PREFIX = '#s=';

// Every snapshot is padded with spaces to one size. Otherwise the length of the link would
// tell, without the passphrase, whether the period was in progress (`lastEnd` is null).
const PLAINTEXT_BYTES = 256;
const ENVELOPE_BYTES = 38 + PLAINTEXT_BYTES + 16; // header, snapshot, tag
const FRAGMENT_CHARS = Math.ceil((ENVELOPE_BYTES * 4) / 3);

const HEADER_START = [0x4c, 0x55, 0x4e, 0x45, 1, KIND.SHARE]; // "LUNE", version, kind

const FIELDS = ['v', 'sharedOn', 'lastStart', 'lastEnd', 'cycleLength', 'periodLength', 'margin'];
const MAX_SPAN = 13; // a period lasts at most 14 days (DATA.md)

const isWithin = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

/** A copy of `x` if it is exactly a snapshot, or throws Error('bad-format'). */
function checkSnapshot(x) {
  const bad = () => { throw new Error('bad-format'); };
  if (typeof x !== 'object' || x === null || Array.isArray(x)) bad();
  if (Object.keys(x).length !== FIELDS.length || !FIELDS.every((name) => Object.hasOwn(x, name))) bad();
  const { v, sharedOn, lastStart, lastEnd, cycleLength, periodLength, margin } = x;
  if (v !== 1 || !isDate(sharedOn) || !isDate(lastStart)) bad();
  // A recorded date may be "tomorrow" after travelling west (model.js).
  if (diffDays(sharedOn, lastStart) > 1) bad();
  if (lastEnd !== null) {
    if (!isDate(lastEnd) || diffDays(sharedOn, lastEnd) > 1) bad();
    if (!isWithin(diffDays(lastStart, lastEnd), 0, MAX_SPAN)) bad();
  }
  // The values that computeCycle can produce (PREDICTION.md, sections 1 to 3).
  if (!isWithin(cycleLength, 15, 90) || !isWithin(periodLength, 1, 14) || !isWithin(margin, 1, 10)) bad();
  return { v, sharedOn, lastStart, lastEnd, cycleLength, periodLength, margin };
}

/**
 * The link to send. `cycle` comes from computeCycle; only the seven fields of the snapshot
 * are taken from it. Throws Error('nothing-to-share' | 'weak-passphrase').
 */
export async function buildShareLink(cycle, today, passphrase, baseUrl) {
  if (!cycle.last) throw new Error('nothing-to-share');
  const snapshot = checkSnapshot({
    v: 1,
    sharedOn: today,
    lastStart: cycle.last.start,
    lastEnd: cycle.last.end,
    cycleLength: cycle.cycleLength,
    periodLength: cycle.periodLength,
    margin: cycle.margin,
  });
  const plaintext = new TextEncoder().encode(JSON.stringify(snapshot).padEnd(PLAINTEXT_BYTES));
  if (plaintext.length !== PLAINTEXT_BYTES) throw new Error('bad-format');
  const { origin, pathname } = new URL(baseUrl); // never a query or an older fragment
  return origin + pathname + PREFIX + toBase64Url(await seal(KIND.SHARE, plaintext, passphrase));
}

/** True when the address holds a share link, even a damaged one. */
export const isShareFragment = (hash) => hash.startsWith(PREFIX);

/**
 * The part of the header that `open` checks as well (CRYPTO.md, section 1). Checked here too, so
 * that a damaged link is reported before the passphrase is typed.
 */
function hasShareHeader(bytes) {
  const iterations = new DataView(bytes.buffer, bytes.byteOffset).getUint32(HEADER_START.length, false);
  return HEADER_START.every((byte, i) => bytes[i] === byte) && isWithin(iterations, 100_000, 2_000_000);
}

/** The encrypted envelope, or null when there is no share link or when it is damaged. */
export function readShareFragment(hash) {
  // The size is checked first: a fragment of any other length is not even decoded.
  if (!isShareFragment(hash) || hash.length !== PREFIX.length + FRAGMENT_CHARS) return null;
  try {
    const bytes = fromBase64Url(hash.slice(PREFIX.length));
    return hasShareHeader(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

/** Decrypts and validates. Throws Error('bad-passphrase' | 'bad-format'). */
export async function openShare(bytes, passphrase) {
  if (bytes.length !== ENVELOPE_BYTES) throw new Error('bad-format');
  const plaintext = await open(KIND.SHARE, bytes, passphrase);
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
  } catch {
    throw new Error('bad-format'); // the original error would quote the decrypted text
  }
  return checkSnapshot(parsed);
}
