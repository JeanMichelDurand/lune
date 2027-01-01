// Rules: docs/contracts/IMPORT.md. Every file is invented and built here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateRawSync } from 'node:zlib';
import { readEntry } from '../../app/js/import/zip.js';
import { detect, parse } from '../../app/js/import/clue.js';
import { readImportFile } from '../../app/js/import/index.js';
import { emptyData, mergePeriods, upsertPeriod, validateData } from '../../app/js/core/model.js';
import { addDays } from '../../app/js/core/dates.js';
import { fr } from '../../app/js/fr.js';

const TODAY = '2026-04-20';
const NAME = 'measurements.json';
const PASSWORD = 'lune-test-1';
const MB = 1024 * 1024;

const utf8 = (s) => new TextEncoder().encode(s);
const text = (bytes) => new TextDecoder().decode(bytes);
const json = (x) => utf8(JSON.stringify(x));
const entry = (date, option = 'medium') => ({ date, type: 'period', value: { option } });
/** Consecutive days of bleeding. */
const run = (start, length) => Array.from({ length }, (_, i) => entry(addDays(start, i)));
const period = (start, lastDay, end = lastDay) => ({ start, end, lastDay });
const code = (promise, expected) => assert.rejects(promise, (e) => {
  assert.equal(e.message, expected);
  assert.equal(e.cause, undefined);
  return true;
});
const read = (bytes, password) => readImportFile(bytes, { password, today: TODAY });
const periodsOf = async (x) => (await read(json(x))).periods;

// Made with the Info-ZIP tool: zip -X -e -P lune-test-1 a.zip export/other.json export/measurements.json
// Three periods of 5 days from 2026-01-05, every 28 days, each followed by one day of spotting.
const INFO_ZIP = new Uint8Array(Buffer.from(`
UEsDBAoACQAAAI9SdFwpu0wNDgAAAAIAAAARAAAAZXhwb3J0L290aGVyLmpzb25qnren1ddKjKJQSuKIIVBLBwgpu0wNDgAAAAIA
AABQSwMEFAAJAAgAj1J0XFKbr6i0AAAAFgUAABgAAABleHBvcnQvbWVhc3VyZW1lbnRzLmpzb27qMhRkU643v3Ne5BaryGxIPbjj
oynor3+XbFSy5EG00rGn+XP8l930+sx+eJgh5ndOCWmprHiRguq0NDna6lhhoBy8tRz9oZbivzbSDYgzZCZpZR3nBgvXE6RboCwa
FnbVAzmmd2ifkiID6B3mnV+Z7psPZwkcQ7ktMZLPkqGTd7J37/P2y81Kri+xyjoySZxRPrNv7n32UVkNPSWlGnF6qa09E6cYr7rJ
bFZL3FXtmXXxkedQSwcIUpuvqLQAAAAWBQAAUEsBAh4DCgAJAAAAj1J0XCm7TA0OAAAAAgAAABEAAAAAAAAAAQAAAKSBAAAAAGV4
cG9ydC9vdGhlci5qc29uUEsBAh4DFAAJAAgAj1J0XFKbr6i0AAAAFgUAABgAAAAAAAAAAQAAAKSBTQAAAGV4cG9ydC9tZWFzdXJl
bWVudHMuanNvblBLBQYAAAAAAgACAIUAAABHAQAAAAA=`, 'base64'));
const INFO_ZIP_PERIODS = [
  period('2026-01-05', '2026-01-09'), period('2026-02-02', '2026-02-06'), period('2026-03-02', '2026-03-06'),
];

// ---------- A small ZIP writer, for tests only ----------

function encrypt(plain, password, checkByte) {
  const step = (c, b) => {
    let x = (c ^ b) & 0xff;
    for (let k = 0; k < 8; k += 1) x = x & 1 ? (x >>> 1) ^ 0xedb88320 : x >>> 1;
    return (x ^ (c >>> 8)) >>> 0;
  };
  let [a, b, c] = [0x12345678, 0x23456789, 0x34567890];
  const update = (byte) => {
    a = step(a, byte);
    b = Number((BigInt(b + (a & 0xff)) * 134775813n + 1n) & 0xffffffffn);
    c = step(c, b >>> 24);
  };
  utf8(password).forEach(update);
  return Buffer.from([...Array.from({ length: 11 }, (_, i) => i * 7), checkByte, ...plain].map((byte) => {
    const t = (c | 2) & 0xffff;
    const key = ((t * (t ^ 1)) >>> 8) & 0xff;
    update(byte);
    return byte ^ key;
  }));
}

