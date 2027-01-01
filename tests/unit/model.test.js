// Rules: docs/contracts/DATA.md and the merge section of IMPORT.md. Histories are invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyData, validateData, startPeriod, endPeriod, upsertPeriod, removePeriod,
  undoLastAction, mergePeriods, markBackup, markShare, dismissBackupPrompt,
} from '../../app/js/core/model.js';
import { addDays, diffDays } from '../../app/js/core/dates.js';
import { computeCycle } from '../../app/js/core/predict.js';

const META = Object.freeze({
  lastAction: null, lastBackupOn: null, lastShareOn: null, changedSinceBackup: false, backupPromptDismissed: false,
});
function freeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v);
  return Object.freeze(o);
}
const p = (start, end = null) => ({ start, end });
/** Frozen, so that any mutation throws. */
const make = (periods, meta = {}) =>
  freeze({ schema: 1, periods, meta: { ...META, changedSinceBackup: periods.length > 0, ...meta } });
const code = (fn, expected) => assert.throws(fn, (e) => e instanceof Error && e.message === expected, expected);

const TODAY = '2026-03-10';
const BASE = make([p('2026-01-05', '2026-01-09'), p('2026-02-02', '2026-02-06')]);

// ---------- validateData ----------

test('emptyData is valid and fresh each time', () => {
  assert.deepEqual(emptyData(), { schema: 1, periods: [], meta: META });
  assert.notEqual(emptyData().periods, emptyData().periods);
  assert.deepEqual(validateData(emptyData(), TODAY), emptyData());
});

test('validateData returns a normalised copy', () => {
  const x = freeze({
    schema: 1, extra: true,
    periods: [{ ...p('2026-02-02'), note: 'x' }, p('2026-01-05', '2026-01-09')],
    meta: { lastAction: { kind: 'start', periodStart: '2026-02-02', on: '2026-02-02', z: 1 }, lastBackupOn: '2026-02-03', other: 1 },
  });
  assert.deepEqual(validateData(x, TODAY), {
    schema: 1,
    periods: [p('2026-01-05', '2026-01-09'), p('2026-02-02')],
    meta: { lastAction: { kind: 'start', periodStart: '2026-02-02', on: '2026-02-02' }, lastBackupOn: '2026-02-03', lastShareOn: null, changedSinceBackup: true, backupPromptDismissed: false },
  });
  const copy = validateData(BASE, TODAY);
  assert.notEqual(copy.periods[0], BASE.periods[0]);
});

test('validateData accepts the limits', () => {
  for (const periods of [
    [p('2026-01-05', '2026-01-18')], // 14 days
    [p('2026-01-05', '2026-01-05')],
    [p('2026-01-05', '2026-01-09'), p('2026-01-11')], // one day without bleeding
    [p('2026-01-05'), p('2026-01-06')], // unknown end
    [p('2026-03-11')], // tomorrow, after travelling west
    [p('2026-03-08', '2026-03-11')],
  ]) assert.deepEqual(validateData(make(periods), TODAY).periods, periods);
});

test('validateData rejects everything else', () => {
  const meta = emptyData().meta;
  for (const x of [
    null, undefined, 'x', 3, [], {},
    { schema: 2, periods: [], meta }, { schema: '1', periods: [], meta }, { periods: [], meta },
    { schema: 1, periods: {}, meta }, { schema: 1, meta },
    make([null]), make(['2026-01-05']), make([{ end: null }]), make([{ start: '2026-01-05' }]),
    make([p('2026-02-30')]), make([p('2026-01-05', '')]), make([p(20260105)]),
    make([p('2026-01-05', '2026-01-04')]),
    make([p('2026-01-05', '2026-01-19')]), // 15 days
    make([p('2026-01-05', '2026-01-09'), p('2026-01-10')]), // no day between
    make([p('2026-01-05', '2026-01-09'), p('2026-01-07', '2026-01-12')]),
    make([p('2026-01-05'), p('2026-01-05')]),
    make([p('2026-03-12')]), make([p('2026-03-09', '2026-03-12')]),
  ]) code(() => validateData(x, TODAY), 'invalid-data');
  code(() => validateData(emptyData(), 'today'), 'invalid-date');
});

