// Encrypted storage at rest (docs/contracts/CRYPTO.md, section 3).
// A random data key encrypts the data; the "key slot" protects that data key. Only the key
// slot section below knows that a PIN exists.
import { ITERATIONS, IV_BYTES, SALT_BYTES, TAG_BYTES, deriveKey, iterationsAllowed, randomBytes } from './kdf.js';

const DB = 'lune';
const STORE = 'kv';
const VAULT = 'vault';
const ATTEMPTS = 'attempts';

const utf8 = new TextEncoder();
const gcm = (iv, aad) => ({
  name: 'AES-GCM',
  iv,
  additionalData: utf8.encode(aad),
  tagLength: TAG_BYTES * 8,
});
const isBytes = (x, length) => x instanceof Uint8Array && x.length === length;

// ---------- IndexedDB ----------

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Runs `body(store, done, fail)` in one transaction. Resolves with the value given to `done`
 * once the transaction is committed; `fail(error)` rolls everything back.
 */
async function transact(mode, body) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode, { durability: 'strict' });
      let result;
      let failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error);
      body(
        tx.objectStore(STORE),
        (value) => { result = value; },
        (error) => { failure = error; tx.abort(); },
      );
    });
  } finally {
    db.close();
  }
}

const read = (key) =>
  transact('readonly', (store, done) => {
    const req = store.get(key);
    req.onsuccess = () => done(req.result);
  });

/**
 * Replaces part of the vault record, only if it is still the one described by `base`.
 * Comparing the data IV as well as `rev` catches a vault wiped and created again elsewhere,
 * whose `rev` may happen to be the same.
 */
const replace = (base, changes) =>
  transact('readwrite', (store, done, fail) => {
    const req = store.get(VAULT);
    req.onsuccess = () => {
      const current = req.result;
      if (current?.rev !== base.rev || String(current.data?.iv) !== String(base.iv)) {
        fail(new Error('conflict'));
        return;
      }
      const next = { ...current, ...changes, rev: current.rev + 1 };
      store.put(next, VAULT);
      done({ rev: next.rev, iv: next.data.iv });
    };
  });

function isWellFormed(record) {
  return (
    record?.v === 1 &&
    Number.isSafeInteger(record.rev) &&
    isSlot(record.slot) &&
    isBytes(record.data?.iv, IV_BYTES) &&
    record.data.ct instanceof Uint8Array
  );
}

// ---------- Key slot (the only part that knows about the PIN) ----------

const SLOT_AAD = 'lune/vault/v1/slot';
const DEK_BYTES = 32;
const FREE_FAILURES = 4;
const FIRST_DELAY_S = 30;
const MAX_DELAY_S = 15 * 60;

const isPin = (pin) => typeof pin === 'string' && /^[0-9]{6}$/.test(pin);

function isSlot(slot) {
  return (
    slot?.type === 'pin' &&
    iterationsAllowed(slot.iterations) &&
    isBytes(slot.salt, SALT_BYTES) &&
    isBytes(slot.iv, IV_BYTES) &&
    isBytes(slot.wrapped, DEK_BYTES + TAG_BYTES)
  );
}

/** Encrypts an extractable data key under a PIN. Fresh salt and IV each time. */
async function sealSlot(pin, dek) {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(pin, salt, ITERATIONS, ['wrapKey']);
  const wrapped = new Uint8Array(await crypto.subtle.wrapKey('raw', dek, key, gcm(iv, SLOT_AAD)));
  return { type: 'pin', iterations: ITERATIONS, salt, iv, wrapped };
}

/** Recovers the data key. Extractable only for changePin, which has to wrap it again. */
async function openSlot(slot, pin, extractable = false) {
  const key = await deriveKey(pin, slot.salt, slot.iterations, ['unwrapKey']);
  try {
    return await crypto.subtle.unwrapKey('raw', slot.wrapped, key, gcm(slot.iv, SLOT_AAD), 'AES-GCM', extractable, [
      'encrypt',
      'decrypt',
    ]);
  } catch {
    throw new Error('bad-pin');
  }
}

/** Delay imposed after `count` consecutive failures: 0 up to 4, then 30 s doubling to 15 min. */
function delaySeconds(count) {
  if (count <= FREE_FAILURES) return 0;
  return Math.min(MAX_DELAY_S, FIRST_DELAY_S * 2 ** (count - FREE_FAILURES - 1));
}

/**
 * Reads the vault record and counts the attempt about to be made, in one transaction, so
 * that neither several windows nor closing the app gives free tries.
 */
async function beginAttempt() {
  const { record, retryInSeconds } = await transact('readwrite', (store, done) => {
    const getRecord = store.get(VAULT);
    const getAttempts = store.get(ATTEMPTS);
    getAttempts.onsuccess = () => { // requests complete in order: getRecord is ready
      const record = getRecord.result;
      if (!isWellFormed(record)) { // no PIN to check, so nothing to count
        done({ record });
        return;
      }
      const { count = 0, lastAt = 0 } = getAttempts.result ?? {};
      const now = Date.now();
      const delayMs = delaySeconds(count) * 1000;
      const clockWentBack = now < lastAt;
      const waitMs = clockWentBack ? delayMs : lastAt + delayMs - now;
      if (waitMs > 0) {
        // Restart from the new clock, or a large jump back would lock the vault for as long.
        if (clockWentBack) store.put({ count, lastAt: now }, ATTEMPTS);
        done({ retryInSeconds: Math.ceil(waitMs / 1000) });
        return;
      }
      store.put({ count: count + 1, lastAt: now }, ATTEMPTS);
      done({ record });
    };
  });
  if (retryInSeconds) throw Object.assign(new Error('too-many-attempts'), { retryInSeconds });
  if (!record) throw new Error('no-vault');
  // Written by a later version: intact, so it must never be presented as damaged.
  if (record.v !== 1) throw new Error('unsupported-version');
  if (!isWellFormed(record)) throw new Error('corrupt');
  return record;
}

