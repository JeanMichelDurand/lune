// The privacy lint must fail on planted violations, and pass on what merely looks like one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '..', '..');

/** Lints a copy of the app where js/planted.js holds `code`. */
function lint(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lune-'));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const name of ['app', 'scripts']) cpSync(path.join(REPO, name), path.join(dir, name), { recursive: true });
  return (code) => {
    writeFileSync(path.join(dir, 'app/js/planted.js'), code);
    const { status, stderr } = spawnSync(process.execPath, [path.join(dir, 'scripts/check-static.mjs')], { encoding: 'utf8' });
    return { status, stderr };
  };
}

test('planted violations fail the lint', (t) => {
  const run = lint(t);
  assert.equal(run('').status, 0);
  for (const code of [
    "navigation.navigate('x')", "navigation['navigate']('x')", "const n = 1;\nopen('x')", "if (x) open ('x')", "self.open('x')", "top.open('x')",
    "import { open as unseal } from './store/envelope.js';\nopen('x')",
    "h('a', { class: 'x', href: where }, 'text')", "h('a', { href })", "h('a', { href: `x${y}` })", "h('a', { href: 'x' + y })",
    "h(\n  'link',\n  { rel: 'x',\n    'href': where })", "h('meta', { content: text })", 'h("iframe", { src: f(x) })', "h('script', { src: where })",
    "h('a', props)", "h('a', { ...props })", "h('a', { [name]: where })",
  ]) {
    const { status, stderr } = run(code);
    assert.equal(status, 1, code);
    assert.match(stderr, /planted\.js:\d+: (navigation|window\.open|computed access to a global|address built at runtime)/, code);
  }
});

test('the lint accepts code that merely looks like a violation', (t) => {
  const run = lint(t);
  for (const code of [
    "import { KIND, open } from './store/envelope.js';\nopen(KIND.BACKUP, x, y)", "const open = new Set();\nopen.add(1)", "cache.open('x')", "reopen('x')",
    "h('a', { class: look }, text)", "h('a', null, content)", "h('article', { href })", "h('link', { rel: 'icon', href: 'icons/x.png' })",
  ]) assert.equal(run(code).status, 0, `${code}\n${run(code).stderr}`);
});

test('every secret field keeps Chrome from offering to save it', () => {
  const ui = path.join(REPO, 'app/js/ui');
  const fields = readdirSync(ui).flatMap((name) =>
    readFileSync(path.join(ui, name), 'utf8').split('\n').filter((line) => line.includes("type: 'password'")));
  assert.equal(fields.length, 3);
  for (const field of fields) assert.match(field, /autocomplete: 'one-time-code'/);
});
