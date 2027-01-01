import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { VERSION } from '../../app/js/version.js';

test('the version shown in the app is the one of the package', async () => {
  const json = async (name) => JSON.parse(await readFile(new URL(`../../${name}`, import.meta.url)));
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal((await json('package.json')).version, VERSION);
  const lock = await json('package-lock.json');
  assert.deepEqual([lock.version, lock.packages[''].version], [VERSION, VERSION]);
});
