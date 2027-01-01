// The vault in real Chromium: WebCrypto, IndexedDB and the page's own CSP.
// All PINs and dates are invented.
import { test } from './test.js';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { addDays } from '../../app/js/core/dates.js';
import { openApp } from './helpers.js';

const T0 = Date.parse('2027-01-10T09:00:00+01:00');
const PIN = '482915';
const OTHER_PIN = '730264';
const WRONG = '111111';
const dataWith = (...starts) => ({
  schema: 1,
  periods: starts.map((start) => ({ start, end: null })),
  meta: { lastAction: null, lastBackupOn: null, lastShareOn: null },
});
const A = dataWith('2026-01-05');
const B = dataWith('2026-01-05', '2026-02-02');
const C = dataWith('2026-01-05', '2026-02-02', '2026-03-02');

/** Opens the app without its interface, so that only the test drives the vault. */
async function withApp(body) {
  const app = await openApp({ now: new Date(T0), serviceWorkers: 'block' }); // main.js is replaced below
  try {
    await app.context.route('**/js/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
    await app.page.goto(app.url);
    const secondPage = async () => {
      const page = await app.context.newPage();
      await page.goto(app.url);
      return page;
    };
    await body({ app, page: app.page, secondPage, setNow: (ms) => app.page.clock.setFixedTime(new Date(ms)) });
    assert.deepEqual(app.consoleErrors, []);
  } finally {
    await app.close();
  }
}

/** Calls one vault function. Returns its value, or { error, retryInSeconds? }. */
const call = (page, name, ...args) =>
  page.evaluate(
    async ([fn, params]) => {
      const vault = await import('./js/store/vault.js');
      try {
        return await vault[fn](...params);
      } catch (e) {
        return 'retryInSeconds' in e ? { error: e.message, retryInSeconds: e.retryInSeconds } : { error: e.message };
      }
    },
    [name, args],
  );

/**
 * Returns the raw records, after an optional edit of the vault one: 'path:3' flips a bit of
 * byte 3, 'path:=json' sets a value, 'path:delete' removes a field.
 */
const raw = (page, edit = '') =>
  page.evaluate(async (source) => {
    const wait = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
    const db = await wait(indexedDB.open('lune', 1));
    const store = db.transaction('kv', 'readwrite').objectStore('kv');
    const vault = await wait(store.get('vault'));
    const attempts = await wait(store.get('attempts'));
    const [path, index] = source ? source.split(':') : [];
    if (path) {
      const keys = path.split('.');
      const last = keys.pop();
      const parent = keys.reduce((o, k) => o[k], vault);
      if (index === 'delete') delete parent[last];
      else if (index.startsWith('=')) parent[last] = JSON.parse(index.slice(1));
      else parent[last][Number(index)] ^= 1;
      await wait(store.put(vault, 'vault'));
    }
    const plain = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (v instanceof Uint8Array ? [...v] : v)));
    const keys = await wait(store.getAllKeys());
    db.close();
    return { keys, vault: plain(vault), attempts: plain(attempts) };
  }, edit);

// Independent reading of the record with node:crypto, from docs/contracts/CRYPTO.md alone.
const DATA_AAD = 'lune/vault/v1/data';
function nodeDecrypt(key, iv, aad, bytes) {
  const buf = Buffer.from(bytes);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv)).setAAD(Buffer.from(aad));
  decipher.setAuthTag(buf.subarray(-16));
  return Buffer.concat([decipher.update(buf.subarray(0, -16)), decipher.final()]);
}
const nodeDek = ({ slot }) =>
  nodeDecrypt(pbkdf2Sync(PIN, Buffer.from(slot.salt), 600000, 32, 'sha256'), slot.iv, 'lune/vault/v1/slot', slot.wrapped);

