// Adapter for the exports of Clue (docs/contracts/IMPORT.md). The format comes from public
// descriptions, not from a specification. Only the days of bleeding are read.
import { isDate, compare } from '../core/dates.js';

const BLEEDING = new Set(['light', 'medium', 'heavy', 'very_heavy', 'super_heavy']);
const NOT_BLEEDING = new Set(['spotting', 'none']);

const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
/** An empty list is a valid export without any entry. */
const looksLike = (list, test) => Array.isArray(list) && (list.length === 0 || list.some(test));

/** `measurements.json`: [{ date, type, value: { option } or [{ option }] }] */
const isMeasurements = (json) =>
  looksLike(json, (x) => isObject(x) && typeof x.date === 'string' && typeof x.type === 'string');

/** Older `.cluedata`: { data: [{ day, period }] } */
const isBackup = (json) =>
  isObject(json) && looksLike(json.data, (x) => isObject(x) && typeof x.day === 'string');

export const detect = (json) => isMeasurements(json) || isBackup(json);

/** Every period value of the file, as { date, option }. */
function* periodValues(json) {
  if (Array.isArray(json)) {
    for (const entry of json) {
      if (!isObject(entry) || entry.type !== 'period') continue;
      const values = Array.isArray(entry.value) ? entry.value : [entry.value];
      for (const value of values) yield { date: entry.date, option: value?.option };
    }
  } else {
    for (const entry of json.data) {
      // Most days of a backup say nothing about periods.
      if (isObject(entry) && entry.period != null) yield { date: entry.day, option: entry.period };
    }
  }
}

/** The days of bleeding up to today (sorted, distinct) and the number of entries not recognised. */
export function parse(json, today) {
  const days = new Set();
  let unknownCount = 0;
  for (const { date, option } of periodValues(json)) {
    if (BLEEDING.has(option)) {
      const day = typeof date === 'string' ? date.slice(0, 10) : null;
      if (!isDate(day)) unknownCount += 1;
      else if (compare(day, today) <= 0) days.add(day);
    } else if (!NOT_BLEEDING.has(option)) {
      unknownCount += 1;
    }
  }
  return { days: [...days].sort(), unknownCount };
}