/** files: [{ name, data, store, password, streamed, ...header fields to falsify }] */
function zip(files, { comment = '' } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const data = Buffer.from(f.data ?? []);
    const time = f.time ?? 0x52a3;
    const crc = f.crc ?? crc32(data);
    let packed = f.packed ?? (f.store ? data : deflateRawSync(data));
    if (f.password) packed = encrypt(packed, f.password, f.streamed ? time >>> 8 : crc >>> 24);
    const flags = f.flags ?? ((f.password ? 1 : 0) | (f.streamed ? 8 : 0));
    const method = f.method ?? (f.store ? 0 : 8);
    const size = f.size ?? data.length;
    const name = Buffer.from(f.name ?? NAME);
    const extra = Buffer.from(f.extra ?? []);

    const fields = (h, at, sizes) => {
      h.writeUInt16LE(20, at);
      h.writeUInt16LE(flags, at + 2);
      h.writeUInt16LE(method, at + 4);
      h.writeUInt16LE(time, at + 6);
      h.writeUInt32LE(sizes ? crc : 0, at + 10);
      h.writeUInt32LE(sizes ? f.packedSize ?? packed.length : 0, at + 14);
      h.writeUInt32LE(sizes ? size : 0, at + 18);
      h.writeUInt16LE(name.length, at + 22);
      h.writeUInt16LE(extra.length, at + 24);
    };
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    fields(local, 4, !f.streamed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    fields(central, 6, true);
    central.writeUInt32LE(f.local ?? offset, 42);
    centrals.push(central, name, extra);

    const descriptor = Buffer.alloc(f.streamed ? 16 : 0);
    if (f.streamed) {
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc, 4);
      descriptor.writeUInt32LE(packed.length, 8);
      descriptor.writeUInt32LE(size, 12);
    }
    const whole = Buffer.concat([local, name, extra, packed, descriptor]);
    locals.push(whole);
    offset += whole.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  const tail = Buffer.from(comment, 'latin1');
  end.writeUInt16LE(tail.length, 20);
  return new Uint8Array(Buffer.concat([...locals, directory, end, tail]));
}

const HISTORY = run('2026-01-05', 5);
const DATA = json(HISTORY);
const EXPECTED = [period('2026-01-05', '2026-01-09')];

// ---------- ZIP ----------

test('reads an archive made by an independent tool', async () => {
  const { source, periods, unknownCount } = await read(INFO_ZIP, PASSWORD);
  assert.equal(source, 'clue');
  assert.deepEqual(periods, INFO_ZIP_PERIODS);
  assert.equal(unknownCount, 0);
  assert.equal(text(await readEntry(INFO_ZIP, 'other.json', PASSWORD)), '[]'); // stored and encrypted
});

test('plain archives: deflated, stored, streamed', async () => {
  for (const options of [{}, { store: true }, { streamed: true }, { store: true, streamed: true }]) {
    const bytes = zip([{ data: DATA, ...options }]);
    assert.deepEqual(await readEntry(bytes, NAME), DATA);
    assert.deepEqual((await read(bytes, 'not needed')).periods, EXPECTED);
  }
  assert.deepEqual(await readEntry(zip([{ data: [] }]), NAME), new Uint8Array(0));
});

test('encrypted archives: right, missing and wrong password', async () => {
  for (const options of [{}, { store: true }, { streamed: true }, { store: true, streamed: true }]) {
    const bytes = zip([{ data: DATA, password: 'pâss wörd', ...options }]);
    assert.deepEqual((await read(bytes, 'pâss wörd')).periods, EXPECTED);
    await code(read(bytes), 'password-required');
    await code(read(bytes, ''), 'password-required');
    await code(read(bytes, 'pass word'), 'bad-password');
  }
});

/** Runs `action` while recording how many bytes are taken out of each inflater. */
async function watchInflate(action) {
  const original = globalThis.DecompressionStream;
  const inflated = [];
  globalThis.DecompressionStream = function Watched(format) {
    const i = inflated.push(0) - 1;
    const { writable, readable } = new original(format);
    return { writable, readable: readable.pipeThrough(new TransformStream({
      transform(chunk, controller) { inflated[i] += chunk.length; controller.enqueue(chunk); },
    })) };
  };
  try {
    await action();
  } finally {
    globalThis.DecompressionStream = original;
  }
  return inflated;
}

test('a wrong password that passes the one-byte check is still refused', async () => {
  const stored = zip([{ data: DATA, password: PASSWORD, store: true }]);
  const inflated = await watchInflate(async () => {
    for (let i = 0; i < 1500; i += 1) {
      await code(read(INFO_ZIP, `wrong-${i}`), 'bad-password');
      await code(read(stored, `wrong-${i}`), 'bad-password');
    }
  });
  // Only passwords that pass the check byte reach the inflater: about 1 in 256.
  assert.ok(inflated.length > 0 && inflated.length < 30, String(inflated.length));
});

