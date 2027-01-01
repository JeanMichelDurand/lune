import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, appendFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { updateSw } from '../../scripts/update-sw.mjs';

const APP = path.resolve(import.meta.dirname, '..', '..', 'app');

test('sw.js is out of date after any change, and one run is enough', (t) => {
  const app = mkdtempSync(path.join(os.tmpdir(), 'lune-'));
  t.after(() => rmSync(app, { recursive: true }));
  cpSync(APP, app, { recursive: true });
  const sw = path.join(app, 'sw.js');
  const version = () => /VERSION = '(\w+)'/.exec(readFileSync(sw, 'utf8'))[1];
  updateSw(app);
  const seen = new Set([version()]);

  const changes = {
    'a changed file': () => appendFileSync(path.join(app, 'js/fr.js'), '\n'),
    'a new file': () => writeFileSync(path.join(app, 'js/new.js'), ''),
    'a removed file': () => rmSync(path.join(app, 'js/new.js')),
    'a change in the code of sw.js': () => appendFileSync(sw, '// changed\n'),
  };
  for (const [name, change] of Object.entries(changes)) {
    change();
    assert.equal(updateSw(app, { check: true }), false, name);
    updateSw(app);
    assert.equal(updateSw(app, { check: true }), true, name);
    // Removing the new file gives back the version from before it was added.
    if (name === 'a removed file') assert.ok(seen.has(version()));
    else assert.ok(!seen.has(version()), name);
    seen.add(version());
  }

  symlinkSync('fr.js', path.join(app, 'js/link.js'));
  assert.throws(() => updateSw(app), /symbolic links/);
  rmSync(path.join(app, 'js/link.js'));

  // A merge conflict inside the generated block is solved by running the command.
  const clean = readFileSync(sw, 'utf8');
  writeFileSync(sw, clean.replace(/const VERSION = .*\n/, (l) => `<<<<<<< a\n${l}=======\n${l}>>>>>>> b\n`));
  updateSw(app);
  assert.equal(readFileSync(sw, 'utf8'), clean);
});
