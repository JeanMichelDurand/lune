# Encryption contract (P2, P4)

Only the browser's WebCrypto (`crypto.subtle`, `crypto.getRandomValues`) is used. No
cryptographic code is written by hand or imported. (Single exception, for reading another
app's ZIP only and never for protecting Lune's data: see IMPORT.md.)

## What is protected, and against what (be honest in the interface and the docs)

| Secret | Protects | Honest limit |
|---|---|---|
| PIN (6 digits) | the data at rest on the phone, against someone who picks up the phone or reads the browser storage casually | A 6-digit PIN has one million values. Someone who copies the storage off the phone can try them all offline: about a day on one processor core, and probably minutes on a graphics card (estimate). The PIN is a lock on the door, not a safe. |
| Passphrase (at least 12 characters) | the backup file and the share link, which leave the phone and may be stored by a messaging or cloud service | Strength is the passphrase's strength. The interface suggests four or five unrelated words. |

A forgotten PIN or passphrase cannot be recovered; the interface says so where each is chosen.

## Primitives and parameters

- Key derivation: PBKDF2-HMAC-SHA-256, 16-byte random salt, **600 000 iterations**,
  output used as an AES-256-GCM key. (PBKDF2 is the only password KDF in WebCrypto; a
  memory-hard KDF would require third-party code, which the project excludes.)
- Encryption: AES-256-GCM, 12-byte random IV from `crypto.getRandomValues`, **a fresh IV
  for every encryption**, 128-bit tag, additional authenticated data as specified below.
- Keys are imported or derived as **non-extractable** `CryptoKey` objects wherever WebCrypto
  allows it. PIN and passphrase strings are never stored, logged or put in an error.
- Secrets are normalised before derivation: passphrase → Unicode NFKC, trimmed of leading
  and trailing white space, then UTF-8. PIN → its ASCII digits.
- `seal` refuses a passphrase shorter than 12 characters after normalisation
  (`weak-passphrase`), so that no screen can forget the rule. `open` does not check it.
- Decoders reject an iteration count below 100 000 or above 2 000 000, and any input that
  does not match the layout exactly (`bad-format`). A failed authentication is reported as
  `bad-passphrase` / `bad-pin` without any further detail.

## 1. Envelope (backup file and share link) — `store/envelope.js`

Binary layout, big-endian:

| Offset | Size | Content |
|---|---|---|
| 0 | 4 | magic, ASCII `LUNE` |
| 4 | 1 | format version, `1` |
| 5 | 1 | kind: `1` backup, `2` share |
| 6 | 4 | PBKDF2 iterations (uint32) |
| 10 | 16 | salt |
| 26 | 12 | IV |
| 38 | … | AES-GCM ciphertext followed by the 16-byte tag |

The additional authenticated data is bytes 0 to 37 (the whole header). `open(kind, …)`
rejects an envelope whose kind differs from the one asked for, so a share link can never
be restored as a backup and the reverse.

- **Backup**: plaintext = UTF-8 JSON of the full `Data` document (DATA.md). The file is text,
  `lune-AAAA-MM-JJ.txt` (date of export), MIME type `text/plain`: one line, `LUNE-BACKUP-1:`
  then the base64url envelope, then `:` and the first 16 hexadecimal digits of the SHA-256 of
  the envelope bytes. The checksum only tells a damaged file (`damaged`) from a wrong passphrase
  (`bad-passphrase`); it covers public bytes, proves nothing and replaces no authentication. Reason: Chrome lets a page share only some file types,
  and an unknown extension is not expected to be among them. Restoring accepts this text
  (white space around or inside it is ignored) and the bare binary envelope.
- **Share**: plaintext = UTF-8 JSON of the `Snapshot` below.
- **Padding**: before encryption, the JSON of a backup and of the vault is padded with trailing
  spaces to a multiple of 4096 bytes, so that the size does not tell how many periods are
  recorded. Readers accept any length (earlier files and records are not padded).

## 2. Share link (P4)

`<base URL of the app>#s=<base64url(envelope), no padding>`

- The snapshot travels only in the fragment. Nothing about the user is in the path or the
  query. Browsers do not send the fragment to the server.
- The snapshot is deliberately minimal: it holds what the read-only screen needs and
  **not the history**.

```json
{ "v": 1, "sharedOn": "2026-12-28", "lastStart": "2026-12-15", "lastEnd": "2026-12-19",
  "cycleLength": 28, "periodLength": 5, "margin": 2 }
```
  (`lastEnd` is `null` when unknown or in progress.) The partner view rebuilds the ring, the
  next period and the next fertile window from these numbers with the same rules as
  PREDICTION.md sections 4 to 6, using the partner's current date.