test('damaged content: bad-zip when plain, bad-password when encrypted', async () => {
  const notDeflate = Buffer.alloc(200, 0xff);
  const cut = deflateRawSync(DATA).subarray(0, -5);
  for (const wrong of [{ crc: 1 }, { packed: notDeflate }, { packed: cut }, { size: DATA.length - 1 }, { size: DATA.length + 1 }]) {
    await code(read(zip([{ data: DATA, ...wrong }])), 'bad-zip');
    await code(read(zip([{ data: DATA, password: PASSWORD, ...wrong }]), PASSWORD), 'bad-password');
  }
});

test('finds the entry among several files and folders', async () => {
  const bytes = zip([
    { name: 'ClueDataDownload/', store: true },
    { name: `${NAME}/`, store: true },
    { name: `__MACOSX/._${NAME}`, data: utf8('x') },
    { name: `old-${NAME}`, data: utf8('x') },
    { name: 'ClueDataDownload/autre été.json', data: utf8('{}'), extra: [1, 2, 0, 0] },
    { name: `ClueDataDownload/${NAME}`, data: DATA, extra: [1, 2, 1, 0, 9] },
  ]);
  assert.deepEqual((await read(bytes)).periods, EXPECTED);
  await code(read(zip([{ name: 'other.json', data: DATA }])), 'entry-not-found');
  await code(read(zip([])), 'entry-not-found');
});

test('an archive comment, even one that looks like an end record', async () => {
  const fake = String.fromCharCode(0x50, 0x4b, 5, 6);
  // The last one even has a comment length of 0 that reaches the end of the file.
  for (const comment of ['hello', 'x'.repeat(0xffff), `a${fake}b`, fake + '\xfe'.repeat(16) + '\0\0']) {
    assert.deepEqual((await read(zip([{ data: DATA }], { comment }))).periods, EXPECTED);
  }
});

test('unsupported archives', async () => {
  const unsupported = async (bytes) => code(read(bytes, PASSWORD), 'unsupported-zip');
  await unsupported(zip([{ data: DATA, method: 99, flags: 1 }])); // AES
  await unsupported(zip([{ data: DATA, flags: 0x41 }])); // strong encryption
  await unsupported(zip([{ data: DATA, method: 12 }])); // bzip2
  await unsupported(zip([{ data: DATA, size: 0xffffffff }])); // ZIP64 entry
  await unsupported(zip([{ data: DATA, packedSize: 0xffffffff }]));
  await unsupported(zip([{ data: DATA, local: 0xffffffff }]));
  const patched = (at, size) => {
    const bytes = Buffer.from(zip([{ data: DATA }]));
    bytes.fill(0xff, bytes.length - 22 + at, bytes.length - 22 + at + size);
    return new Uint8Array(bytes);
  };
  await unsupported(patched(10, 2)); // ZIP64 end records
  await unsupported(patched(12, 4));
  await unsupported(patched(16, 4));
  await unsupported(patched(4, 2)); // several volumes
  const plain = Buffer.from(zip([{ data: DATA }]));
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  await unsupported(new Uint8Array(Buffer.concat([plain.subarray(0, -22), locator, plain.subarray(-22)])));
});

test('size limits', async () => {
  await code(read(new Uint8Array(10 * MB + 1)), 'too-large');
  await code(readEntry(new Uint8Array(10 * MB + 1), NAME), 'too-large');
  await code(read(zip([{ data: DATA, size: 20 * MB + 1 }])), 'too-large');
  await code(read(zip([{ data: Buffer.alloc(21 * MB) }])), 'too-large');
});

test('at most 1,000 periods', async () => {
  const many = (n) => json(Array.from({ length: n }, (_, i) => entry(addDays('2010-01-01', 4 * i))));
  const { periods } = await read(many(1000));
  assert.equal(periods.length, 1000);
  assert.equal(mergePeriods(emptyData(), periods, TODAY).added, 1000);
  await code(read(many(1001)), 'too-large');
});

test('an encrypted entry too short for its 12-byte header', async () => {
  for (const length of [0, 11]) {
    const bytes = zip([{ data: DATA, flags: 1, packed: Buffer.alloc(length) }]);
    await code(read(bytes, PASSWORD), 'bad-zip');
  }
});

