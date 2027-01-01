import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDate, addDays, diffDays, compare, parts, today } from '../../app/js/core/dates.js';

test('isDate accepts real calendar days only', () => {
  assert.equal(isDate('2026-08-25'), true);
  assert.equal(isDate('2028-02-29'), true);
  assert.equal(isDate('2027-02-29'), false);
  assert.equal(isDate('2027-13-01'), false);
  assert.equal(isDate('2027-1-1'), false);
  assert.equal(isDate('2027-01-01T00:00'), false);
  assert.equal(isDate(20270101), false);
  assert.equal(isDate(null), false);
});

test('addDays crosses months, years and leap days', () => {
  assert.equal(addDays('2026-12-15', 28), '2027-01-12');
  assert.equal(addDays('2027-01-12', -14), '2026-12-29');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2027-03-28', 1), '2027-03-29'); // daylight saving change in Europe
  assert.equal(addDays('2027-10-31', 1), '2027-11-01');
  assert.throws(() => addDays('2027-01-01', 1.5));
  assert.throws(() => addDays('nope', 1));
});

test('diffDays and compare', () => {
  assert.equal(diffDays('2026-08-25', '2026-09-22'), 28);
  assert.equal(diffDays('2026-09-22', '2026-08-25'), -28);
  assert.equal(diffDays('2026-12-15', '2027-01-01'), 17);
  assert.equal(compare('2026-12-15', '2027-01-01'), -1);
  assert.equal(compare('2027-01-01', '2027-01-01'), 0);
  assert.equal(compare('2027-01-02', '2027-01-01'), 1);
});

test('parts gives Monday-based weekdays', () => {
  assert.deepEqual(parts('2027-01-01'), { y: 2027, m: 1, d: 1, weekday: 4 }); // Friday
  assert.deepEqual(parts('2027-01-12'), { y: 2027, m: 1, d: 12, weekday: 1 }); // Tuesday
  assert.equal(parts('2026-12-28').weekday, 0); // Monday
});

test('today uses the local calendar day', () => {
  assert.equal(today(new Date(2027, 0, 1, 23, 59)), '2027-01-01');
  assert.equal(today(new Date(2027, 0, 2, 0, 1)), '2027-01-02');
  assert.equal(isDate(today()), true);
});
