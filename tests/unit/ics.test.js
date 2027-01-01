import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, canRemind } from '../../app/js/ics.js';
import { computeCycle } from '../../app/js/core/predict.js';
import { addDays } from '../../app/js/core/dates.js';

// Invented dates. One period → default cycle of 28 days, margin 5.
const cycleAt = (start, today) => computeCycle([{ start, end: null }], today);
const ics = (start, today) => buildIcs(cycleAt(start, today), today);
const lines = (text) => text.split('\r\n');

test('the whole event, line by line', () => {
  const text = ics('2026-12-15', '2027-01-01');
  assert.deepEqual(lines(text).map((l) => l.replace(/^UID:[0-9a-f-]{36}$/, 'UID:random')), [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rappel//Rappel//FR',
    'BEGIN:VEVENT',
    'UID:random',
    'DTSTAMP:20270101T000000Z',
    'DTSTART;VALUE=DATE:20270112',
    'DTEND;VALUE=DATE:20270113',
    'SUMMARY:Rappel',
    'CLASS:PRIVATE',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Rappel',
    'TRIGGER:-PT15H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]);
});

test('lines end with CRLF and none is long enough to need folding', () => {
  const text = ics('2026-12-15', '2027-01-01');
  assert.ok(text.endsWith('\r\n'));
  assert.doesNotMatch(text.replaceAll('\r\n', ''), /[\r\n]/);
  for (const line of lines(text)) assert.ok(Buffer.byteLength(line) <= 75, line);
});

test('year, month and leap day boundaries', () => {
  const dates = (text) => /DATE:(\d+)\r\nDTEND;VALUE=DATE:(\d+)/.exec(text).slice(1);
  assert.deepEqual(dates(ics('2026-12-03', '2026-12-10')), ['20261231', '20270101']);
  assert.deepEqual(dates(ics('2026-12-04', '2026-12-10')), ['20270101', '20270102']);
  assert.deepEqual(dates(ics('2028-01-31', '2028-02-10')), ['20280228', '20280229']);
  assert.deepEqual(dates(ics('2028-02-01', '2028-02-10')), ['20280229', '20280301']);
});

test('nothing says what the event is about, and two events have nothing in common', () => {
  const text = ics('2026-12-15', '2027-01-01');
  assert.doesNotMatch(text, /r[èe]gle|cycle|fertil|ovul|p[ée]riode|period|menstr|lune|http|@/i);
  assert.doesNotMatch(text, /LOCATION|URL|CATEGORIES|COMMENT|ORGANIZER/);
  assert.doesNotMatch(text, /20261215/, 'the recorded date stays in the app');
  const uid = (t) => /UID:(.*)/.exec(t)[1];
  assert.notEqual(uid(text), uid(ics('2026-12-15', '2027-01-01')));
});

test('no event without a date ahead', () => {
  const start = '2026-12-01';
  const expected = addDays(start, 28);
  assert.equal(canRemind(cycleAt(start, addDays(expected, -1))), true);
  for (const [status, n] of [['due', 0], ['due', 5], ['late', 6], ['stale', 28]]) {
    const today = addDays(expected, n);
    const cycle = cycleAt(start, today);
    assert.equal(cycle.next.status, status);
    assert.throws(() => buildIcs(cycle, today), { message: 'no-date' });
  }
  assert.throws(() => buildIcs(computeCycle([], start), start), { message: 'no-date' });
});