test('a ZIP bomb that lies about its size is stopped while it inflates', async () => {
  const packed = deflateRawSync(Buffer.alloc(300 * MB));
  const inflated = await watchInflate(() => code(read(zip([{ packed, size: MB }])), 'bad-zip'));
  assert.ok(inflated[0] > MB && inflated[0] < 2 * MB, String(inflated[0]));
});

test('truncated files never give anything but a known code', async () => {
  for (const bytes of [INFO_ZIP, zip([{ data: DATA }]), zip([{ data: DATA, streamed: true }], { comment: 'abc' })]) {
    for (let n = 0; n < bytes.length; n += 1) {
      await code(read(bytes.slice(0, n), PASSWORD), n < 2 ? 'unknown-format' : 'bad-zip');
    }
  }
});

test('a file with any one byte changed is read correctly or refused with a known code', async () => {
  const known = new Set([...Object.keys(fr.import.errors), 'password-required']);
  for (const [bytes, expected] of [[INFO_ZIP, INFO_ZIP_PERIODS], [zip([{ data: DATA, store: true }]), EXPECTED]]) {
    for (let i = 0; i < bytes.length; i += 1) {
      for (const mask of [0x01, 0x80, 0xff]) {
        const damaged = bytes.slice();
        damaged[i] ^= mask;
        try {
          assert.deepEqual((await read(damaged, PASSWORD)).periods, expected);
        } catch (e) {
          assert.ok(known.has(e.message), `byte ${i}: ${e.message}`);
        }
      }
    }
  }
});

test('bytes that are a view in a larger buffer', async () => {
  const bytes = zip([{ data: DATA }]);
  const larger = new Uint8Array(bytes.length + 20).fill(0x50);
  larger.set(bytes, 7);
  assert.deepEqual((await read(larger.subarray(7, 7 + bytes.length))).periods, EXPECTED);
});

// ---------- Clue formats ----------

test('bare measurements.json, with or without a byte order mark', async () => {
  const expected = { source: 'clue', periods: EXPECTED, unknownCount: 0 };
  assert.deepEqual(await read(DATA), expected);
  assert.deepEqual(await read(utf8(`\uFEFF${JSON.stringify(HISTORY)}`)), expected);
});

test('.cluedata, where spotting is a period value', async () => {
  const day = (date, more) => ({ day: `${date}T00:00:00Z`, ...more });
  const file = { data: [
    day('2026-01-04', { period: 'spotting' }),
    day('2026-01-05', { period: 'light' }), day('2026-01-06', { period: 'heavy' }),
    day('2026-01-08', { mood: ['happy'] }), day('2026-01-09', { period: null }),
    day('2026-02-02', { period: 'medium' }), day('2026-02-03', { period: 'unheard' }),
  ] };
  assert.deepEqual(await read(json(file)), {
    source: 'clue', unknownCount: 1,
    periods: [period('2026-01-05', '2026-01-06'), period('2026-02-02', '2026-02-02')],
  });
});

test('every bleeding option counts, alone or in a list', () => {
  const options = ['light', 'medium', 'heavy', 'very_heavy', 'super_heavy'];
  const days = options.map((_, i) => addDays('2026-01-05', i));
  assert.deepEqual(parse(options.map((o, i) => entry(days[i], o)), TODAY), { days, unknownCount: 0 });
  assert.deepEqual(
    parse([{ date: '2026-01-05', type: 'period', value: [{ option: 'none' }, { option: 'light' }, { option: 'new' }] }], TODAY),
    { days: ['2026-01-05'], unknownCount: 1 },
  );
});

test('spotting and none are ignored and not counted; an unknown option is counted', async () => {
  const spotting = { date: '2026-01-04', type: 'spotting', value: { option: 'red' } };
  const ignored = [spotting, entry('2026-01-10', 'none'), entry('2026-01-11', 'spotting')];
  await code(read(json([spotting])), 'no-periods');
  await code(read(json(ignored)), 'no-periods');
  await code(read(json([...ignored, entry('2026-01-05', 'unheard')])), 'unknown-format'); // no bleeding day at all
  await code(read(json({ data: [{ day: '2026-01-05', period: 'unheard' }] })), 'unknown-format');
  const result = await read(json([...ignored, ...HISTORY,
    entry('2026-01-12', 'unheard'), entry('2026-01-13', 'toString'),
    { date: '2026-01-14', type: 'period' }, { date: '2026-01-15', type: 'period', value: 'light' }]));
  assert.deepEqual(result, { source: 'clue', periods: EXPECTED, unknownCount: 4 });
});