test('validateData: an unusable meta field becomes null, the rest is kept', () => {
  const periods = [p('2026-01-05')];
  const good = { lastAction: { kind: 'start', periodStart: '2026-01-05', on: '2026-01-05' }, lastBackupOn: '2026-02-10', lastShareOn: '2026-03-11', changedSinceBackup: false, backupPromptDismissed: true };
  const metaOf = (meta) => {
    const d = validateData(freeze({ schema: 1, periods, meta }), TODAY);
    assert.deepEqual(d.periods, periods);
    return d.meta;
  };
  assert.deepEqual(metaOf({ ...good }), good);
  for (const bad of ['x', 3, {}, '2026-02-30', '2026-03-12', undefined]) {
    for (const key of ['lastAction', 'lastBackupOn', 'lastShareOn']) assert.deepEqual(metaOf({ ...good, [key]: bad }), { ...good, [key]: null });
  }
  for (const change of [{ kind: 'other' }, { kind: undefined }, { periodStart: '2026-01-06' }, { periodStart: null }, { on: undefined }, { on: '2026-03-12' }]) {
    assert.deepEqual(metaOf({ ...good, lastAction: { ...good.lastAction, ...change } }), { ...good, lastAction: null });
  }
  for (const meta of [undefined, null, 'x', []]) {
    assert.deepEqual(validateData({ schema: 1, periods, meta }, TODAY).meta, { ...META, changedSinceBackup: true });
  }
});

test('validateData drops an action that does not match its period', () => {
  const action = (kind, periodStart) => ({ lastAction: { kind, periodStart, on: '2026-02-06' } });
  const after = (meta) => validateData(make(BASE.periods, meta), TODAY).meta.lastAction;
  assert.equal(after(action('end', '2026-02-03')), null);
  assert.equal(after(action('start', '2026-02-02')), null); // would delete a finished period
  assert.deepEqual(after(action('end', '2026-02-02')), action('end', '2026-02-02').lastAction);
});

// ---------- one tap ----------

test('startPeriod', () => {
  const d = startPeriod(BASE, TODAY);
  assert.deepEqual(d.periods, [...BASE.periods, p(TODAY)]);
  assert.deepEqual(d.meta.lastAction, { kind: 'start', periodStart: TODAY, on: TODAY });
  code(() => startPeriod(BASE, '2026-3-10'), 'invalid-date');
  code(() => startPeriod(d, TODAY), 'already-open');
  code(() => startPeriod(d, '2026-03-23'), 'already-open'); // day 14
  assert.deepEqual(startPeriod(d, '2026-03-24').periods.slice(-2), [p(TODAY), p('2026-03-24')]);
  code(() => startPeriod(BASE, '2026-02-06'), 'overlap');
  code(() => startPeriod(BASE, '2026-02-07'), 'overlap');
  assert.equal(startPeriod(BASE, '2026-02-08').periods.length, 3);
  code(() => startPeriod(BASE, '2026-02-01'), 'overlap');
});

test('endPeriod', () => {
  const open = make([...BASE.periods, p('2026-03-06')]);
  const d = endPeriod(open, TODAY);
  assert.deepEqual(d.periods.at(-1), p('2026-03-06', TODAY));
  assert.deepEqual(d.meta.lastAction, { kind: 'end', periodStart: '2026-03-06', on: TODAY });
  assert.equal(endPeriod(open, '2026-03-06').periods.at(-1).end, '2026-03-06');
  assert.equal(endPeriod(open, '2026-03-19').periods.at(-1).end, '2026-03-19'); // day 14
  code(() => endPeriod(open, '2026-03-20'), 'no-open-period');
  code(() => endPeriod(BASE, TODAY), 'no-open-period');
  code(() => endPeriod(emptyData(), TODAY), 'no-open-period');
  code(() => endPeriod(make([p('2026-01-05'), p('2026-02-02', '2026-02-06')]), '2026-02-08'), 'no-open-period');
  code(() => endPeriod(open, '2026-03-05'), 'end-before-start');
  code(() => endPeriod(open, null), 'invalid-date');
});

test('undo: start, end, then nothing left', () => {
  const started = freeze(startPeriod(BASE, TODAY));
  assert.deepEqual(undoLastAction(started), BASE);
  code(() => undoLastAction(freeze(undoLastAction(started))), 'nothing-to-undo');

  const ended = freeze(endPeriod(started, '2026-03-14'));
  const reopened = freeze(undoLastAction(ended));
  assert.deepEqual(reopened.periods, started.periods); // the period stays, open again
  assert.equal(reopened.meta.lastAction, null);
  code(() => undoLastAction(reopened), 'nothing-to-undo'); // the start is not undone in turn
  assert.deepEqual(undoLastAction(freeze(endPeriod(reopened, '2026-03-15'))), reopened);

  code(() => undoLastAction(emptyData()), 'nothing-to-undo');
  assert.deepEqual(undoLastAction(freeze(startPeriod(emptyData(), TODAY))), make([], { changedSinceBackup: true }));
});