test('create, save, load, lock and unlock', () => withApp(async ({ page }) => {
  assert.equal(await call(page, 'exists'), false);
  assert.equal(await call(page, 'lockKind'), 'pin');
  assert.equal(await call(page, 'isUnlocked'), false);
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'no-vault' });
  assert.deepEqual(await call(page, 'changePin', PIN, OTHER_PIN), { error: 'no-vault' });
  for (const bad of ['12345', '1234567', '12345a', '١٢٣٤٥٦', '123456\n', '', null, 123456]) {
    assert.deepEqual(await call(page, 'create', bad, A), { error: 'invalid-pin' });
  }
  assert.equal(await call(page, 'exists'), false);

  await call(page, 'create', PIN, A);
  assert.equal(await call(page, 'exists'), true);
  assert.equal(await call(page, 'isUnlocked'), true);
  assert.deepEqual(await call(page, 'load'), A);
  await call(page, 'save', B);
  assert.deepEqual(await call(page, 'load'), B);
  assert.deepEqual(await call(page, 'save', undefined), { error: 'invalid-data' });

  await call(page, 'lock');
  assert.equal(await call(page, 'isUnlocked'), false);
  assert.deepEqual(await call(page, 'load'), { error: 'locked' });
  assert.deepEqual(await call(page, 'save', C), { error: 'locked' });
  assert.deepEqual(await call(page, 'unlock', WRONG), { error: 'bad-pin' });
  assert.equal(await call(page, 'isUnlocked'), false);
  assert.deepEqual(await call(page, 'unlock', PIN), B);

  await page.reload(); // cold start: locked, data still there
  assert.equal(await call(page, 'isUnlocked'), false);
  assert.deepEqual(await call(page, 'unlock', PIN), B);
  assert.deepEqual(await call(page, 'create', OTHER_PIN, A), { error: 'conflict' });
  assert.deepEqual(await call(page, 'load'), B);
  assert.equal(typeof (await call(page, 'requestPersistence')), 'boolean');
}));

test('record layout, and fresh IVs at every write', () => withApp(async ({ page }) => {
  await call(page, 'create', PIN, A);
  const first = (await raw(page)).vault;
  assert.deepEqual(Object.keys(first).sort(), ['data', 'rev', 'slot', 'v']);
  assert.deepEqual(Object.keys(first.slot).sort(), ['iterations', 'iv', 'salt', 'type', 'wrapped']);
  assert.deepEqual(Object.keys(first.data).sort(), ['ct', 'iv']);
  assert.equal(first.v, 1);
  assert.equal(first.rev, 1);
  assert.equal(first.slot.type, 'pin');
  assert.equal(first.slot.iterations, 600000);
  assert.equal(first.slot.salt.length, 16);
  assert.equal(first.slot.iv.length, 12);
  assert.equal(first.slot.wrapped.length, 48);
  assert.equal(first.data.iv.length, 12);

  await call(page, 'save', A); // same content
  const second = (await raw(page)).vault;
  assert.equal(second.rev, 2);
  assert.notDeepEqual(second.data.iv, first.data.iv);
  assert.notDeepEqual(second.data.ct, first.data.ct);
  assert.deepEqual(second.slot, first.slot);

  await call(page, 'changePin', PIN, PIN);
  const third = (await raw(page)).vault;
  assert.equal(third.rev, 3);
  assert.deepEqual(third.data, second.data); // not encrypted again
  for (const field of ['salt', 'iv', 'wrapped']) assert.notDeepEqual(third.slot[field], second.slot[field]);
}));

test('the stored record can be read from the contract alone', () => withApp(async ({ page }) => {
  await call(page, 'create', PIN, B);
  const { vault } = await raw(page);
  assert.equal(nodeDecrypt(nodeDek(vault), vault.data.iv, DATA_AAD, vault.data.ct).toString(), JSON.stringify(B).padEnd(4096, ' '));
}));

test('the size of the record does not tell how many periods it holds', () => withApp(async ({ page }) => {
  const periods = (n) => Array.from({ length: n }, (_, i) => ({ start: addDays('2022-01-03', 28 * i), end: addDays('2022-01-07', 28 * i) }));
  const size = async () => (await raw(page)).vault.data.ct.length;
  await call(page, 'create', PIN, { ...A, periods: periods(1) });
  assert.equal(await size(), 4096 + 16);
  await call(page, 'save', { ...A, periods: periods(60) });
  assert.equal(await size(), 4096 + 16);
  assert.deepEqual(await call(page, 'load'), { ...A, periods: periods(60) });
}));