/** Checks the PIN under throttling. Returns the vault record and the data key. */
async function attempt(pin, extractable) {
  if (!isPin(pin)) throw new Error('bad-pin');
  const record = await beginAttempt();
  const dek = await openSlot(record.slot, pin, extractable);
  await transact('readwrite', (store) => store.delete(ATTEMPTS));
  return { record, dek };
}

// ---------- Data ----------

const DATA_AAD = 'lune/vault/v1/data';

/** Serialised at once, so that a later change to the object by the caller has no effect. */
function serialise(data) {
  if (data === null || typeof data !== 'object') throw new Error('invalid-data');
  return utf8.encode(JSON.stringify(data));
}

async function sealData(dek, plaintext) {
  const iv = randomBytes(IV_BYTES);
  return { iv, ct: new Uint8Array(await crypto.subtle.encrypt(gcm(iv, DATA_AAD), dek, plaintext)) };
}

async function openData(dek, { iv, ct }) {
  try {
    const plaintext = await crypto.subtle.decrypt(gcm(iv, DATA_AAD), dek, ct);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
  } catch {
    throw new Error('corrupt'); // never the parser's message: it quotes the text
  }
}

// ---------- State and public interface ----------

// { dek, link } while unlocked.
let session = null;
// { base: { rev, iv } } identifies the record last read or written by this window. It holds no
// secret and survives lock(), so that a save requested before the lock still finds its base.
let link = null;
// Incremented by lock(), so that an unlock still running cannot undo it.
let locks = 0;

// Operations run one at a time: two quick saves in this window must not conflict.
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

const baseOf = (record) => ({ rev: record.rev, iv: record.data.iv });
const sameBase = (a, b) => a.rev === b.rev && String(a.iv) === String(b.iv);

/**
 * Opens the session on a record just read or created. If another window wrote it, the link is
 * a new one: a save requested before this reading keeps the old link and fails with 'conflict'.
 */
function openSession(dek, record) {
  const base = baseOf(record);
  if (!link || !sameBase(link.base, base)) link = { base };
  session = { dek, link };
}

/** True when a vault is present on this device, readable or not. */
export async function exists() {
  return enqueue(async () => (await read(VAULT)) !== undefined);
}

/** What unlocking requires. Version 1 has a single slot type. */
export async function lockKind() {
  return 'pin';
}

/** First launch. Leaves the vault unlocked. Never overwrites an existing vault ('conflict'). */
export async function create(pin, data) {
  if (!isPin(pin)) throw new Error('invalid-pin');
  const plaintext = serialise(data);
  const startedAt = locks;
  return enqueue(async () => {
    const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const slot = await sealSlot(pin, fresh);
    const dek = await openSlot(slot, pin); // the same key, non-extractable
    const record = { v: 1, rev: 1, slot, data: await sealData(dek, plaintext) };
    await transact('readwrite', (store, done, fail) => {
      const req = store.getKey(VAULT);
      req.onsuccess = () => {
        if (req.result !== undefined) {
          fail(new Error('conflict'));
          return;
        }
        store.put(record, VAULT);
        store.delete(ATTEMPTS);
      };
    });
    if (locks === startedAt) openSession(dek, record);
  });
}

/** Opens the vault and returns the data. */
export async function unlock(pin) {
  const startedAt = locks;
  return enqueue(async () => {
    const { record, dek } = await attempt(pin);
    const data = await openData(dek, record.data);
    if (locks !== startedAt) throw new Error('locked');
    openSession(dek, record);
    return data;
  });
}

export function isUnlocked() {
  return session !== null;
}

/** Forgets the key held in memory. A save already requested still completes. */
export function lock() {
  session = null;
  locks += 1;
}

/** Reads the data again, including what another window wrote. */
export async function load() {
  return enqueue(async () => {
    const current = session;
    if (!current) throw new Error('locked');
    const record = await read(VAULT);
    let data;
    try {
      if (!isWellFormed(record)) throw new Error('corrupt');
      data = await openData(current.dek, record.data);
    } catch {
      // Damaged, wiped or created again elsewhere: this key is of no use any more. The next
      // unlock tells which.
      session = null;
    }
    if (session !== current) throw new Error('locked');
    openSession(current.dek, record);
    return data;
  });
}

/** Encrypts and stores the whole document. */
export async function save(data) {
  const current = session;
  if (!current) throw new Error('locked');
  const plaintext = serialise(data);
  return enqueue(async () => {
    current.link.base = await replace(current.link.base, { data: await sealData(current.dek, plaintext) });
  });
}

/** Protects the data key with a new PIN. The data itself is not encrypted again. */
export async function changePin(oldPin, newPin) {
  if (!isPin(newPin)) throw new Error('invalid-pin');
  return enqueue(async () => {
    const { record, dek } = await attempt(oldPin, true);
    const base = baseOf(record);
    const written = await replace(base, { slot: await sealSlot(newPin, dek) });
    // If another window saved before this, the link stays behind and the next save conflicts.
    if (link && sameBase(link.base, base)) link.base = written;
  });
}

/** Deletes everything on this device. */
export async function wipe() {
  lock();
  return enqueue(async () => {
    await transact('readwrite', (store) => store.clear());
    // The records are gone. Another window may delay the removal of the empty database.
    await new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB);
      req.onsuccess = () => resolve();
      req.onblocked = () => resolve();
      req.onerror = () => reject(req.error);
    });
  });
}

/** Asks the browser not to evict the storage. */
export async function requestPersistence() {
  return (await navigator.storage?.persist?.()) ?? false;
}
