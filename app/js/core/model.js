// Data validation and mutations (docs/contracts/DATA.md; the import merge: IMPORT.md).
// Pure: every function returns a new object, never mutates an argument, never reads the clock.
import { isDate, addDays, diffDays, compare } from './dates.js';

/** A period lasts at most 14 days: end − start <= 13. Also the limit of "in progress". */
const MAX_SPAN = 13;

const fail = (code) => { throw new Error(code); };
const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
const byStart = (a, b) => compare(a.start, b.start);

function requireDate(s) {
  if (!isDate(s)) fail('invalid-date');
}

function copy(data) {
  const { lastAction, ...rest } = data.meta;
  return {
    schema: 1,
    periods: data.periods.map(({ start, end }) => ({ start, end })),
    meta: { lastAction: lastAction && { ...lastAction }, ...rest },
  };
}

/** True when `next` may directly follow `previous` in the sorted list. */
function canFollow(previous, next) {
  return previous.end === null
    ? diffDays(previous.start, next.start) > 0
    : diffDays(previous.end, next.start) > 1;
}

const areSeparate = (periods) => periods.every((p, i) => i === 0 || canFollow(periods[i - 1], p));

/** Any edit of the period that the last one-tap action touched makes that action final. */
function forgetAction(data, start) {
  if (data.meta.lastAction?.periodStart === start) data.meta.lastAction = null;
}

/** To be called by every function that changes `periods`: the last backup no longer holds them. */
function changed(before, out) {
  if (JSON.stringify(before.periods) !== JSON.stringify(out.periods)) out.meta.changedSinceBackup = true;
  return out;
}

export function emptyData() {
  return {
    schema: 1,
    periods: [],
    meta: { lastAction: null, lastBackupOn: null, lastShareOn: null, changedSinceBackup: false, backupPromptDismissed: false },
  };
}

/** The action if it can still be undone safely: it must match the state of its period. */
function usableAction(action, periods, isStorable) {
  if (!isObject(action)) return null;
  const { kind, periodStart, on } = action;
  const period = periods.find((p) => p.start === periodStart);
  const matches = period && kind === (period.end === null ? 'start' : 'end');
  return matches && isStorable(on) ? { kind, periodStart, on } : null;
}

/** A normalised copy (sorted periods, known keys only), or throws 'invalid-data'. */
export function validateData(x, today) {
  requireDate(today);
  const bad = () => fail('invalid-data');
  // A stored date may be "tomorrow" after travelling west.
  const isStorable = (s) => isDate(s) && diffDays(today, s) <= 1;
  const stored = (s) => (isStorable(s) ? s : bad());

  if (!isObject(x) || x.schema !== 1 || !Array.isArray(x.periods)) bad();
  const periods = Array.from(x.periods, (p) => {
    if (!isObject(p)) bad();
    const start = stored(p.start);
    const end = p.end === null ? null : stored(p.end);
    if (end !== null && (diffDays(start, end) < 0 || diffDays(start, end) > MAX_SPAN)) bad();
    return { start, end };
  }).sort(byStart);
  if (!areSeparate(periods)) bad();

  // Meta is secondary: an unusable field becomes null and never blocks the history.
  const meta = isObject(x.meta) ? x.meta : {};
  const usable = (s) => (isStorable(s) ? s : null);
  return {
    schema: 1,
    periods,
    meta: {
      lastAction: usableAction(meta.lastAction, periods, isStorable),
      lastBackupOn: usable(meta.lastBackupOn),
      lastShareOn: usable(meta.lastShareOn),
      changedSinceBackup: typeof meta.changedSinceBackup === 'boolean' ? meta.changedSinceBackup : periods.length > 0,
      backupPromptDismissed: meta.backupPromptDismissed === true,
    },
  };
}

const isInProgress = (period, today) =>
  period !== undefined && period.end === null && diffDays(period.start, today) <= MAX_SPAN;

/** After a one-tap action: it can be undone, and the prompt to back up may show again. */
function declared(before, out, action) {
  out.meta.lastAction = action;
  out.meta.backupPromptDismissed = false;
  return changed(before, out);
}

/** One tap: a new period starts today. */
export function startPeriod(data, today) {
  requireDate(today);
  const out = copy(data);
  const last = out.periods.at(-1);
  if (isInProgress(last, today)) fail('already-open');
  const period = { start: today, end: null };
  if (last && !canFollow(last, period)) fail('overlap');
  out.periods.push(period);
  return declared(data, out, { kind: 'start', periodStart: today, on: today });
}

/** One tap: the period in progress ends today. */
export function endPeriod(data, today) {
  requireDate(today);
  const out = copy(data);
  const last = out.periods.at(-1);
  if (!isInProgress(last, today)) fail('no-open-period');
  if (compare(today, last.start) < 0) fail('end-before-start'); // started "tomorrow", after travelling west
  last.end = today;
  return declared(data, out, { kind: 'end', periodStart: last.start, on: today });
}

