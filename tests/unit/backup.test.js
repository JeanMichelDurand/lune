import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { exportBackup, importBackup } from '../../app/js/store/backup.js';
import { KIND, fromBase64Url, open, seal, toBase64Url } from '../../app/js/store/envelope.js';
import { addDays, today } from '../../app/js/core/dates.js';
import { validateData } from '../../app/js/core/model.js';

const PASS = 'lanterne océan brioche sentier'; // invented
const PREFIX = 'LUNE-BACKUP-1:';
const DATA = {
  schema: 1,
  periods: [{ start: '2026-01-05', end: '2026-01-09' }, { start: '2026-02-02', end: null }],
  meta: { lastAction: null, lastBackupOn: null, lastShareOn: null },
};

test('export then import gives the same document', async () => {
  const before = today();
  const { filename, type, bytes } = await exportBackup(DATA, PASS);
  assert.ok([`lune-${before}.txt`, `lune-${today()}.txt`].includes(filename));
  assert.match(filename, /^lune-\d{4}-\d{2}-\d{2}\.txt$/);
  assert.equal(type, 'text/plain');
  assert.ok(bytes instanceof Uint8Array);
  assert.match(Buffer.from(bytes).toString('latin1'), /^LUNE-BACKUP-1:[\w-]+:[0-9a-f]{16}$/);
  assert.doesNotMatch(Buffer.from(bytes).toString('latin1'), /2026|periods|schema/);
  assert.deepEqual(await importBackup(bytes, PASS), DATA);
  const envelope = fromBase64Url(Buffer.from(bytes).toString().split(':')[1]);
  assert.equal(Buffer.from(bytes).toString().split(':')[2], createHash('sha256').update(envelope).digest('hex').slice(0, 16));
  assert.equal(new TextDecoder().decode(await open(KIND.BACKUP, envelope, PASS)), JSON.stringify(DATA).padEnd(4096, ' '));
  assert.deepEqual(await importBackup(envelope, PASS), DATA, 'the bare binary envelope is accepted too');
});

test('the size of a backup does not tell how many periods it holds', async () => {
  const periods = (n) => Array.from({ length: n }, (_, i) => ({ start: addDays('2022-01-03', 28 * i), end: addDays('2022-01-07', 28 * i) }));
  const few = await exportBackup({ ...DATA, periods: periods(1) }, PASS);
  const many = await exportBackup({ ...DATA, periods: periods(60) }, PASS);
  assert.equal(few.bytes.length, many.bytes.length);
  assert.deepEqual(await importBackup(many.bytes, PASS), { ...DATA, periods: periods(60) });
});

test('padding counts UTF-8 bytes and goes to the next multiple of 4096', async () => {
  // {"x":"…"} is 8 bytes around the text; "é" is one character and two bytes.
  for (const [text, size] of [['', 4096], ['a'.repeat(4088), 4096], ['a'.repeat(4089), 8192], ['é'.repeat(2044), 4096], ['é'.repeat(2045), 8192]]) {
    const { bytes } = await exportBackup({ x: text }, PASS);
    const plaintext = await open(KIND.BACKUP, fromBase64Url(Buffer.from(bytes).toString().split(':')[1]), PASS);
    assert.equal(plaintext.length, size);
    assert.deepEqual(await importBackup(bytes, PASS), { x: text });
  }
});

test('wrong passphrase, share link and unreadable content are refused', async () => {
  const { bytes } = await exportBackup(DATA, PASS);
  await assert.rejects(importBackup(bytes, 'une autre phrase inventée'), { message: 'bad-passphrase' });
  const utf8 = new TextEncoder();
  const share = await seal(KIND.SHARE, utf8.encode(JSON.stringify(DATA)), PASS);
  await assert.rejects(importBackup(share, PASS), { message: 'bad-format' });
  await assert.rejects(importBackup(utf8.encode('PK pas une sauvegarde'), PASS), { message: 'bad-format' });
  for (const content of [utf8.encode('{"start":"2026-01-05"'), new Uint8Array([0x22, 0xff, 0x22])]) {
    const notJson = await seal(KIND.BACKUP, content, PASS);
    // The exact message matters: the JSON parser's own message would quote the content.
    await assert.rejects(importBackup(notJson, PASS), (e) => e.message === 'bad-format' && !e.cause);
  }
});

