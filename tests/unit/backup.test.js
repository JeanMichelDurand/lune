import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { exportBackup, importBackup } from '../../app/js/store/backup.js';
import { KIND, fromBase64Url, open, seal, toBase64Url } from '../../app/js/store/envelope.js';
import { today } from '../../app/js/core/dates.js';
import { validateData } from '../../app/js/core/model.js';

const PASS = 'lanterne océan brioche sentier'; // invented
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
  assert.match(Buffer.from(bytes).toString('latin1'), /^LUNE-BACKUP-1:[\w-]+$/);
  assert.doesNotMatch(Buffer.from(bytes).toString('latin1'), /2026|periods|schema/);
  assert.deepEqual(await importBackup(bytes, PASS), DATA);
  const envelope = fromBase64Url(Buffer.from(bytes).toString().slice('LUNE-BACKUP-1:'.length));
  assert.equal(new TextDecoder().decode(await open(KIND.BACKUP, envelope, PASS)), JSON.stringify(DATA));
  assert.deepEqual(await importBackup(envelope, PASS), DATA, 'the bare binary envelope is accepted too');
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

test('a truncated or altered text never gives data', async () => {
  const text = Buffer.from((await exportBackup(DATA, PASS)).bytes).toString();
  const attempt = (changed) => importBackup(new TextEncoder().encode(changed), PASS);
  const swap = (i) => text.slice(0, i) + (text[i] === 'A' ? 'B' : 'A') + text.slice(i + 1);
  for (const changed of ['', 'LUNE', 'LUNE-BACKUP-1:', text.slice(0, 60), `${text}!`, text.replace('-1:', '-2:'), swap(0), swap(16),
    text.replace('LUNE-BACKUP-1:', '')]) {
    await assert.rejects(attempt(changed), { message: 'bad-format' }, changed.slice(0, 20));
  }
  for (const changed of [swap(100), swap(40)]) await assert.rejects(attempt(changed), { message: 'bad-passphrase' });
  for (const cut of [1, 2, 3, 4, 8, 100]) {
    await assert.rejects(attempt(text.slice(0, -cut)), (e) => ['bad-format', 'bad-passphrase'].includes(e.message));
  }
  const share = await seal(KIND.SHARE, new TextEncoder().encode('{}'), PASS);
  await assert.rejects(attempt(`LUNE-BACKUP-1:${toBase64Url(share)}`), { message: 'bad-format' });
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
