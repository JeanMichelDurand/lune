import { test } from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { KIND, fromBase64Url, open, seal, toBase64Url } from '../../app/js/store/envelope.js';

// Invented secrets and contents.
const PASS = 'violon nuage tiroir falaise';
const TEXT = new TextEncoder().encode('{"exemple":"été"}');
const HEADER = 38;

// Independent implementation of docs/contracts/CRYPTO.md, section 1, with node:crypto only.
// `secret` is given already normalised.
function nodeSeal(kind, plaintext, secret, { iterations = 600000, version = 1, magic = 'LUNE' } = {}) {
  const header = Buffer.alloc(HEADER);
  header.write(magic, 0, 'ascii');
  header.writeUInt8(version, 4);
  header.writeUInt8(kind, 5);
  header.writeUInt32BE(iterations, 6);
  nodeCrypto.randomBytes(28).copy(header, 10);
  const key = nodeCrypto.pbkdf2Sync(Buffer.from(secret, 'utf8'), header.subarray(10, 26), iterations, 32, 'sha256');
  const cipher = nodeCrypto.createCipheriv('aes-256-gcm', key, header.subarray(26, 38));
  cipher.setAAD(header);
  return new Uint8Array(Buffer.concat([header, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]));
}
function nodeOpen(bytes, secret) {
  const buf = Buffer.from(bytes);
  const key = nodeCrypto.pbkdf2Sync(Buffer.from(secret, 'utf8'), buf.subarray(10, 26), buf.readUInt32BE(6), 32, 'sha256');
  const decipher = nodeCrypto.createDecipheriv('aes-256-gcm', key, buf.subarray(26, 38));
  decipher.setAAD(buf.subarray(0, HEADER));
  decipher.setAuthTag(buf.subarray(buf.length - 16));
  return new Uint8Array(Buffer.concat([decipher.update(buf.subarray(HEADER, buf.length - 16)), decipher.final()]));
}
const flip = (bytes, i) => {
  const copy = bytes.slice();
  copy[i] ^= 1;
  return copy;
};
const fails = (promise, code) =>
  assert.rejects(promise, (e) => {
    assert.equal(e.message, code);
    assert.equal(e.cause, undefined);
    return true;
  });

const sealed = await seal(KIND.BACKUP, TEXT, PASS);

test('round trip for both kinds, including an empty plaintext', async () => {
  assert.deepEqual(await open(KIND.BACKUP, sealed, PASS), TEXT);
  const empty = await seal(KIND.SHARE, new Uint8Array(0), PASS);
  assert.equal(empty.length, HEADER + 16);
  assert.deepEqual(await open(KIND.SHARE, empty, PASS), new Uint8Array(0));
});

test('the layout is the one in the contract', () => {
  assert.deepEqual([...sealed.subarray(0, 4)], [0x4c, 0x55, 0x4e, 0x45]);
  assert.equal(sealed[4], 1);
  assert.equal(sealed[5], 1);
  assert.deepEqual([...sealed.subarray(6, 10)], [0x00, 0x09, 0x27, 0xc0]); // 600 000, big-endian
  assert.equal(sealed.length, HEADER + TEXT.length + 16);
  assert.deepEqual(KIND, { BACKUP: 1, SHARE: 2 });
});

test('an independent implementation reads what the app writes, and the reverse', async () => {
  assert.deepEqual(nodeOpen(sealed, PASS), TEXT);
  assert.deepEqual(await open(KIND.SHARE, nodeSeal(2, TEXT, PASS), PASS), TEXT);
});

test('salt and IV are fresh every time', async () => {
  const other = await seal(KIND.BACKUP, TEXT, PASS);
  assert.notDeepEqual(other.slice(10, 26), sealed.slice(10, 26));
  assert.notDeepEqual(other.slice(26, 38), sealed.slice(26, 38));
  assert.notDeepEqual(other.slice(38), sealed.slice(38));
});

test('changing any byte is detected', async () => {
  await Promise.all(Array.from(sealed, (_, i) =>
    // The fixed fields and the top byte of the iteration count are refused before decrypting.
    fails(open(KIND.BACKUP, flip(sealed, i), PASS), i <= 6 ? 'bad-format' : 'bad-passphrase')));
});

test('the kind is checked before, and bound by, the authentication', async () => {
  await fails(open(KIND.SHARE, sealed, PASS), 'bad-format');
  const relabelled = sealed.slice();
  relabelled[5] = KIND.SHARE;
  await fails(open(KIND.SHARE, relabelled, PASS), 'bad-passphrase');
  for (const kind of [0, 3, '1', undefined]) {
    await fails(seal(kind, TEXT, PASS), 'bad-format');
    await fails(open(kind, sealed, PASS), 'bad-format');
  }
  await fails(open(3, nodeSeal(3, TEXT, PASS), PASS), 'bad-format'); // even when the file agrees
});