test('undo is lost when that period is edited, kept when another one is', () => {
  const d = freeze(endPeriod(startPeriod(BASE, '2026-03-06'), TODAY));
  assert.equal(upsertPeriod(d, p('2026-03-06', '2026-03-09'), TODAY, '2026-03-06').meta.lastAction, null);
  assert.equal(upsertPeriod(d, p('2026-03-05', TODAY), TODAY, '2026-03-06').meta.lastAction, null);
  assert.equal(removePeriod(d, '2026-03-06').meta.lastAction, null);

  const other = upsertPeriod(d, p('2026-01-04', '2026-01-09'), TODAY, '2026-01-05');
  assert.deepEqual(other.meta.lastAction, d.meta.lastAction);
  assert.deepEqual(undoLastAction(other).periods, [p('2026-01-04', '2026-01-09'), BASE.periods[1], p('2026-03-06')]);
  assert.deepEqual(removePeriod(d, '2026-01-05').meta.lastAction, d.meta.lastAction);
  assert.deepEqual(upsertPeriod(d, p('2025-12-08'), TODAY).meta.lastAction, d.meta.lastAction);
});

// ---------- editing ----------

test('upsertPeriod adds and corrects', () => {
  assert.deepEqual(upsertPeriod(BASE, p('2026-01-20', '2026-01-22'), TODAY).periods,
    [BASE.periods[0], p('2026-01-20', '2026-01-22'), BASE.periods[1]]);
  assert.deepEqual(upsertPeriod(BASE, { start: '2025-12-08' }, TODAY).periods[0], p('2025-12-08'));
  assert.deepEqual(upsertPeriod(BASE, p('2026-02-04', '2026-02-08'), TODAY, '2026-02-02').periods,
    [BASE.periods[0], p('2026-02-04', '2026-02-08')]);
  assert.deepEqual(upsertPeriod(BASE, p('2025-12-01', '2025-12-04'), TODAY, '2026-02-02').periods,
    [p('2025-12-01', '2025-12-04'), BASE.periods[0]]);
  assert.equal(upsertPeriod(BASE, p('2026-02-24', '2026-03-09'), TODAY).periods.length, 3); // 14 days
  assert.equal(upsertPeriod(BASE, p(TODAY, TODAY), TODAY).periods.length, 3);
});

test('upsertPeriod errors', () => {
  const add = (start, end, original) => () => upsertPeriod(BASE, { start, end }, TODAY, original);
  code(add('2026-02-30', null), 'invalid-date');
  code(add(undefined, null), 'invalid-date');
  code(add('2026-02-20', ''), 'invalid-date');
  code(() => upsertPeriod(BASE, p('2026-02-20'), ''), 'invalid-date');
  code(add('2026-03-11', null), 'future-date');
  code(add('2026-03-08', '2026-03-11'), 'future-date');
  code(add('2026-02-20', '2026-02-19'), 'end-before-start');
  code(add('2026-02-20', '2026-03-06'), 'period-too-long');
  code(add('2026-01-07', '2026-01-12'), 'overlap');
  code(add('2026-01-10', '2026-01-12'), 'overlap'); // no day without bleeding
  code(add('2026-01-30', '2026-02-01'), 'overlap');
  code(add('2026-01-05', '2026-01-09'), 'overlap'); // same start without originalStart
  code(add('2026-01-08', '2026-01-12', '2026-02-02'), 'overlap');
  code(add('2026-02-02', '2026-02-05', '2026-02-03'), 'not-found');
});

test('a correction must give the end explicitly', () => {
  code(() => upsertPeriod(BASE, { start: '2026-02-02' }, TODAY, '2026-02-02'), 'invalid-date');
  code(() => upsertPeriod(BASE, { start: '2026-02-02', end: undefined }, TODAY, '2026-02-02'), 'invalid-date');
  assert.deepEqual(upsertPeriod(BASE, p('2026-02-02', null), TODAY, '2026-02-02').periods, [BASE.periods[0], p('2026-02-02')]);
});

