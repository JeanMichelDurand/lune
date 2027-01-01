import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportBackup, importBackup } from '../../app/js/store/backup.js';
import { KIND, open, seal } from '../../app/js/store/envelope.js';
import { today } from '../../app/js/core/dates.js';

const PASS = 'lanterne océan brioche sentier'; // invented
const DATA = {
  schema: 1,
  periods: [{ start: '2026-01-05', end: '2026-01-09' }, { start: '2026-02-02', end: null }],
  meta: { lastAction: null, lastBackupOn: null, lastShareOn: null },
};

test('export then import gives the same document', async () => {
  const before = today();
  const { filename, bytes } = await exportBackup(DATA, PASS);
  assert.ok([`lune-${before}.lune`, `lune-${today()}.lune`].includes(filename));
  assert.match(filename, /^lune-\d{4}-\d{2}-\d{2}\.lune$/);
  assert.ok(bytes instanceof Uint8Array);
  assert.doesNotMatch(Buffer.from(bytes).toString('latin1'), /2026|periods|schema/);
  assert.deepEqual(await importBackup(bytes, PASS), DATA);
  assert.equal(new TextDecoder().decode(await open(KIND.BACKUP, bytes, PASS)), JSON.stringify(DATA));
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