test('a vault written before padding opens, and is padded at the next save', () => withApp(async ({ page }) => {
  await call(page, 'create', PIN, A);
  await call(page, 'lock');
  // The record as the earlier version wrote it: the same key, the JSON without padding.
  const dek = nodeDek((await raw(page)).vault);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', dek, iv).setAAD(Buffer.from(DATA_AAD));
  const ct = Buffer.concat([cipher.update(JSON.stringify(B)), cipher.final(), cipher.getAuthTag()]);
  await page.evaluate(async (data) => {
    const wait = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
    const db = await wait(indexedDB.open('lune', 1));
    const store = db.transaction('kv', 'readwrite').objectStore('kv');
    const vault = await wait(store.get('vault'));
    await wait(store.put({ ...vault, data: { iv: new Uint8Array(data.iv), ct: new Uint8Array(data.ct) } }, 'vault'));
    db.close();
  }, { iv: [...iv], ct: [...ct] });
  assert.equal((await raw(page)).vault.data.ct.length, JSON.stringify(B).length + 16);

  assert.deepEqual(await call(page, 'unlock', PIN), B);
  assert.deepEqual(await call(page, 'load'), B);
  await call(page, 'save', B);
  const { vault } = await raw(page);
  assert.equal(nodeDecrypt(dek, vault.data.iv, DATA_AAD, vault.data.ct).toString(), JSON.stringify(B).padEnd(4096, ' '));
  assert.deepEqual(await call(page, 'load'), B);
}));

test('wrong PINs are slowed down, and a success resets the count', () => withApp(async ({ page, setNow }) => {
  await call(page, 'create', PIN, A);
  await call(page, 'lock');
  // A PIN of the wrong shape cannot be right and is not counted.
  assert.deepEqual(await call(page, 'unlock', '12'), { error: 'bad-pin' });
  assert.deepEqual(await call(page, 'changePin', '12', OTHER_PIN), { error: 'bad-pin' });
  assert.equal((await raw(page)).attempts, null);

  let now = T0;
  for (let i = 1; i <= 5; i += 1) assert.deepEqual(await call(page, 'unlock', WRONG), { error: 'bad-pin' });
  assert.deepEqual((await raw(page)).attempts, { count: 5, lastAt: now });

  for (const delay of [30, 60, 120, 240, 480, 900, 900]) {
    // Even the right PIN is refused during the delay, for changePin too, and it is not counted.
    assert.deepEqual(await call(page, 'unlock', PIN), { error: 'too-many-attempts', retryInSeconds: delay });
    assert.deepEqual(await call(page, 'changePin', PIN, OTHER_PIN), { error: 'too-many-attempts', retryInSeconds: delay });
    await setNow(now + delay * 1000 - 1);
    assert.deepEqual(await call(page, 'unlock', PIN), { error: 'too-many-attempts', retryInSeconds: 1 });
    now += delay * 1000;
    await setNow(now);
    assert.deepEqual(await call(page, 'unlock', WRONG), { error: 'bad-pin' });
  }

  await page.reload(); // closing the app does not help
  assert.equal((await call(page, 'unlock', PIN)).error, 'too-many-attempts');
  await setNow(now + 900_000);
  assert.deepEqual(await call(page, 'unlock', PIN), A);
  assert.equal((await raw(page)).attempts, null);
  for (let i = 1; i <= 5; i += 1) assert.deepEqual(await call(page, 'unlock', WRONG), { error: 'bad-pin' });
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'too-many-attempts', retryInSeconds: 30 });
}));

test('attempts made at the same time are all counted', () => withApp(async ({ page, secondPage }) => {
  await call(page, 'create', PIN, A);
  await call(page, 'lock');
  const other = await secondPage();
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => call(i % 2 ? page : other, 'unlock', WRONG)));
  assert.equal(results.filter((r) => r.error === 'bad-pin').length, 5);
  assert.equal(results.filter((r) => r.error === 'too-many-attempts').length, 3);
}));