test('a stored date of tomorrow does not block a correction', () => {
  const d = make([p('2026-03-08', '2026-03-11')]);
  assert.deepEqual(upsertPeriod(d, p('2026-03-07', '2026-03-11'), TODAY, '2026-03-08').periods, [p('2026-03-07', '2026-03-11')]);
  code(() => upsertPeriod(d, p('2026-03-11', '2026-03-11'), TODAY, '2026-03-08'), 'future-date');
});

test('removePeriod', () => {
  assert.deepEqual(removePeriod(BASE, '2026-01-05').periods, [BASE.periods[1]]);
  code(() => removePeriod(BASE, '2026-01-06'), 'not-found');
});

test('markBackup and markShare', () => {
  assert.deepEqual(markBackup(BASE, TODAY), { ...BASE, meta: { ...BASE.meta, lastBackupOn: TODAY, changedSinceBackup: false } });
  assert.deepEqual(markShare(BASE, TODAY), { ...BASE, meta: { ...BASE.meta, lastShareOn: TODAY } });
  code(() => markBackup(BASE, 'x'), 'invalid-date');
  code(() => markShare(BASE, null), 'invalid-date');
});

// ---------- merge ----------

const imp = (start, lastDay, end = lastDay) => ({ start, end, lastDay });
const merge = (data, list) => {
  const { data: merged, ...counts } = mergePeriods(data, freeze(list), TODAY);
  return [merged.periods, counts.added, counts.completed, counts.skipped];
};

test('merge into an empty history; lastDay is not stored', () => {
  assert.deepEqual(merge(emptyData(), [imp('2026-02-02', '2026-02-06'), imp('2026-01-05', '2026-01-08'), imp('2026-03-07', '2026-03-09', null)]),
    [[p('2026-01-05', '2026-01-08'), p('2026-02-02', '2026-02-06'), p('2026-03-07')], 3, 0, 0]);
  assert.deepEqual(merge(BASE, []), [BASE.periods, 0, 0, 0]);
});

test('merge: an overlapping or too close period is skipped, the existing one is unchanged', () => {
  const skip = (...span) => assert.deepEqual(merge(BASE, [imp(...span)]), [BASE.periods, 0, 0, 1], span.join());
  skip('2026-01-05', '2026-01-08'); // same start, known end: not corrected
  skip('2026-01-07', '2026-01-11');
  skip('2026-01-03', '2026-01-12');
  skip('2026-01-12', '2026-01-15'); // 10th and 11th without bleeding
  skip('2026-01-01', '2026-01-02'); // 3rd and 4th without bleeding
  assert.equal(merge(BASE, [imp('2026-01-13', '2026-01-15')])[1], 1); // three days
  assert.equal(merge(BASE, [imp('2025-12-30', '2026-01-01')])[1], 1);
});

test('merge completes an unknown end', () => {
  const d = make([p('2026-01-05'), p('2026-02-02', '2026-02-06')]);
  assert.deepEqual(merge(d, [imp('2026-01-05', '2026-01-08')]), [[p('2026-01-05', '2026-01-08'), p('2026-02-02', '2026-02-06')], 0, 1, 0]);
  assert.deepEqual(merge(d, [imp('2026-01-05', '2026-01-25', null)]), [d.periods, 0, 0, 1]); // no known end
  assert.deepEqual(merge(d, [imp('2026-01-06', '2026-01-08')]), [d.periods, 0, 0, 1]); // another start
});

test('merge does not complete when the result would be invalid', () => {
  const d = make([p('2026-01-05'), p('2026-01-10', '2026-01-12')]);
  assert.deepEqual(merge(d, [imp('2026-01-05', '2026-01-09')]), [d.periods, 0, 0, 1]);
  assert.deepEqual(merge(d, [imp('2026-01-05', '2026-01-08')])[2], 1);
});

test('merge: an unknown end covers 14 days, or up to the next start', () => {
  const d = make([p('2026-01-05'), p('2026-02-02', '2026-02-06')]); // span 5 to 18 January
  assert.deepEqual(merge(d, [imp('2026-01-21', '2026-01-23')]), [d.periods, 0, 0, 1]);
  assert.equal(merge(d, [imp('2026-01-22', '2026-01-24')])[1], 1);
  const close = make([p('2026-01-05'), p('2026-01-10', '2026-01-12')]); // span 5 to 9 January
  assert.equal(merge(close, [imp('2026-01-16', '2026-01-18')])[1], 1);
});