test('a short passphrase is refused when exporting', async () => {
  await assert.rejects(exportBackup(DATA, 'trop court'), { message: 'weak-passphrase' });
});

test('nothing is exported when there is no document', async () => {
  await assert.rejects(exportBackup(undefined, PASS), { message: 'invalid-data' });
});

test('white space added by another application is ignored', async () => {
  const text = Buffer.from((await exportBackup(DATA, PASS)).bytes).toString();
  const wrapped = `\ufeff\r\n ${text.slice(0, 9)}\n${text.slice(9).replace(/.{76}/g, '$&\r\n')}\t\n`;
  assert.deepEqual(await importBackup(new TextEncoder().encode(wrapped), PASS), DATA);
});

test('one altered character, anywhere in the text, is noticed whatever the passphrase', async () => {
  const text = Buffer.from((await exportBackup(DATA, PASS)).bytes).toString();
  for (let i = 0; i < text.length; i++) {
    for (const c of ['A', 'b', ':', '!']) {
      if (c === text[i]) continue;
      const altered = new TextEncoder().encode(text.slice(0, i) + c + text.slice(i + 1));
      const message = i < PREFIX.length ? 'bad-format' : 'damaged';
      await assert.rejects(importBackup(altered, 'une autre phrase inventée'), { message }, `character ${i}: ${c}`);
    }
  }
});

test('a text cut at any length is noticed', async () => {
  const text = Buffer.from((await exportBackup(DATA, PASS)).bytes).toString();
  for (let length = 0; length < text.length; length++) {
    const message = length < PREFIX.length ? 'bad-format' : 'damaged';
    await assert.rejects(importBackup(new TextEncoder().encode(text.slice(0, length)), PASS), { message }, `${length} characters`);
  }
  await assert.rejects(importBackup(new TextEncoder().encode(`${text}a`), PASS), { message: 'damaged' });
});

test('an intact text that holds something else is not a backup', async () => {
  const share = await seal(KIND.SHARE, new TextEncoder().encode('{}'), PASS);
  const sum = createHash('sha256').update(share).digest('hex').slice(0, 16);
  const text = new TextEncoder().encode(`${PREFIX}${toBase64Url(share)}:${sum}`);
  await assert.rejects(importBackup(text, PASS), { message: 'bad-format' });
  await assert.rejects(importBackup(new ArrayBuffer(80), PASS), { message: 'bad-format' });
});

// Frozen files, made once with version 1.0.0. Never regenerate them: if this test fails, the
// app can no longer read the backups that people keep (docs/FEEDBACK.md).
test('the frozen backups of version 1 still restore', async () => {
  const passphrase = 'carafe tilleul horizon marelle';
  for (const name of ['backup-v1.txt', 'backup-v1.bin']) {
    const bytes = new Uint8Array(await readFile(new URL(`../fixtures/${name}`, import.meta.url)));
    const data = validateData(await importBackup(bytes, passphrase), '2026-07-02');
    assert.deepEqual(data.periods.map((p) => [p.start, p.end]), [
      ['2026-01-05', '2026-01-09'], ['2026-02-02', '2026-02-06'], ['2026-03-03', '2026-03-06'], ['2026-03-30', '2026-04-03'],
      ['2026-04-27', null], ['2026-05-25', '2026-05-29'], ['2026-06-22', '2026-06-26'],
    ], name);
    assert.equal(data.meta.lastBackupOn, '2026-07-01');
    assert.equal(data.meta.changedSinceBackup, name.endsWith('.bin'), 'the binary file predates this field');
  }
});
