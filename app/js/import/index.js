// Import of a history from another app (docs/contracts/IMPORT.md): file bytes → periods.
// Nothing is stored, displayed or logged here, and no error carries content of the file.
import { diffDays } from '../core/dates.js';
import { MAX_INPUT, readEntry } from './zip.js';
import * as clue from './clue.js';

const ENTRY = 'measurements.json';
/** Another app is one more line here, with its `detect` and `parse`. */
const ADAPTERS = [{ source: 'clue', ...clue }];

/** Far more than a lifetime: a longer list is not a history, and would freeze the merge. */
const MAX_PERIODS = 1000;
/** Days of bleeding at most this far apart belong to the same period. */
const MAX_STEP = 3;
/** A period lasts at most 14 days (DATA.md): end − start <= 13. */
const MAX_SPAN = 13;

const isZip = (bytes) => bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"

function parseJson(bytes) {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('unknown-format'); // the original message quotes the file
  }
}

/** Groups sorted, distinct days into periods. `end` is null when it is not known. */
function toPeriods(days, today) {
  const groups = [];
  for (const day of days) {
    const group = groups.at(-1);
    if (group && diffDays(group.lastDay, day) <= MAX_STEP) group.lastDay = day;
    else groups.push({ start: day, lastDay: day });
  }
  return groups.map(({ start, lastDay }) => {
    const mayContinue = diffDays(lastDay, today) <= 1;
    const tooLong = diffDays(start, lastDay) > MAX_SPAN;
    return { start, end: mayContinue || tooLong ? null : lastDay, lastDay };
  });
}

/** Reads an export file: a ZIP (with or without password) or the JSON itself. */
export async function readImportFile(bytes, { password, today }) {
  if (bytes.length > MAX_INPUT) throw new Error('too-large');
  const json = parseJson(isZip(bytes) ? await readEntry(bytes, ENTRY, password) : bytes);
  const adapter = ADAPTERS.find((a) => a.detect(json));
  if (!adapter) throw new Error('unknown-format');
  const { days, unknownCount } = adapter.parse(json, today);
  // Period values that are all unknown mean that the format changed, not that there are none.
  if (days.length === 0) throw new Error(unknownCount > 0 ? 'unknown-format' : 'no-periods');
  const periods = toPeriods(days, today);
  if (periods.length > MAX_PERIODS) throw new Error('too-large');
  return { source: adapter.source, periods, unknownCount };
}
