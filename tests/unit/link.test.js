// The share link (docs/contracts/CRYPTO.md, section 2). Every date and secret is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeCycle } from '../../app/js/core/predict.js';
import { KIND, open, seal, fromBase64Url, toBase64Url } from '../../app/js/store/envelope.js';
import { buildShareLink, isShareFragment, openShare, readShareFragment } from '../../app/js/share/link.js';

const PASS = 'violon nuage tiroir falaise';
const BASE = 'https://example.org/lune/';
const HISTORY = [
  { start: '2026-08-25', end: '2026-08-29' },
  { start: '2026-09-22', end: '2026-09-26' },
  { start: '2026-10-19', end: '2026-10-22' },
  { start: '2026-11-17', end: '2026-11-21' },
  { start: '2026-12-15', end: '2026-12-19' },
];
const SNAPSHOT = {
  v: 1, sharedOn: '2026-12-28', lastStart: '2026-12-15', lastEnd: '2026-12-19',
  cycleLength: 28, periodLength: 5, margin: 2,
};
const build = (periods, today, base = BASE) => buildShareLink(computeCycle(periods, today), today, PASS, base);
const fails = (promise, code) =>
  assert.rejects(promise, (e) => {
    assert.equal(e.message, code);
    assert.equal(e.cause, undefined);
    return true;
  });

const link = await build(HISTORY, '2026-12-28');
const { hash } = new URL(link);