test('a clock set back restarts the full delay, without locking for longer', () => withApp(async ({ page, setNow }) => {
  await call(page, 'create', PIN, A);
  await call(page, 'lock');
  for (let i = 1; i <= 5; i += 1) await call(page, 'unlock', WRONG);
  await setNow(T0 + 20_000);
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'too-many-attempts', retryInSeconds: 10 });
  const earlier = T0 - 365 * 86_400_000;
  await setNow(earlier);
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'too-many-attempts', retryInSeconds: 30 });
  await setNow(earlier + 29_000);
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'too-many-attempts', retryInSeconds: 1 });
  await setNow(earlier + 30_000);
  assert.deepEqual(await call(page, 'unlock', PIN), A);
}));

test('changePin', () => withApp(async ({ page }) => {
  await call(page, 'create', PIN, A);
  assert.deepEqual(await call(page, 'changePin', WRONG, OTHER_PIN), { error: 'bad-pin' });
  assert.equal((await raw(page)).attempts.count, 1); // counted like an unlock
  assert.deepEqual(await call(page, 'changePin', PIN, '12'), { error: 'invalid-pin' });
  assert.equal(await call(page, 'changePin', PIN, OTHER_PIN), undefined);
  assert.equal((await raw(page)).attempts, null);
  assert.equal(await call(page, 'save', B), undefined); // still unlocked, no conflict with itself
  await call(page, 'lock');
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'bad-pin' });
  assert.deepEqual(await call(page, 'unlock', OTHER_PIN), B);
}));

test('two windows: a stale write is refused, then works after a reload of the data', () => withApp(async ({ page, secondPage }) => {
  await call(page, 'create', PIN, A);
  const other = await secondPage();
  assert.deepEqual(await call(other, 'unlock', PIN), A);

  await call(page, 'save', B);
  assert.deepEqual(await call(other, 'save', C), { error: 'conflict' });
  assert.deepEqual(await call(other, 'save', C), { error: 'conflict' });
  assert.deepEqual(await call(other, 'load'), B);
  assert.equal(await call(other, 'save', C), undefined);
  assert.deepEqual(await call(page, 'load'), C);

  // A PIN changed elsewhere is a write too. The open window keeps working after a load.
  assert.equal(await call(other, 'changePin', PIN, OTHER_PIN), undefined);
  assert.deepEqual(await call(page, 'save', A), { error: 'conflict' });
  assert.deepEqual(await call(page, 'load'), C);
  assert.equal(await call(page, 'save', A), undefined);

  // `other` has not seen that save: changing the PIN from it must not hide the conflict.
  assert.equal(await call(other, 'changePin', OTHER_PIN, PIN), undefined);
  assert.deepEqual(await call(other, 'save', C), { error: 'conflict' });
  assert.deepEqual(await call(other, 'load'), A);
}));

test('a write during changePin makes it fail without changing the PIN', () => withApp(async ({ page, secondPage }) => {
  await call(page, 'create', PIN, A);
  const other = await secondPage();
  const changing = call(other, 'changePin', PIN, OTHER_PIN);
  // Wait until the attempt is recorded (the record has been read), then write before the end.
  await page.evaluate(async () => {
    const wait = (req) => new Promise((ok) => { req.onsuccess = () => ok(req.result); });
    const db = await wait(indexedDB.open('lune', 1));
    while (!(await wait(db.transaction('kv').objectStore('kv').get('attempts'))));
    db.close();
    await (await import('./js/store/vault.js')).save({ schema: 1, periods: [] });
  });
  assert.deepEqual(await changing, { error: 'conflict' });
  await call(page, 'lock');
  assert.deepEqual(await call(page, 'unlock', PIN), { schema: 1, periods: [] });
}));

test('a vault wiped and created again elsewhere is never overwritten', () => withApp(async ({ page, secondPage }) => {
  await call(page, 'create', PIN, A);
  const other = await secondPage();
  await call(other, 'wipe');
  assert.deepEqual(await call(page, 'save', B), { error: 'conflict' });
  await call(other, 'create', OTHER_PIN, C); // rev is 1 again, as in the first window
  assert.deepEqual(await call(page, 'save', B), { error: 'conflict' });
  assert.deepEqual(await call(page, 'load'), { error: 'locked' });
  assert.equal(await call(page, 'isUnlocked'), false);
  assert.deepEqual(await call(page, 'unlock', OTHER_PIN), C);
}));