test('merge: completing first frees the days after the end, whatever the order of the list', () => {
  const d = make([p('2026-01-05')]);
  const list = [imp('2026-01-14', '2026-01-16'), imp('2026-01-05', '2026-01-08')];
  const expected = [[p('2026-01-05', '2026-01-08'), p('2026-01-14', '2026-01-16')], 1, 1, 0];
  assert.deepEqual(merge(d, list), expected);
  assert.deepEqual(merge(d, [...list].reverse()), expected);
});

test('merge uses lastDay, not end, for the span of an imported period', () => {
  const list = [imp('2026-01-12', '2026-01-30', null)]; // 19 days: end not credible
  assert.deepEqual(merge(make([p('2026-02-02', '2026-02-06')]), list)[3], 1);
  assert.deepEqual(merge(emptyData(), list), [[p('2026-01-12')], 1, 0, 0]);
});

test('merge keeps meta, except the action on a completed period', () => {
  const meta = { lastAction: { kind: 'start', periodStart: '2026-03-02', on: '2026-03-02' }, lastBackupOn: '2026-02-10', lastShareOn: '2026-02-11', changedSinceBackup: true, backupPromptDismissed: false };
  const d = make([...BASE.periods, p('2026-03-02')], meta);
  assert.deepEqual(mergePeriods(d, [imp('2025-12-08', '2025-12-11')], TODAY).data.meta, meta);
  assert.deepEqual(mergePeriods(d, [imp('2026-03-02', '2026-03-05')], TODAY).data.meta, { ...meta, lastAction: null });
});

test('merge never stores an unusable entry', () => {
  const list = [
    imp('2026-02-30', '2026-03-01'), imp('2026-03-09', '2026-03-11'), imp('2026-03-11', '2026-03-11', null),
    imp('2025-12-10', '2025-12-08'), imp('2025-11-01', '2025-11-15'),
  ];
  assert.deepEqual(merge(BASE, list), [BASE.periods, 0, 0, 5]);
  code(() => mergePeriods(BASE, [], 'x'), 'invalid-date');
});

// ---------- random sequences ----------