test('other versions, magics and iteration counts are refused', async () => {
  await fails(open(1, nodeSeal(1, TEXT, PASS, { version: 2 }), PASS), 'bad-format');
  await fails(open(1, nodeSeal(1, TEXT, PASS, { magic: 'LUNA' }), PASS), 'bad-format');
  for (const iterations of [1, 99_999, 2_000_001]) {
    await fails(open(1, nodeSeal(1, TEXT, PASS, { iterations }), PASS), 'bad-format');
  }
  const huge = sealed.slice();
  huge.fill(0xff, 6, 10);
  await fails(open(1, huge, PASS), 'bad-format');
  for (const iterations of [100_000, 2_000_000]) {
    assert.deepEqual(await open(1, nodeSeal(1, TEXT, PASS, { iterations }), PASS), TEXT);
  }
});

test('truncated, extended or foreign input is refused', async () => {
  for (const length of [0, 3, 37, 38, 53]) await fails(open(1, sealed.slice(0, length), PASS), 'bad-format');
  await fails(open(1, sealed.slice(0, -1), PASS), 'bad-passphrase');
  await fails(open(1, new Uint8Array([...sealed, 0]), PASS), 'bad-passphrase');
  for (const input of [null, undefined, 'LUNE', [...sealed], sealed.buffer]) {
    await fails(open(1, input, PASS), 'bad-format');
  }
});

test('a view into a larger buffer is read from its own offset', async () => {
  const larger = new Uint8Array(sealed.length + 20);
  larger.set(sealed, 7);
  assert.deepEqual(await open(1, larger.subarray(7, 7 + sealed.length), PASS), TEXT);
});

test('a wrong passphrase gives bad-passphrase only', async () => {
  for (const wrong of ['violon nuage tiroir falaises', 'Violon nuage tiroir falaise', '']) {
    await fails(open(1, sealed, wrong), 'bad-passphrase');
  }
});

test('the passphrase is normalised: NFKC, then trimmed', async () => {
  const composed = 'forêt étoilée où flâne Noël'.normalize('NFC');
  const decomposed = composed.normalize('NFD');
  assert.notEqual(composed, decomposed);
  const bytes = await seal(1, TEXT, `  ${decomposed}\n`);
  assert.deepEqual(nodeOpen(bytes, composed), TEXT);
  assert.deepEqual(await open(1, bytes, `\u00a0${composed}\t`), TEXT);
  // Compatibility forms (ligature, non-breaking space) are NFKC, not only NFC.
  const ligature = await seal(1, TEXT, 'e\ufb03cace\u00a0et s\u00fbr');
  assert.deepEqual(nodeOpen(ligature, 'efficace et s\u00fbr'), TEXT);
  // White space inside and letter case do matter.
  await fails(open(1, bytes, composed.replace(' ', '  ')), 'bad-passphrase');
  await fails(open(1, bytes, composed.replace('ê', 'e')), 'bad-passphrase');
});

test('seal refuses fewer than 12 code points after normalisation, open does not check', async () => {
  const weak = [
    '', 'abcdefghijk', '  abcdefghijk  ',
    'e\u0301'.repeat(11), // 22 code points typed, 11 once composed
    '\u{1F319}'.repeat(11), // 22 UTF-16 units, 11 code points
  ];
  for (const passphrase of weak) await fails(seal(1, TEXT, passphrase), 'weak-passphrase');
  for (const passphrase of ['abcdefghijkl', '\u{1F319}'.repeat(12), '\ufb03abcdefghi']) {
    assert.deepEqual(await open(1, await seal(1, TEXT, passphrase), passphrase), TEXT);
  }
  assert.deepEqual(await open(1, nodeSeal(1, TEXT, 'court'), 'court'), TEXT);
});

test('base64url matches Node, and is strict when decoding', () => {
  for (let length = 0; length < 70; length += 1) {
    const bytes = new Uint8Array(nodeCrypto.randomBytes(length));
    const text = toBase64Url(bytes);
    assert.equal(text, Buffer.from(bytes).toString('base64url'));
    assert.deepEqual(fromBase64Url(text), bytes);
  }
  assert.equal(toBase64Url(new Uint8Array([0xfb, 0xff])), '-_8');
  for (const bad of ['A', 'AA==', 'A+/A', 'AA A', 'AAA\n', 'é', 'AB', '-_9', null, undefined, 12]) {
    assert.throws(() => fromBase64Url(bad), { message: 'bad-format' });
  }
});
