// Writes the list of the app's files, their hashes and the version into app/sw.js.
//   npm run update-sw                     after any change in app/, or after a merge
//   node scripts/update-sw.mjs --check    fails when sw.js is out of date (npm run check)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const BLOCK = /(\/\/ <generated>[^\n]*\n)[\s\S]*?(\/\/ <\/generated>)/;

/** Every file of `app` except sw.js and hidden files, which are not published. */
function appFiles(app) {
  const entries = readdirSync(app, { recursive: true, withFileTypes: true });
  const link = entries.find((entry) => entry.isSymbolicLink());
  if (link) throw new Error(`app/: symbolic links are not allowed (${link.name})`);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(app, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .filter((name) => name !== 'sw.js' && !name.split('/').some((part) => part.startsWith('.')))
    .sort();
}

/** The text sw.js should have. The version also covers the code of sw.js itself. */
export function expectedSw(app = APP) {
  const sw = readFileSync(path.join(app, 'sw.js'), 'utf8');
  if (!BLOCK.test(sw)) throw new Error('app/sw.js: the <generated> block is missing');
  const files = appFiles(app).map((name) =>
    `  '${name}': 'sha256-${createHash('sha256').update(readFileSync(path.join(app, name))).digest('base64')}',\n`).join('');
  const version = createHash('sha256').update(sw.replace(BLOCK, '')).update(files).digest('hex').slice(0, 16);
  return sw.replace(BLOCK, (_, open, close) =>
    `${open}const VERSION = '${version}';\nconst FILES = {\n${files}};\n${close}`);
}

/** Brings sw.js up to date. Returns true when it was already. */
export function updateSw(app = APP, { check = false } = {}) {
  const file = path.join(app, 'sw.js');
  const expected = expectedSw(app);
  const same = readFileSync(file, 'utf8') === expected;
  if (!same && !check) writeFileSync(file, expected);
  return same;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const same = updateSw(APP, { check });
  if (check && !same) {
    console.error('app/sw.js is out of date: run `npm run update-sw` and commit app/sw.js.');
    process.exit(1);
  }
  console.log(same ? 'app/sw.js is up to date.' : 'app/sw.js updated.');
}
