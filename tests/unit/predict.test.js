// Expected values are worked out by hand from docs/contracts/PREDICTION.md. Histories are invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeCycle, projectCycle } from '../../app/js/core/predict.js';
import { addDays } from '../../app/js/core/dates.js';

/** Periods separated by the given cycle lengths, each lasting `duration` days. */
function fromLengths(lengths, { first = '2026-01-05', duration = 5 } = {}) {
  const starts = [first];
  for (const l of lengths) starts.push(addDays(starts.at(-1), l));
  return starts.map((start) => ({ start, end: addDays(start, duration - 1) }));
}
/** Periods 28 days apart with the given durations (null = unknown end). */
function fromDurations(durations) {
  return durations.map((d, i) => {
    const start = addDays('2026-01-05', 28 * i);
    return { start, end: d === null ? null : addDays(start, d - 1) };
  });
}
const cycleOf = (lengths) => {
  const periods = fromLengths(lengths);
  return computeCycle(periods, periods.at(-1).end);
};
const pick = (o, ...keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

// The history behind mockups 1 to 3: lengths 28, 27, 29, 28.
const MOCKUP = [
  { start: '2026-08-25', end: '2026-08-29' },
  { start: '2026-09-22', end: '2026-09-26' },
  { start: '2026-10-19', end: '2026-10-23' },
  { start: '2026-11-17', end: '2026-11-21' },
  { start: '2026-12-15', end: '2026-12-19' },
];

test('no period at all: the complete default shape', () => {
  assert.deepEqual(computeCycle([], '2027-01-01'), {
    hasData: false,
    cycleLength: 28, cycleIsDefault: true, cycleMin: null, cycleMax: null, cyclesUsed: 0,
    periodLength: 5, periodIsDefault: true, periodMin: null, periodMax: null, periodsUsed: 0,
    margin: 5, last: null,
    inProgress: false, cycleDay: null, periodDay: null, expectedEnd: null,
    next: null, current: null, upcoming: [], nextFertile: null, history: [],
  });
});

test('one period, across the new year: the complete shape', () => {
  assert.deepEqual(computeCycle([{ start: '2026-12-20', end: '2026-12-24' }], '2026-12-30'), {
    hasData: true,
    cycleLength: 28, cycleIsDefault: true, cycleMin: null, cycleMax: null, cyclesUsed: 0,
    periodLength: 5, periodIsDefault: true, periodMin: null, periodMax: null, periodsUsed: 1,
    margin: 5, last: { start: '2026-12-20', end: '2026-12-24' },
    inProgress: false, cycleDay: 11, periodDay: null, expectedEnd: null,
    next: {
      start: '2027-01-17', earliest: '2027-01-12', latest: '2027-01-22', end: '2027-01-21',
      daysUntil: 18, status: 'before', lateDays: null,
    },
    current: { ovulation: '2027-01-03', fertileStart: '2026-12-29', fertileEnd: '2027-01-04' },
    upcoming: [
      { start: '2027-01-17', end: '2027-01-21', margin: 5, ovulation: '2027-01-31', fertileStart: '2027-01-26', fertileEnd: '2027-02-01' },
      { start: '2027-02-14', end: '2027-02-18', margin: 7, ovulation: '2027-02-28', fertileStart: '2027-02-23', fertileEnd: '2027-03-01' },
      { start: '2027-03-14', end: '2027-03-18', margin: 9, ovulation: '2027-03-28', fertileStart: '2027-03-23', fertileEnd: '2027-03-29' },
      { start: '2027-04-11', end: '2027-04-15', margin: 10, ovulation: '2027-04-25', fertileStart: '2027-04-20', fertileEnd: '2027-04-26' },
      { start: '2027-05-09', end: '2027-05-13', margin: 11, ovulation: '2027-05-23', fertileStart: '2027-05-18', fertileEnd: '2027-05-24' },
      { start: '2027-06-06', end: '2027-06-10', margin: 12, ovulation: '2027-06-20', fertileStart: '2027-06-15', fertileEnd: '2027-06-21' },
    ],
    nextFertile: { ovulation: '2027-01-03', fertileStart: '2026-12-29', fertileEnd: '2027-01-04' },
    history: [{ start: '2026-12-20', end: '2026-12-24', cycleLength: null, periodLength: 5, cycleOutlier: false, current: true }],
  });
});

test('two periods: one length is not enough to leave the default', () => {
  const c = computeCycle([{ start: '2026-11-10', end: '2026-11-13' }, { start: '2026-12-12', end: '2026-12-15' }], '2026-12-20');
  assert.deepEqual(pick(c, 'cycleLength', 'cycleIsDefault', 'cyclesUsed', 'cycleMin', 'margin'),
    { cycleLength: 28, cycleIsDefault: true, cyclesUsed: 1, cycleMin: null, margin: 5 });
  assert.deepEqual(pick(c, 'periodLength', 'periodIsDefault', 'periodsUsed', 'periodMin', 'periodMax'),
    { periodLength: 4, periodIsDefault: false, periodsUsed: 2, periodMin: 4, periodMax: 4 });
  assert.equal(c.next.start, '2027-01-09');
  assert.equal(c.next.end, '2027-01-12');
  assert.equal(c.history[1].cycleLength, 32);
});

test('mockups 1 and 3: last start 15 December, today 1 January', () => {
  const c = computeCycle(MOCKUP, '2027-01-01');
  assert.deepEqual(pick(c, 'cycleLength', 'cycleIsDefault', 'cycleMin', 'cycleMax', 'cyclesUsed', 'margin', 'cycleDay', 'inProgress'),
    { cycleLength: 28, cycleIsDefault: false, cycleMin: 27, cycleMax: 29, cyclesUsed: 4, margin: 2, cycleDay: 18, inProgress: false });
  assert.deepEqual(c.next, {
    start: '2027-01-12', earliest: '2027-01-10', latest: '2027-01-14', end: '2027-01-16',
    daysUntil: 11, status: 'before', lateDays: null,
  });
  assert.equal(c.current.ovulation, '2026-12-29');
  assert.deepEqual(c.upcoming[0], {
    start: '2027-01-12', end: '2027-01-16', margin: 2,
    ovulation: '2027-01-26', fertileStart: '2027-01-21', fertileEnd: '2027-01-27',
  });
  assert.deepEqual(c.nextFertile, { ovulation: '2027-01-26', fertileStart: '2027-01-21', fertileEnd: '2027-01-27' });
  assert.deepEqual(c.history.map((h) => h.cycleLength), [null, 28, 29, 27, 28]);
  assert.deepEqual(c.history.map((h) => h.current), [true, false, false, false, false]);
});

test('mockup 2: second day of a period in progress', () => {
  const c = computeCycle([...MOCKUP, { start: '2027-01-12', end: null }], '2027-01-13');
  assert.deepEqual(pick(c, 'inProgress', 'cycleDay', 'periodDay', 'expectedEnd', 'periodsUsed', 'cycleLength', 'margin'),
    { inProgress: true, cycleDay: 2, periodDay: 2, expectedEnd: '2027-01-16', periodsUsed: 5, cycleLength: 28, margin: 1 });
  assert.equal(c.next.start, '2027-02-09');
  assert.equal(c.history[0].periodLength, null);
});

test('regular cycles', () => {
  const c = computeCycle(fromLengths([28, 28, 28, 28, 28, 28, 28]), '2026-07-30');
  assert.deepEqual(pick(c, 'cycleLength', 'cyclesUsed', 'margin', 'cycleDay'), { cycleLength: 28, cyclesUsed: 6, margin: 1, cycleDay: 11 });
  assert.equal(c.last.start, '2026-07-20');
  assert.deepEqual(c.next, {
    start: '2026-08-17', earliest: '2026-08-16', latest: '2026-08-18', end: '2026-08-21',
    daysUntil: 18, status: 'before', lateDays: null,
  });
  assert.deepEqual(c.nextFertile, { ovulation: '2026-08-03', fertileStart: '2026-07-29', fertileEnd: '2026-08-04' });
  assert.deepEqual(c.upcoming.map((u) => u.margin), [1, 1, 2, 2, 2, 2]);
  assert.deepEqual(c.upcoming[1], {
    start: '2026-09-14', end: '2026-09-18', margin: 1,
    ovulation: '2026-09-28', fertileStart: '2026-09-23', fertileEnd: '2026-09-29',
  });
});

test('irregular cycles widen the margin', () => {
  // mean 30.4; s = sqrt(53.2 / 4) = 3.65; 3.65 x 1.4 = 5.1
  assert.deepEqual(pick(cycleOf([30, 26, 33, 28, 35]), 'cycleLength', 'margin', 'cycleMin', 'cycleMax', 'cyclesUsed'),
    { cycleLength: 30, margin: 5, cycleMin: 26, cycleMax: 35, cyclesUsed: 5 });
  // mean 31.5 rounds up; s = 8.1; 12.2 is capped at 10
  const c = cycleOf([24, 38, 25, 39]);
  assert.deepEqual(pick(c, 'cycleLength', 'margin', 'cyclesUsed'), { cycleLength: 32, margin: 10, cyclesUsed: 4 });
  assert.deepEqual(c.upcoming.map((u) => u.margin), [10, 14, 14, 14, 14, 14]);
});

test('margin: floors and half-up rounding', () => {
  assert.equal(cycleOf([28, 28]).margin, 3);
  assert.equal(cycleOf([28, 28, 28]).margin, 2);
  assert.equal(cycleOf([28, 28, 28, 28]).margin, 2);
  assert.equal(cycleOf([28, 28, 28, 28, 28]).margin, 1);
  // mean 27.5, s = 3 exactly, 3 x 1.5 = 4.5: both round up
  assert.deepEqual(pick(cycleOf([26, 26, 26, 32]), 'cycleLength', 'margin'), { cycleLength: 28, margin: 5 });
});

test('missed entries are discounted', () => {
  const one = cycleOf([28, 56]);
  assert.deepEqual(pick(one, 'cycleLength', 'cycleIsDefault', 'cyclesUsed', 'margin'),
    { cycleLength: 28, cycleIsDefault: true, cyclesUsed: 1, margin: 5 });
  assert.deepEqual(one.history.map((h) => h.cycleOutlier), [false, true, false]);

  const two = cycleOf([56, 28, 56, 28]);
  assert.deepEqual(pick(two, 'cycleLength', 'cycleIsDefault', 'cyclesUsed', 'margin', 'cycleMax'),
    { cycleLength: 28, cycleIsDefault: false, cyclesUsed: 2, margin: 3, cycleMax: 28 });
  assert.deepEqual(two.history.map((h) => h.cycleOutlier), [false, false, true, false, true]);

  const among = cycleOf([28, 27, 56, 29, 28]);
  assert.deepEqual(pick(among, 'cycleLength', 'cyclesUsed', 'margin'), { cycleLength: 28, cyclesUsed: 4, margin: 2 });
});

test('cycle outlier limits are strict', () => {
  assert.deepEqual(pick(cycleOf([20, 20, 34]), 'cycleLength', 'cyclesUsed'), { cycleLength: 25, cyclesUsed: 3 }); // 34 = 1.7 x 20
  assert.deepEqual(pick(cycleOf([20, 20, 35]), 'cycleLength', 'cyclesUsed'), { cycleLength: 20, cyclesUsed: 2 });
  assert.deepEqual(pick(cycleOf([30, 30, 18]), 'cycleLength', 'cyclesUsed'), { cycleLength: 26, cyclesUsed: 3 }); // 18 = 0.6 x 30
  assert.deepEqual(pick(cycleOf([30, 30, 17]), 'cycleLength', 'cyclesUsed'), { cycleLength: 30, cyclesUsed: 2 });
});

test('implausible lengths are dropped before the window is taken', () => {
  assert.equal(cycleOf([15, 15]).cycleLength, 15);
  assert.equal(cycleOf([14, 14]).cyclesUsed, 0);
  assert.equal(cycleOf([90, 90]).cycleLength, 90);
  assert.equal(cycleOf([91, 91]).cyclesUsed, 0);
  const c = cycleOf([30, 30, 30, 120, 30, 10, 30, 30]);
  assert.equal(c.cyclesUsed, 6);
  assert.deepEqual(c.history.map((h) => h.cycleOutlier), [false, false, false, true, false, true, false, false, false]);
});

test('a long history only uses the last 6 cycles', () => {
  // mean 28; s = sqrt(10 / 5) = 1.41; x 4/3 = 1.89
  const c = cycleOf([...Array(40).fill(45), 26, 27, 28, 29, 30, 28]);
  assert.deepEqual(pick(c, 'cycleLength', 'cyclesUsed', 'cycleMin', 'cycleMax', 'margin'),
    { cycleLength: 28, cyclesUsed: 6, cycleMin: 26, cycleMax: 30, margin: 2 });
  assert.equal(c.history.length, 47);
  assert.equal(c.history.some((h) => h.cycleOutlier), false); // 45 is outside the window, not an outlier
});

test('period length', () => {
  const p = (...d) => pick(computeCycle(fromDurations(d), '2026-12-31'), 'periodLength', 'periodIsDefault', 'periodMin', 'periodMax', 'periodsUsed');
  const r = (periodLength, periodMin, periodMax, periodsUsed) => ({ periodLength, periodIsDefault: false, periodMin, periodMax, periodsUsed });
  assert.deepEqual(p(3, 5, 3, 5), r(4, 3, 5, 4));
  assert.deepEqual(p(4, 5), r(5, 4, 5, 2)); // 4.5 rounds up
  assert.deepEqual(p(5, 9), r(7, 5, 9, 2)); // two values: nothing dropped
  assert.deepEqual(p(5, 5, 9, 5, 5), r(5, 5, 5, 4)); // 9 > 7.5
  assert.deepEqual(p(4, 4, 6), r(5, 4, 6, 3)); // 6 = 1.5 x 4 stays; 14 / 3 = 4.67
  assert.deepEqual(p(5, 5, 3), r(4, 3, 5, 3)); // 3 = 0.6 x 5 stays; 13 / 3 = 4.33
  assert.deepEqual(p(5, 5, 2), r(5, 5, 5, 2)); // 2 < 3
  assert.deepEqual(p(2, 8), r(5, 2, 8, 2)); // two values: nothing dropped
  assert.deepEqual(p(6, 6, 3), r(6, 6, 6, 2)); // 3 < 3.6
  assert.deepEqual(p(14, 14), r(14, 14, 14, 2)); // the longest period allowed
  assert.deepEqual(p(9, 9, 9, 4, null, 4, 4, 4, 4, 4), r(4, 4, 4, 6)); // window of 6 known ends
  assert.deepEqual(p(null, 7, null), { periodLength: 5, periodIsDefault: true, periodMin: null, periodMax: null, periodsUsed: 1 });
});

test('an open period is in progress for 14 days, then its end is unknown', () => {
  const periods = [...MOCKUP, { start: '2027-01-12', end: null }];
  const day14 = computeCycle(periods, '2027-01-25');
  assert.deepEqual(pick(day14, 'inProgress', 'periodDay', 'expectedEnd'), { inProgress: true, periodDay: 14, expectedEnd: '2027-01-16' });
  const day15 = computeCycle(periods, '2027-01-26');
  assert.deepEqual(pick(day15, 'inProgress', 'cycleDay', 'periodDay', 'expectedEnd'),
    { inProgress: false, cycleDay: 15, periodDay: null, expectedEnd: null });
  assert.equal(day15.next.start, '2027-02-09');
});

test('before, due, late, stale', () => {
  const at = (today) => {
    const c = computeCycle(MOCKUP, today);
    return [c.next.start, c.next.status, c.next.daysUntil, c.next.lateDays, c.upcoming.length, c.nextFertile?.ovulation ?? null];
  };
  assert.deepEqual(at('2027-01-11'), ['2027-01-12', 'before', 1, null, 6, '2027-01-26']);
  assert.deepEqual(at('2027-01-12'), ['2027-01-12', 'due', 0, null, 6, '2027-01-26']);
  assert.deepEqual(at('2027-01-14'), ['2027-01-12', 'due', -2, null, 6, '2027-01-26']);
  assert.deepEqual(at('2027-01-15'), ['2027-01-12', 'late', -3, 3, 6, null]);
  assert.deepEqual(at('2027-02-08'), ['2027-01-12', 'late', -27, 27, 6, null]);
  assert.deepEqual(at('2027-02-09'), ['2027-01-12', 'stale', -28, null, 0, null]);
  assert.equal(computeCycle(MOCKUP, '2027-02-09').current.ovulation, '2026-12-29');
});

test('the next fertile window includes its last day', () => {
  // current window: 24 to 30 December
  assert.equal(computeCycle(MOCKUP, '2026-12-30').nextFertile.ovulation, '2026-12-29');
  assert.equal(computeCycle(MOCKUP, '2026-12-31').nextFertile.ovulation, '2027-01-26');
});

test('leap day', () => {
  const c = computeCycle([{ start: '2028-02-10', end: '2028-02-14' }], '2028-02-29');
  assert.equal(c.cycleDay, 20);
  assert.equal(c.next.start, '2028-03-09');
  assert.equal(c.next.daysUntil, 9);
  assert.deepEqual(c.current, { ovulation: '2028-02-24', fertileStart: '2028-02-19', fertileEnd: '2028-02-25' });
  assert.deepEqual(c.nextFertile, { ovulation: '2028-03-23', fertileStart: '2028-03-18', fertileEnd: '2028-03-24' });
  assert.equal(computeCycle([{ start: '2028-02-01', end: null }], '2028-02-02').next.start, '2028-02-29');
});

test('projectCycle needs no history', () => {
  const last = { start: '2026-12-15', end: '2026-12-19' };
  const p = projectCycle({ last, cycleLength: 28, periodLength: 5, margin: 2 }, '2027-01-01');
  assert.deepEqual(Object.keys(p).sort(),
    ['current', 'cycleDay', 'expectedEnd', 'inProgress', 'next', 'nextFertile', 'periodDay', 'upcoming']);
  assert.equal(p.next.start, '2027-01-12');
  assert.equal(p.cycleDay, 18);
  assert.deepEqual(p, pick(computeCycle(MOCKUP, '2027-01-01'), ...Object.keys(p)));
});

test('the arguments are not mutated', () => {
  const freeze = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && freeze(v)); return Object.freeze(o); };
  const periods = freeze(structuredClone(MOCKUP));
  const c = computeCycle(periods, '2027-01-01');
  assert.notEqual(c.last, periods.at(-1));
  assert.deepEqual(computeCycle(periods, '2027-01-01'), c);
});