test('calls in quick succession', () => withApp(async ({ page }) => {
  await call(page, 'create', PIN, A);
  const result = await page.evaluate(async ([pin, b, c]) => {
    const vault = await import('./js/store/vault.js');
    const code = (p) => p.then(() => 'ok', (e) => e.message);
    const out = {};
    // Two saves do not conflict with each other, and the object may change afterwards.
    const mutable = structuredClone(c);
    const saves = [code(vault.save(b)), code(vault.save(mutable))];
    mutable.periods.length = 0;
    out.saves = await Promise.all(saves);
    out.loaded = await vault.load();
    // A save requested just before the lock is not lost.
    const last = code(vault.save(b));
    vault.lock();
    out.last = await last;
    // A lock during an unlock wins.
    const unlocking = code(vault.unlock(pin));
    vault.lock();
    out.unlocking = await unlocking;
    out.unlocked = vault.isUnlocked();
    out.final = await vault.unlock(pin);
    return out;
  }, [PIN, B, C]);
  assert.deepEqual(result, {
    saves: ['ok', 'ok'], loaded: C, last: 'ok', unlocking: 'locked', unlocked: false, final: B,
  });
}));

test('a save requested after changePin and before the lock is kept', () => withApp(async ({ page }) => {
  await call(page, 'create', PIN, A);
  const result = await page.evaluate(async ([pin, other, a, b, c]) => {
    const vault = await import('./js/store/vault.js');
    const code = (p) => p.then(() => 'ok', (e) => e.message);
    const first = [code(vault.save(b)), code(vault.changePin(pin, other)), code(vault.save(c))];
    vault.lock();
    const out = { first: await Promise.all(first), unlocked: vault.isUnlocked() };
    out.stored = await vault.unlock(other);
    // The same with a second unlock and a reload in between, which change nothing.
    const second = [vault.unlock(other), vault.load(), vault.save(b), vault.changePin(other, pin), vault.save(a)].map(code);
    vault.lock();
    out.second = await Promise.all(second);
    out.final = await vault.unlock(pin);
    return out;
  }, [PIN, OTHER_PIN, A, B, C]);
  assert.deepEqual(result, {
    first: ['ok', 'ok', 'ok'], unlocked: false, stored: C,
    second: ['locked', 'locked', 'ok', 'ok', 'ok'], final: A,
  });
}));

/** Requests several calls without waiting in between. Returns 'ok' or the error code of each. */
const together = (page, ...calls) =>
  page.evaluate(async (list) => {
    const vault = await import('./js/store/vault.js');
    return Promise.all(list.map(([fn, ...args]) => vault[fn](...args).then(() => 'ok', (e) => e.message)));
  }, calls);

test('a stale save requested with the unlock of a recreated vault is refused', () => withApp(async ({ page, secondPage }) => {
  await call(page, 'create', PIN, A);
  const other = await secondPage();
  await call(other, 'wipe');
  await call(other, 'create', OTHER_PIN, C); // rev is 1 again: only the IV differs
  // The save is asked for while the old vault is still the open one, before and after the unlock.
  assert.deepEqual(await together(page, ['save', B], ['unlock', OTHER_PIN], ['save', B]), ['conflict', 'ok', 'conflict']);
  assert.deepEqual(await call(page, 'load'), C);
  assert.deepEqual(await call(other, 'load'), C);
  assert.equal(await call(page, 'save', A), undefined); // the new session is not stale
  await call(page, 'lock');
  assert.deepEqual(await call(page, 'unlock', OTHER_PIN), A);
}));

test('a stale save requested with a reload is refused', () => withApp(async ({ page, secondPage }) => {
  await call(page, 'create', PIN, A);
  const other = await secondPage();
  await call(other, 'unlock', PIN);
  await call(other, 'save', B);
  assert.deepEqual(await together(page, ['load'], ['save', C]), ['ok', 'conflict']);
  assert.deepEqual(await call(page, 'load'), B);
  assert.equal(await call(page, 'save', C), undefined);
  assert.deepEqual(await call(other, 'load'), C);
}));