/**
 * Adds a period, or corrects the one that starts on `originalStart`. A correction must give
 * `end` explicitly (a date or null), so that a known end is never erased by accident.
 */
export function upsertPeriod(data, { start, end }, today, originalStart = null) {
  requireDate(today);
  if (end === undefined) {
    if (originalStart !== null) fail('invalid-date');
    end = null;
  }
  const out = copy(data);
  let original = null;
  if (originalStart !== null) {
    original = out.periods.find((p) => p.start === originalStart) ?? fail('not-found');
    out.periods.splice(out.periods.indexOf(original), 1);
  }
  requireDate(start);
  if (end !== null) requireDate(end);
  // A date the user leaves as it was is a stored date, not one entered now.
  const isFuture = (s, before) => s !== null && s !== before && compare(s, today) > 0;
  if (isFuture(start, original?.start) || isFuture(end, original?.end)) fail('future-date');
  if (end !== null && diffDays(start, end) < 0) fail('end-before-start');
  if (end !== null && diffDays(start, end) > MAX_SPAN) fail('period-too-long');
  out.periods.push({ start, end });
  out.periods.sort(byStart);
  if (!areSeparate(out.periods)) fail('overlap');
  if (original) forgetAction(out, originalStart);
  return changed(data, out);
}

export function removePeriod(data, start) {
  const out = copy(data);
  const i = out.periods.findIndex((p) => p.start === start);
  if (i < 0) fail('not-found');
  out.periods.splice(i, 1);
  forgetAction(out, start);
  return changed(data, out);
}

/** Undoes the last one-tap action. There is a single level: a second call throws. */
export function undoLastAction(data) {
  const out = copy(data);
  const action = out.meta.lastAction;
  const i = action ? out.periods.findIndex((p) => p.start === action.periodStart) : -1;
  if (i < 0) fail('nothing-to-undo');
  if (action.kind === 'start') out.periods.splice(i, 1);
  else out.periods[i].end = null;
  out.meta.lastAction = null;
  return changed(data, out);
}

/** An imported period that could be stored as it is. The import module only produces such periods. */
function isImportable({ start, end, lastDay }, today) {
  const past = (s) => isDate(s) && compare(s, today) <= 0;
  return past(start) && past(lastDay) && diffDays(start, lastDay) >= 0 &&
    (end === null || (past(end) && diffDays(start, end) >= 0 && diffDays(start, end) <= MAX_SPAN));
}

/** Days from the end of the earlier span to the start of the later one; <= 0 when they overlap. */
const distance = (a, b) => Math.max(diffDays(a.to, b.from), diffDays(b.to, a.from));

/**
 * Merges imported periods ({ start, end, lastDay }, distinct and more than 3 days apart) into
 * the existing ones. Existing entries win; only an unknown end can be filled in.
 */
export function mergePeriods(data, imported, today) {
  requireDate(today);
  const out = copy(data);
  let completed = 0;
  let skipped = 0;

  // Pass 1: fill in unknown ends.
  const remaining = [];
  for (const item of imported) {
    if (!isImportable(item, today)) { skipped += 1; continue; }
    const i = out.periods.findIndex((p) => p.start === item.start && p.end === null);
    const filled = { start: item.start, end: item.end };
    const next = out.periods[i + 1];
    if (i >= 0 && item.end !== null && (!next || canFollow(filled, next))) {
      out.periods[i] = filled;
      forgetAction(out, item.start);
      completed += 1;
    } else {
      remaining.push(item);
    }
  }

  // Pass 2: the days that each existing period may cover.
  const spans = out.periods.map(({ start, end }, i) => {
    if (end !== null) return { from: start, to: end };
    const next = out.periods[i + 1];
    const length = next ? Math.min(MAX_SPAN, diffDays(start, next.start) - 1) : MAX_SPAN;
    return { from: start, to: addDays(start, length) };
  });

  // Pass 3: add what is clearly another period.
  let added = 0;
  for (const { start, end, lastDay } of remaining) {
    const span = { from: start, to: lastDay };
    if (spans.some((s) => distance(s, span) <= 3)) { skipped += 1; continue; }
    out.periods.push({ start, end });
    spans.push(span); // keeps the result valid even if the imported list overlaps itself
    added += 1;
  }
  out.periods.sort(byStart);
  return { data: changed(data, out), added, completed, skipped };
}

function mark(data, key, today) {
  requireDate(today);
  const out = copy(data);
  out.meta[key] = today;
  return out;
}

/** To be called once the file has left the app (shared or downloaded). */
export function markBackup(data, today) {
  const out = mark(data, 'lastBackupOn', today);
  out.meta.changedSinceBackup = false;
  out.meta.backupPromptDismissed = false;
  return out;
}
export const markShare = (data, today) => mark(data, 'lastShareOn', today);

/** Hides the prompt "Sauvegarder maintenant" until the next start or end. */
export function dismissBackupPrompt(data) {
  const out = copy(data);
  out.meta.backupPromptDismissed = true;
  return out;
}