- The JSON is padded with trailing spaces to exactly **256 bytes** before encryption, so the
  length of a link reveals nothing (otherwise `lastEnd: null` would show that a period is in
  progress). An envelope of any other size is a damaged link, reported before asking for the
  passphrase.
- No link is created while the prediction is `late` or `stale`: it would open as outdated.
- On opening a link: read the fragment, then remove it from the address bar with
  `history.replaceState`, ask for the passphrase, decrypt, show the read-only screen.
- Partner mode never reads or writes the vault and stores nothing: no snapshot, no
  passphrase, no key is persisted on the partner's device. To see it again the partner
  reopens the link from the message and types the passphrase.
- After more than 5 minutes in the background, the decrypted snapshot is dropped and the
  passphrase is asked again; only the encrypted envelope stays in memory.
- Also handle `hashchange`: a link opened while the app is already open does not reload it.
- After `next.latest`, the partner view does not announce a late period: the link may simply
  be old, so it asks for a new one. With `lastEnd` null it shows "en cours" only while
  `cycleDay <= periodLength`.
- Limits to state: a link already sent cannot be revoked, and the browser may keep the
  (encrypted) link in its history despite `replaceState`.
- The passphrase for sharing is typed by the user each time a link is created (it is not
  stored). It may differ from the backup passphrase.

## 3. Vault (data at rest) — `store/vault.js`

Storage: IndexedDB database `lune`, object store `kv`, record under key `vault`:

```
{ v: 1, rev: 1,                                        // rev + 1 at every write
  slot: { type: 'pin', iterations: 600000, salt: Uint8Array(16),
          iv: Uint8Array(12), wrapped: Uint8Array },      // the data key, encrypted
  data: { iv: Uint8Array(12), ct: Uint8Array } }          // the Data JSON, encrypted
```

- **Data key (DEK)**: random AES-256-GCM key generated at vault creation. It encrypts the
  `Data` JSON with AAD `lune/vault/v1/data`. Each `save` uses a fresh IV and replaces the
  record in one IndexedDB transaction.
- **Key slot**: how the DEK is protected. Version 1 has one slot type, `pin`: a key
  derived from the PIN (parameters above) encrypts the raw DEK with AES-GCM, AAD
  `lune/vault/v1/slot`. A wrong PIN fails the authentication → `bad-pin`.
  The slot is the only place where the PIN matters: removing the PIN later means adding
  another slot type (for example a non-extractable device key) without touching the data
  format or any other module. Keep that boundary.
- After `unlock`, the DEK lives in memory only, as a non-extractable `CryptoKey`.
  `lock()` drops it. The app locks on every cold start and when it has been in the
  background for more than 5 minutes.
- `changePin` re-wraps the DEK; the data record is not re-encrypted.
- Wrong PIN attempts: a second record, key `attempts`, `{ count, lastAt }` (unencrypted, lastAt in
  ms), is incremented **before** the PIN is checked and reset on success, for `unlock` and
  `changePin` alike. If the clock went backwards, the full delay applies again. The vault
  refuses attempts (`too-many-attempts`) during a delay that grows with consecutive failures
  (none for the first 4, then 30 s, doubling up to 15 min). This slows someone typing on
  the phone; it does not claim to stop an offline attack.
  The 5th consecutive failure starts the 30 s delay, then 60, 120, 240, 480, 900 s. After a
  clock set backwards, the full delay restarts from the new time.
- PIN format: exactly 6 ASCII digits. Choosing a PIN of another format gives `invalid-pin`;
  entering one gives `bad-pin` and is not counted as an attempt.
- `create` never overwrites an existing vault (`conflict`). `unlock` and `changePin` without a
  vault give `no-vault`.
- If the slot opens but the data record does not authenticate, the PIN was right: `corrupt`.
  A record with another `v` gives `unsupported-version`; no screen offers to erase it.
- Every write of the `vault` record (`save` and `changePin`) compares `rev` with the one last
  read, inside the transaction, increments it, and throws `conflict` if another window wrote
  meanwhile; the screen then reloads the data and says so.
- Nothing else is stored anywhere: no `localStorage`, no cookies. The service worker cache
  holds only the app's static files.

## 4. What reviewers must verify

- Salt and IV are random and fresh; no IV reuse under one key; AAD as specified.
- Authentication failures and malformed inputs are handled without leaking the secret or
  the plaintext (messages, logs, thrown errors, timing of obvious early exits aside).
- No secret, key or plaintext in `console.*`, in the URL path or query, in `localStorage`,
  in the Cache API, or in an unencrypted IndexedDB field.
- Tampering with any byte of an envelope, or of an encrypted field of the vault, is detected.
  (`v`, `rev`, `slot.type` are not authenticated, and restoring an older record is undetectable.)
- A vector test: an envelope produced by the app can be decrypted by an independent
  implementation (Node's `crypto`) from the layout above, and the reverse.