test('keys are not extractable and never exported', () => withApp(async ({ page }) => {
  // Records every key WebCrypto returns to the app or receives from it.
  await page.evaluate(() => {
    window.log = [];
    const describe = (x) => ({ extractable: x.extractable, usages: [...x.usages].sort().join() });
    for (const name of ['importKey', 'generateKey', 'deriveKey', 'unwrapKey', 'wrapKey', 'exportKey', 'deriveBits', 'encrypt', 'decrypt']) {
      const original = SubtleCrypto.prototype[name];
      SubtleCrypto.prototype[name] = async function (...args) {
        const used = args.filter((x) => x instanceof CryptoKey).map(describe);
        const result = await original.apply(this, args);
        window.log.push({ name, used, made: result instanceof CryptoKey ? describe(result) : null });
        return result;
      };
    }
  });
  const during = async (...args) => {
    await page.evaluate(() => { window.log.length = 0; });
    const result = await call(page, ...args);
    assert.equal(result?.error, undefined);
    const log = await page.evaluate(() => window.log);
    for (const { name, used, made } of log) {
      assert.ok(!['exportKey', 'deriveBits'].includes(name), `${name} is never called`);
      if (['importKey', 'deriveKey'].includes(name)) assert.equal(made.extractable, false, name);
      // The data is only ever encrypted or decrypted with a key that cannot leave WebCrypto.
      if (['encrypt', 'decrypt'].includes(name)) assert.equal(used[0].extractable, false, name);
    }
    const unwrapped = log.filter((e) => e.name === 'unwrapKey').map((e) => e.made.extractable);
    return { names: log.map((e) => e.name), unwrapped };
  };
  const derive = ['importKey', 'deriveKey'];
  assert.deepEqual(await during('create', PIN, A), {
    names: ['generateKey', ...derive, 'wrapKey', ...derive, 'unwrapKey', 'encrypt'], unwrapped: [false],
  });
  assert.deepEqual(await during('save', B), { names: ['encrypt'], unwrapped: [] });
  await call(page, 'lock');
  assert.deepEqual(await during('unlock', PIN), { names: [...derive, 'unwrapKey', 'decrypt'], unwrapped: [false] });
  assert.deepEqual(await during('load'), { names: ['decrypt'], unwrapped: [] });
  // Only changePin needs an extractable copy, to wrap it again. The session does not keep it.
  assert.deepEqual(await during('changePin', PIN, OTHER_PIN), {
    names: [...derive, 'unwrapKey', ...derive, 'wrapKey'], unwrapped: [true],
  });
  assert.deepEqual(await during('save', C), { names: ['encrypt'], unwrapped: [] });
}));