test('dates: first 10 characters, sorted, distinct; unreadable ones counted, future ones skipped', async () => {
  const list = ['2026-04-21', '2026-04-20', '2026-02-30', '2026-01-06T23:00:00Z', '2026-01-05', '2026-01-06', 'x', 20260105, null]
    .map((date) => entry(date));
  assert.deepEqual(parse([null, 3, [], ...list], TODAY),
    { days: ['2026-01-05', '2026-01-06', '2026-04-20'], unknownCount: 4 });
  // Without bleeding, the date of an entry does not matter.
  assert.deepEqual(parse([entry('x', 'none'), entry('x', 'spotting')], TODAY), { days: [], unknownCount: 0 });
  await code(read(json([entry('2026-04-21')])), 'no-periods');
  await code(read(json([entry('x')])), 'unknown-format');
});

test('files that are not recognised', async () => {
  for (const s of ['', 'P', 'hello', '{', '{}', 'null', '3', '"x"', '{"data":{}}', '[1,2]', '[{"a":1}]', '{"data":[{"date":"2026-01-05"}]}']) {
    await code(read(utf8(s)), 'unknown-format');
  }
  await code(read(zip([{ data: utf8('secret') }])), 'unknown-format');
  await code(read(json([])), 'no-periods');
  assert.equal(detect(HISTORY), true);
});

// ---------- From days to periods ----------

test('a gap of 2 days stays in one period, a gap of 3 days makes two', async () => {
  assert.deepEqual(await periodsOf([entry('2026-01-05'), entry('2026-01-08')]), [period('2026-01-05', '2026-01-08')]);
  assert.deepEqual(await periodsOf([entry('2026-01-05'), entry('2026-01-09')]),
    [period('2026-01-05', '2026-01-05'), period('2026-01-09', '2026-01-09')]);
});

test('the end is unknown when the last day is today or yesterday', async () => {
  const lastDayAt = (n) => periodsOf(run(addDays(TODAY, n - 2), 3));
  assert.deepEqual(await lastDayAt(0), [period('2026-04-18', '2026-04-20', null)]);
  assert.deepEqual(await lastDayAt(-1), [period('2026-04-17', '2026-04-19', null)]);
  assert.deepEqual(await lastDayAt(-2), [period('2026-04-16', '2026-04-18')]);
});

test('the end is unknown when the group is longer than 14 days', async () => {
  assert.deepEqual(await periodsOf(run('2026-01-05', 14)), [period('2026-01-05', '2026-01-18')]);
  assert.deepEqual(await periodsOf(run('2026-01-05', 15)), [period('2026-01-05', '2026-01-19', null)]);
});

// ---------- From file bytes to the merged history ----------

test('importing twice changes nothing the second time', async () => {
  const { periods } = await read(INFO_ZIP, PASSWORD);
  const first = mergePeriods(emptyData(), periods, TODAY);
  assert.deepEqual([first.added, first.completed, first.skipped], [3, 0, 0]);
  assert.deepEqual(first.data.periods, INFO_ZIP_PERIODS.map(({ start, end }) => ({ start, end })));
  assert.deepEqual(validateData(first.data, TODAY), first.data);
  const second = mergePeriods(first.data, periods, TODAY);
  assert.deepEqual([second.added, second.completed, second.skipped], [0, 0, 3]);
  assert.deepEqual(second.data, first.data);
});

test('existing entries win; an unknown end is completed', async () => {
  let data = upsertPeriod(emptyData(), { start: '2026-01-06', end: '2026-01-08' }, TODAY); // overlaps
  data = upsertPeriod(data, { start: '2026-02-02', end: null }, TODAY); // same start, end unknown
  const { periods } = await read(INFO_ZIP, PASSWORD);
  const merged = mergePeriods(data, periods, TODAY);
  assert.deepEqual([merged.added, merged.completed, merged.skipped], [1, 1, 1]);
  assert.deepEqual(merged.data.periods, [
    { start: '2026-01-06', end: '2026-01-08' },
    { start: '2026-02-02', end: '2026-02-06' },
    { start: '2026-03-02', end: '2026-03-06' },
  ]);
  assert.deepEqual(validateData(merged.data, TODAY), merged.data);
});

test('a period in progress and one that is too long pass the merge', async () => {
  const { periods } = await read(zip([{ data: json([...run('2026-01-05', 20), ...run(addDays(TODAY, -2), 3)]) }]));
  const merged = mergePeriods(emptyData(), periods, TODAY);
  assert.deepEqual(merged.data.periods, [{ start: '2026-01-05', end: null }, { start: '2026-04-18', end: null }]);
  assert.deepEqual(validateData(merged.data, TODAY), merged.data);
  assert.deepEqual(mergePeriods(merged.data, periods, TODAY).data, merged.data);
});
