// Reads one file out of a ZIP archive (docs/contracts/IMPORT.md). The archive is untrusted:
// every offset is checked before use and the output size is limited while it is produced.
// Errors carry a code only, never anything that comes from the file or the password.

export const MAX_INPUT = 10 * 1024 * 1024;
const MAX_OUTPUT = 20 * 1024 * 1024;
// Inflating multiplies a piece by up to about 1000, so the input is fed in small pieces.
const PIECE = 16 * 1024;

const END_SIGNATURE = 0x06054b50;
const END_SIZE = 22;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_LOCATOR_SIZE = 20;
const CENTRAL_SIGNATURE = 0x02014b50;
const CENTRAL_SIZE = 46;
const LOCAL_SIGNATURE = 0x04034b50;
const LOCAL_SIZE = 30;
const CRYPT_HEADER_SIZE = 12;

const FLAG_ENCRYPTED = 0x0001;
const FLAG_STREAMED = 0x0008;
const FLAGS_UNSUPPORTED = 0x2060; // patch data, strong encryption, masked headers
const STORED = 0;
const DEFLATED = 8;

const fail = (code) => { throw new Error(code); };

// ---------- CRC-32 ----------

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});
const crcStep = (crc, byte) => CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);

function crc32(bytes) {
  let crc = -1;
  for (let i = 0; i < bytes.length; i += 1) crc = crcStep(crc, bytes[i]);
  return ~crc >>> 0;
}

// ---------- ZipCrypto, for reading only ----------

/**
 * Returns a function that decrypts consecutive pieces. This legacy cipher is weak: it is here
 * because other apps use it in their exports, and must never protect Lune's own data.
 */
function zipCryptoDecoder(password) {
  let k0 = 0x12345678;
  let k1 = 0x23456789;
  let k2 = 0x34567890;
  const update = (byte) => {
    k0 = crcStep(k0, byte);
    k1 = (Math.imul(k1 + (k0 & 0xff), 0x08088405) + 1) | 0;
    k2 = crcStep(k2, k1 >>> 24);
  };
  new TextEncoder().encode(password).forEach(update);
  return (bytes) => bytes.map((byte) => {
    const t = (k2 & 0xffff) | 2;
    const plain = (byte ^ (Math.imul(t, t ^ 1) >>> 8)) & 0xff;
    update(plain);
    return plain;
  });
}

// ---------- Archive structure ----------

/** The end record, whose comment must reach exactly the end of the file. */
function findEnd(view) {
  const last = view.byteLength - END_SIZE;
  for (let pos = last; pos >= Math.max(0, last - 0xffff); pos -= 1) {
    if (view.getUint32(pos, true) !== END_SIGNATURE) continue;
    if (view.getUint16(pos + 20, true) !== last - pos) continue;
    const count = view.getUint16(pos + 10, true);
    const size = view.getUint32(pos + 12, true);
    const offset = view.getUint32(pos + 16, true);
    const locator = pos - ZIP64_LOCATOR_SIZE;
    if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff ||
        (locator >= 0 && view.getUint32(locator, true) === ZIP64_LOCATOR_SIGNATURE)) {
      fail('unsupported-zip');
    }
    if (offset + size > pos) continue; // a signature that happens to be inside the comment
    // An archive in several volumes.
    if (view.getUint16(pos + 4, true) !== 0 || view.getUint16(pos + 6, true) !== 0) fail('unsupported-zip');
    return { count, offset, limit: offset + size };
  }
  return fail('bad-zip');
}

/** The first entry with this base name, in whatever folder, as the central directory describes it. */
function findEntry(bytes, view, name) {
  const { count, offset, limit } = findEnd(view);
  let pos = offset;
  for (let i = 0; i < count; i += 1) {
    if (pos + CENTRAL_SIZE > limit || view.getUint32(pos, true) !== CENTRAL_SIGNATURE) fail('bad-zip');
    const nameEnd = pos + CENTRAL_SIZE + view.getUint16(pos + 28, true);
    const next = nameEnd + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
    if (next > limit) fail('bad-zip');
    const path = new TextDecoder().decode(bytes.subarray(pos + CENTRAL_SIZE, nameEnd));
    if (path.split(/[/\\]/).at(-1) === name) {
      return {
        flags: view.getUint16(pos + 8, true),
        method: view.getUint16(pos + 10, true),
        time: view.getUint16(pos + 12, true),
        crc: view.getUint32(pos + 16, true),
        packedSize: view.getUint32(pos + 20, true),
        size: view.getUint32(pos + 24, true),
        local: view.getUint32(pos + 42, true),
        limit: offset, // the entries end where the central directory starts
      };
    }
    pos = next;
  }
  return fail('entry-not-found');
}

/** The packed bytes of an entry, located through its local header. */
function packedBytes(bytes, view, { local, limit, packedSize }) {
  if (local + LOCAL_SIZE > limit || view.getUint32(local, true) !== LOCAL_SIGNATURE) fail('bad-zip');
  const start = local + LOCAL_SIZE + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  if (start + packedSize > limit) fail('bad-zip');
  return bytes.subarray(start, start + packedSize);
}

// ---------- Unpacking ----------

/** Unpacks to exactly `size` bytes, or returns null as soon as the data proves damaged. */
async function unpack(packed, { method, size, crc }, decrypt) {
  let pos = 0;
  const source = new ReadableStream({
    pull(controller) {
      if (pos >= packed.length) { controller.close(); return; }
      controller.enqueue(decrypt(packed.slice(pos, pos + PIECE)));
      pos += PIECE;
    },
  }, { highWaterMark: 0 });
  const stream = method === DEFLATED ? source.pipeThrough(new DecompressionStream('deflate-raw')) : source;
  const reader = stream.getReader();
  const out = new Uint8Array(size);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > size) {
        // More than announced, and the announced size is within the limit: stop here.
        reader.cancel().catch(() => {});
        return null;
      }
      out.set(value, length);
      length += value.length;
    }
  } catch {
    return null; // not a valid deflate stream
  }
  return length === size && crc32(out) === crc ? out : null;
}

/** The content of the file whose base name is `name`. Throws the codes listed in IMPORT.md. */
export async function readEntry(bytes, name, password) {
  if (bytes.length > MAX_INPUT) fail('too-large');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entry = findEntry(bytes, view, name);
  const { flags, method, time, crc, size } = entry;
  if (flags & FLAGS_UNSUPPORTED || (method !== STORED && method !== DEFLATED)) fail('unsupported-zip');
  if ([entry.packedSize, size, entry.local].includes(0xffffffff)) fail('unsupported-zip'); // ZIP64
  if (size > MAX_OUTPUT) fail('too-large');

  let packed = packedBytes(bytes, view, entry);
  const encrypted = (flags & FLAG_ENCRYPTED) !== 0;
  let decrypt = (piece) => piece;
  if (encrypted) {
    if (packed.length < CRYPT_HEADER_SIZE) fail('bad-zip');
    if (!password) fail('password-required');
    decrypt = zipCryptoDecoder(password);
    const header = decrypt(packed.slice(0, CRYPT_HEADER_SIZE));
    if (header[CRYPT_HEADER_SIZE - 1] !== (flags & FLAG_STREAMED ? time >>> 8 : crc >>> 24)) fail('bad-password');
    packed = packed.subarray(CRYPT_HEADER_SIZE);
  }
  // One wrong password in 256 passes the check byte; the content then tells.
  return await unpack(packed, entry, decrypt) ?? fail(encrypted ? 'bad-password' : 'bad-zip');
}