test('a damaged record is reported, never returned', () => withApp(async ({ page }) => {
  const reset = async () => {
    await call(page, 'wipe');
    await call(page, 'create', PIN, A);
    await call(page, 'lock');
  };
  // The PIN is right, the data is not.
  for (const edit of ['data.ct:0', 'data.ct:-1', 'data.iv:3']) {
    await reset();
    const at = edit.endsWith(':-1') ? `data.ct:${(await raw(page)).vault.data.ct.length - 1}` : edit;
    await raw(page, at);
    assert.deepEqual(await call(page, 'unlock', PIN), { error: 'corrupt' }, edit);
    assert.equal(await call(page, 'isUnlocked'), false);
    assert.equal((await raw(page)).attempts, null, 'the right PIN is not counted as a failure');
    assert.equal(await call(page, 'exists'), true);
  }
  // A damaged slot cannot be told from a wrong PIN.
  for (const edit of ['slot.salt:0', 'slot.iv:0', 'slot.wrapped:0', 'slot.wrapped:47', 'slot.iterations:=600001']) {
    await reset();
    await raw(page, edit);
    assert.deepEqual(await call(page, 'unlock', PIN), { error: 'bad-pin' }, edit);
  }
  // A record of the wrong shape.
  for (const edit of ['slot.iterations:=1', 'slot.iterations:=600000000', 'slot.type:="autre"', 'data.iv:delete', 'slot:delete']) {
    await reset();
    await raw(page, edit);
    assert.deepEqual(await call(page, 'unlock', PIN), { error: 'corrupt' }, edit);
    assert.deepEqual(await call(page, 'changePin', PIN, OTHER_PIN), { error: 'corrupt' }, edit);
  }
  assert.equal((await raw(page)).attempts, null);
  // A later version is not damage. It is not counted as an attempt, and nothing is erased.
  await reset();
  const { vault: later } = await raw(page, 'v:=2');
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'unsupported-version' });
  assert.deepEqual(await call(page, 'changePin', PIN, OTHER_PIN), { error: 'unsupported-version' });
  assert.deepEqual(await call(page, 'create', PIN, B), { error: 'conflict' });
  assert.deepEqual(await raw(page), { keys: ['vault'], vault: later, attempts: null });
  // While unlocked: the vault locks itself, and the next unlock gives the reason.
  await call(page, 'wipe');
  await call(page, 'create', PIN, A);
  await raw(page, 'data.ct:0');
  assert.deepEqual(await call(page, 'load'), { error: 'locked' });
  assert.deepEqual(await call(page, 'unlock', PIN), { error: 'corrupt' });
}));

test('wipe removes everything', () => withApp(async ({ page, secondPage }) => {
  await call(page, 'create', PIN, A);
  await call(page, 'unlock', WRONG);
  await call(page, 'wipe');
  assert.equal(await call(page, 'isUnlocked'), false);
  assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
  assert.equal(await call(page, 'exists'), false);
  assert.deepEqual(await call(page, 'load'), { error: 'locked' });
  await call(page, 'create', OTHER_PIN, B);
  assert.equal((await raw(page)).attempts, null);

  // A window that keeps the database open must not leave the records behind.
  const other = await secondPage();
  await other.evaluate(() => new Promise((ok) => {
    const req = indexedDB.open('lune', 1);
    req.onsuccess = () => { window.kept = req.result; ok(); };
  }));
  await call(page, 'wipe');
  const left = await other.evaluate(() => new Promise((ok) => {
    const req = window.kept.transaction('kv').objectStore('kv').count();
    req.onsuccess = () => { ok(req.result); window.kept.close(); };
  }));
  assert.equal(left, 0);
  assert.equal(await call(page, 'exists'), false);
}));

test('nothing readable is stored on the device', () => withApp(async ({ app, page }) => {
  await call(page, 'create', PIN, C);
  await call(page, 'save', B);
  await call(page, 'unlock', WRONG);
  const { keys, vault, attempts } = await raw(page);
  assert.deepEqual(keys, ['attempts', 'vault']);
  assert.deepEqual(Object.keys(attempts).sort(), ['count', 'lastAt']);

  // Every string, number and byte array of the records, as text in two encodings.
  const seen = [];
  const collect = (x) => {
    if (Array.isArray(x)) seen.push(Buffer.from(x).toString('latin1'), Buffer.from(x).toString('utf16le'));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { seen.push(k); collect(v); }
    else seen.push(String(x));
  };
  collect(vault);
  collect(attempts);
  // The PIN's six digits must not be stored as raw digit values either.
  const digits = Buffer.from([...PIN].map(Number)).toString('latin1');
  for (const text of seen) {
    for (const secret of [PIN, WRONG, digits, '2026-', 'periods', 'schema', 'start', 'lastBackupOn']) {
      assert.ok(!text.includes(secret), `readable content: ${secret}`);
    }
  }

  const elsewhere = await page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map((d) => d.name),
    local: localStorage.length,
    session: sessionStorage.length,
    cookies: document.cookie,
    caches: await caches.keys(),
    url: window.location.search + window.location.hash,
  }));
  assert.deepEqual(elsewhere, { databases: ['lune'], local: 0, session: 0, cookies: '', caches: [], url: '' });
  assert.ok(app.requests.every((u) => !u.includes(PIN) && !u.includes('2026')));
}));