test('the link is the base address and the fragment, nothing else', () => {
  assert.match(link, /^https:\/\/example\.org\/lune\/#s=[A-Za-z0-9_-]+$/);
});

test('a query or an older fragment in the base address is dropped', async () => {
  const other = await build(HISTORY, '2026-12-28', `${BASE}?from=somewhere#s=old`);
  assert.match(other, /^https:\/\/example\.org\/lune\/#s=[A-Za-z0-9_-]+$/);
});

test('the decrypted text holds exactly the seven fields: no history', async () => {
  const text = new TextDecoder().decode(await open(KIND.SHARE, fromBase64Url(hash.slice(3)), PASS));
  assert.equal(text.trimEnd(), JSON.stringify(SNAPSHOT));
  for (const { start } of HISTORY.slice(0, -1)) assert.ok(!text.includes(start));
});

test('round trip', async () => {
  assert.deepEqual(await openShare(readShareFragment(hash), PASS), SNAPSHOT);
});

test('every valid snapshot gives a link of the same length', async () => {
  // The JSON length varies only with `lastEnd` (null or a date) and the digits of two lengths,
  // so these are all the possible lengths, from the shortest to the longest.
  const jsonLengths = new Set();
  for (const end of [null, '2026-12-19']) {
    for (const periodLength of [1, 14]) {
      for (const margin of [1, 10]) {
        const cycle = { last: { start: '2026-12-15', end }, cycleLength: 90, periodLength, margin };
        const built = await buildShareLink(cycle, '2026-12-28', PASS, BASE);
        assert.equal(built.length, link.length);
        const bytes = readShareFragment(new URL(built).hash);
        assert.equal((await open(KIND.SHARE, bytes, PASS)).length, 256);
        const snapshot = await openShare(bytes, PASS);
        assert.equal(snapshot.lastEnd, end);
        jsonLengths.add(JSON.stringify(snapshot).length);
      }
    }
  }
  assert.ok(jsonLengths.size > 2, 'the unpadded lengths really differ');
  assert.ok(Math.max(...jsonLengths) < 256);
});

test('two links with the same content have nothing recognisable in common', async () => {
  const other = await build(HISTORY, '2026-12-28');
  assert.notEqual(other.slice(-250), link.slice(-250));
});

test('nothing to share, and a weak passphrase', async () => {
  await fails(build([], '2026-12-28'), 'nothing-to-share');
  await fails(buildShareLink(computeCycle(HISTORY, '2026-12-28'), '2026-12-28', 'court', BASE), 'weak-passphrase');
});

test('wrong passphrase, altered envelope, backup used as a link', async () => {
  const bytes = readShareFragment(hash);
  await fails(openShare(bytes, 'une autre phrase secrète'), 'bad-passphrase');
  const altered = bytes.slice();
  altered[60] ^= 1;
  await fails(openShare(altered, PASS), 'bad-passphrase');
  const backup = await seal(KIND.BACKUP, new TextEncoder().encode(JSON.stringify(SNAPSHOT).padEnd(256)), PASS);
  await fails(openShare(backup, PASS), 'bad-format');
  await fails(openShare(new Uint8Array(0), PASS), 'bad-format');
});

test('fragments that are absent, damaged or hostile', () => {
  for (const other of ['', '#', '#s', '#x=abc', 's=abc', '#S=abc']) {
    assert.equal(isShareFragment(other), false);
    assert.equal(readShareFragment(other), null);
  }
  const body = hash.slice(3);
  const damaged = [
    '', 'a', body.slice(0, -1), body.slice(0, 120), `${body}A`, `${body}.`, `${body.slice(0, -1)}.`,
    `${body.slice(0, -1)}=`, `${body.slice(0, -3)}%20`, `${body.slice(0, -1)}\u00e9`, 'A'.repeat(5_000_000),
  ];
  for (const text of damaged) {
    assert.equal(isShareFragment(`#s=${text}`), true);
    assert.equal(readShareFragment(`#s=${text}`), null, text.slice(0, 20));
  }
});

test('a damaged header is recognised without the passphrase', () => {
  const withIterations = (n) => {
    const bytes = fromBase64Url(hash.slice(3));
    new DataView(bytes.buffer).setUint32(6, n, false);
    return readShareFragment(`#s=${toBase64Url(bytes)}`);
  };
  for (let i = 0; i < 6; i++) { // magic, version, kind
    const bytes = fromBase64Url(hash.slice(3));
    bytes[i] ^= 1;
    assert.equal(readShareFragment(`#s=${toBase64Url(bytes)}`), null, `byte ${i}`);
  }
  for (const n of [0, 99_999, 2_000_001, 0xffffffff]) assert.equal(withIterations(n), null, `${n} iterations`);
  for (const n of [100_000, 600_000, 2_000_000]) assert.ok(withIterations(n), `${n} iterations`);
});

// Someone who knows the passphrase can encrypt anything: the content is checked as well.
const openText = async (text) => {
  const bytes = await seal(KIND.SHARE, new TextEncoder().encode(text.padEnd(256)), PASS);
  return openShare(readShareFragment(`#s=${toBase64Url(bytes)}`), PASS);
};

test('a decrypted text that is not a snapshot is refused, without quoting it', async () => {
  for (const text of ['secret text', '', 'null', '[]', '7', '"text"', '{}', '{"v":1']) await fails(openText(text), 'bad-format');
});

test('every field of the snapshot is checked', async () => {
  const wrong = [
    { v: 2 }, { v: '1' }, { extra: 1 }, { margin: undefined },
    { sharedOn: null }, { sharedOn: '2026-02-30' }, { sharedOn: 20261228 },
    { lastStart: '2026-12-15T00:00' }, { lastStart: '2026-12-30', lastEnd: null }, { lastStart: null },
    { lastEnd: '' }, { lastEnd: '2026-12-14' }, { lastEnd: '2026-12-29' }, { lastEnd: '2026-12-30', lastStart: '2026-12-20' },
    { cycleLength: 14 }, { cycleLength: 91 }, { cycleLength: 28.5 }, { cycleLength: '28' }, { cycleLength: null },
    { periodLength: 0 }, { periodLength: 15 }, { margin: 0 }, { margin: 11 }, { margin: -1 },
  ];
  for (const change of wrong) {
    await assert.rejects(openText(JSON.stringify({ ...SNAPSHOT, ...change })), { message: 'bad-format' }, JSON.stringify(change));
  }
});

test('dates recorded "tomorrow" after travelling west are accepted', async () => {
  const snapshot = { ...SNAPSHOT, lastStart: '2026-12-29', lastEnd: null };
  assert.deepEqual(await openText(JSON.stringify(snapshot)), snapshot);
});