/** mulberry32: small seeded generator, so that a failure can be replayed. */
function random(seed) {
  let a = seed;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

/** A list as the import module produces it: groups of days more than 3 days apart, up to today. */
function randomImport(rnd, today, from) {
  const list = [];
  let start = from;
  while (diffDays(start, today) >= 0) {
    let lastDay = addDays(start, rnd(12) === 0 ? 14 + rnd(8) : rnd(14));
    if (diffDays(lastDay, today) < 0) lastDay = today;
    const end = diffDays(lastDay, today) <= 1 || diffDays(start, lastDay) > 13 ? null : lastDay;
    list.push({ start, end, lastDay });
    start = addDays(lastDay, 4 + rnd(35));
  }
  return list;
}

test('random sequences keep every invariant', () => {
  const CODES = new Set(['future-date', 'overlap', 'end-before-start', 'period-too-long', 'no-open-period', 'already-open', 'not-found', 'nothing-to-undo']);
  const seen = { added: 0, completed: 0, skipped: 0, errors: new Set() };
  for (let seed = 1; seed <= 300; seed += 1) {
    const rnd = random(seed);
    let today = '2027-06-01';
    let data = freeze(emptyData());
    for (let step = 0; step < 40; step += 1) {
      const where = `seed ${seed}, step ${step}`;
      today = addDays(today, rnd(3) === 0 ? rnd(30) : rnd(4));
      const some = data.periods.length ? data.periods[rnd(data.periods.length)].start : '2027-01-01';
      const start = addDays(today, 2 - rnd(200));
      const end = rnd(3) === 0 ? null : addDays(start, rnd(17) - 1);
      const op = rnd(9);
      let result = data;
      try {
        if (op === 0 || op === 1) result = startPeriod(data, today);
        else if (op === 2) result = endPeriod(data, today);
        else if (op === 3) result = undoLastAction(data);
        else if (op === 4) result = removePeriod(data, rnd(4) ? some : start);
        else if (op === 5) result = upsertPeriod(data, { start, end }, today);
        else if (op === 6) result = upsertPeriod(data, { start: addDays(some, rnd(5) - 2), end: rnd(2) ? null : addDays(some, rnd(8)) }, today, some);
        else if (op === 7) result = rnd(2) ? markBackup(data, today) : markShare(data, today);
        else {
          const list = freeze(randomImport(rnd, today, rnd(2) ? some : addDays(today, -rnd(200))));
          const first = mergePeriods(data, list, today);
          result = first.data;
          assert.equal(first.added + first.completed + first.skipped, list.length, where);
          assert.equal(result.periods.length, data.periods.length + first.added, where);
          for (const old of data.periods) {
            const now = result.periods.find((q) => q.start === old.start);
            assert.ok(now && (old.end === null || now.end === old.end), where);
          }
          const second = mergePeriods(freeze(first.data), list, today);
          assert.deepEqual(second, { data: first.data, added: 0, completed: 0, skipped: list.length }, where);
          for (const k of ['added', 'completed', 'skipped']) seen[k] += first[k];
        }
      } catch (e) {
        if (!CODES.has(e.message)) throw e;
        seen.errors.add(e.message);
      }
      assert.deepEqual(validateData(result, today), result, where);
      const c = computeCycle(result.periods, today);
      assert.equal(c.hasData, result.periods.length > 0, where);
      assert.ok(c.cycleLength >= 15 && c.cycleLength <= 90 && c.margin >= 1 && c.margin <= 10, where);
      data = freeze(result);
    }
  }
  // The sequences really reach every case.
  assert.deepEqual([...seen.errors].sort(), [...CODES].sort());
  for (const k of ['added', 'completed', 'skipped']) assert.ok(seen[k] > 50, `${k}: ${seen[k]}`);
});

test('changedSinceBackup follows every change of the periods, and nothing else', () => {
  const saved = markBackup(make([p('2026-01-05', '2026-01-09'), p('2026-02-02')]), '2026-02-03');
  const flag = (data) => data.meta.changedSinceBackup;
  assert.equal(flag(saved), false);
  const started = startPeriod(saved, '2026-03-02');
  const ended = endPeriod(saved, '2026-02-06');
  for (const data of [
    started, ended, undoLastAction(markBackup(started, '2026-03-02')), undoLastAction(markBackup(ended, '2026-02-06')),
    upsertPeriod(saved, { start: '2025-12-08', end: null }, '2026-02-03'),
    upsertPeriod(saved, { start: '2026-01-05', end: '2026-01-08' }, '2026-02-03', '2026-01-05'),
    removePeriod(saved, '2026-01-05'),
    mergePeriods(saved, [{ start: '2025-12-08', end: '2025-12-12', lastDay: '2025-12-12' }], '2026-02-03').data,
  ]) assert.equal(flag(data), true);
  for (const data of [
    markShare(saved, '2026-02-03'), dismissBackupPrompt(saved),
    upsertPeriod(saved, { start: '2026-01-05', end: '2026-01-09' }, '2026-02-03', '2026-01-05'),
    mergePeriods(saved, [{ start: '2026-01-05', end: '2026-01-09', lastDay: '2026-01-09' }], '2026-02-03').data,
  ]) assert.equal(flag(data), false);
  assert.equal(flag(markShare(started, '2026-03-02')), true);
});

test('changedSinceBackup missing or unusable: true when there are periods', () => {
  const periods = [{ start: '2026-01-05', end: null }];
  for (const meta of [undefined, {}, { changedSinceBackup: 'no' }, { changedSinceBackup: null }]) {
    assert.equal(validateData({ schema: 1, periods, meta }, '2026-02-03').meta.changedSinceBackup, true);
    assert.equal(validateData({ schema: 1, periods: [], meta }, '2026-02-03').meta.changedSinceBackup, false);
  }
  assert.equal(validateData({ schema: 1, periods, meta: { changedSinceBackup: false } }, '2026-02-03').meta.changedSinceBackup, false);
});

test('the prompt to back up stays dismissed until the next start, end or backup', () => {
  const started = startPeriod(emptyData(), '2026-02-02');
  const dismissed = dismissBackupPrompt(started);
  assert.equal(started.meta.backupPromptDismissed, false);
  assert.equal(dismissed.meta.backupPromptDismissed, true);
  assert.equal(validateData(dismissed, '2026-02-02').meta.backupPromptDismissed, true);
  assert.equal(validateData({ ...dismissed, meta: { ...dismissed.meta, backupPromptDismissed: 1 } }, '2026-02-02').meta.backupPromptDismissed, false);
  assert.equal(endPeriod(dismissed, '2026-02-05').meta.backupPromptDismissed, false);
  assert.equal(markBackup(dismissed, '2026-02-02').meta.backupPromptDismissed, false);
});
