# Architecture contract

Every builder and reviewer reads this file first, then the contract for their part:
`DATA.md`, `PREDICTION.md`, `CRYPTO.md`, `IMPORT.md`, `WORDING.md`. `docs/PLAN.md` is the accepted plan;
`docs/mockups/` is the visual reference. If a contract is wrong or incomplete, tell the
manager; do not silently diverge from it.

## Stack

- Plain HTML, CSS and JavaScript (ES modules). **No framework, no bundler, no build step.**
  The folder `app/` is the deployed site, byte for byte.
- **No runtime dependency at all.** Nothing from npm, a CDN or any other origin is loaded by
  the app. Cryptography uses the browser's WebCrypto (`crypto.subtle`) only.
- Development dependencies: Node 22 (built-in test runner `node:test`) and Playwright
  (Chromium) for browser tests. Nothing else without the manager's agreement.
- Fonts are self-hosted in `app/fonts/` (Inter and Space Grotesk, variable, latin subset,
  SIL Open Font License). The Google Fonts link in the mockups must never appear in `app/`.
- Target: Chrome on Android, viewport 390 x 844. Interface in French only.

## Repository layout

```
app/                      the site (deployed as is)
  index.html              single page; strict CSP in a <meta> tag
  css/app.css             all styles (design tokens at the top)
  fonts/  icons/
  js/main.js              entry point: routing between screens, lock state
  js/fr.js                every French string shown to the user (see WORDING.md)
  js/core/dates.js        civil-date helpers (P0, done)
  js/core/model.js        data validation and mutations        (P1)
  js/core/predict.js      prediction engine                    (P1)
  js/store/kdf.js         PBKDF2, shared by the next two       (P2)
  js/store/plaintext.js   padding of the JSON before encryption (P2)
  js/store/envelope.js    passphrase-encrypted container       (P2)
  js/store/vault.js       encrypted storage at rest, PIN lock  (P2)
  js/store/backup.js      export / restore                     (P2)
  js/ui/*.js              screens                              (P3)
  js/share/*.js           share link and partner view          (P4)
  js/ics.js               calendar event                       (P5)
  js/import/*.js          import from another app's export     (P6)
  sw.js, manifest.webmanifest                                  (P5)
tests/unit/*.test.js      node:test, pure logic, no browser
tests/e2e/*.test.js       node:test driving Playwright at 390 x 844
scripts/                  serve.mjs (static server), check-static.mjs (privacy lint)
docs/contracts/           these files
```

## One command

`npm run check` runs everything: the static privacy lint, the unit tests and the browser
tests. It must pass before a branch is reported as done and before anything is merged.
In the cloud sessions Playwright is already installed: **do not run `npm install` or
`playwright install`**; tests obtain it with `createRequire` (see `tests/e2e/helpers.js`).

## Hard rules (the static lint enforces most of them)

1. **No network.** No `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
   `navigator.sendBeacon`, no remote URL in `app/`, service worker included (it fills its
   cache with `cache.addAll`). The CSP does not restrict navigation, so `window.open` and
   any assignment to `location` are forbidden too. An element's `.href` is set only in
   `js/ui/download.js` (blob downloads). Every browser test runs with a recorder that
   fails the test on any request to another origin.
2. **CSP.** `index.html` keeps exactly the policy that is in the skeleton. Consequences:
   no inline `<script>`, no inline `style="..."` attribute in HTML, no `eval`. Styles go in
   `app.css`; dynamic values (ring arcs, marker position) are set from JavaScript through
   the CSSOM or SVG attributes, which the policy allows.
3. **No plaintext at rest.** Cycle data is written only through `store/vault.js`. Never put
   cycle data, a PIN, a passphrase or a key in `localStorage`, `sessionStorage`, cookies,
   the URL path or query, the Cache API, `console.*` or an error message.
4. **Nothing personal in the repository.** Fixtures are invented. No real cycle data, no
   names of real people, no email address, in files or in commit messages.
5. **DOM safety.** Build DOM with `createElement`/`textContent`. No `innerHTML` with
   anything that is not a constant.
6. **Lock is separable.** Only `store/vault.js` knows how the data key is protected (see
   CRYPTO.md, "key slot"). Screens never handle the PIN except to pass it to the vault.
7. Dates are civil dates as strings `YYYY-MM-DD`, handled only through `core/dates.js`.
   Never use `new Date(string)` or time zones for cycle arithmetic.

## Module interfaces

Pure logic modules (`core/*`) must run both in the browser and under `node --test`:
no DOM, no `window`, no storage.

### `core/dates.js` (P0, exists)
`isDate(s)`, `addDays(s, n)`, `diffDays(a, b)` (= b − a in days), `today()`,
`parts(s)` → `{y, m, d, weekday}` (weekday 0 = Monday … 6 = Sunday), `compare(a, b)`.

### `core/model.js` (P1) — see DATA.md
```
emptyData()                                  → Data
validateData(x, today)                       → Data (normalised copy) or throws Error('invalid-data')
startPeriod(data, today)                     → Data   // one tap: new period {start: today, end: null}
endPeriod(data, today)                       → Data   // one tap: end of the open period = today
upsertPeriod(data, {start, end}, today, originalStart?) → Data   // add or correct a period
removePeriod(data, start)                    → Data
undoLastAction(data)                         → Data
mergePeriods(data, imported, today)          → { data, added, completed, skipped }   // see IMPORT.md
markBackup(data, today) / markShare(data, today) → Data   // called by the screen after success
```
All functions are pure: they return a new object and never mutate their argument.
They throw `Error` with a code in `.message` from this list when the change is impossible:
`invalid-date`, `future-date`, `overlap`, `end-before-start`, `period-too-long`,
`no-open-period`, `already-open`, `not-found`, `nothing-to-undo`.

### `core/predict.js` (P1) — see PREDICTION.md
`computeCycle(periods, today)` → `Cycle` (shape in PREDICTION.md). Pure, deterministic.
`projectCycle({ last, cycleLength, periodLength, margin }, today)` → the fields of sections
4 to 6. `computeCycle` uses it, and so does the partner view, which has no history.

### `store/envelope.js` (P2) — see CRYPTO.md
```
seal(kind, plaintextBytes, passphrase)  → Promise<Uint8Array>   // throws Error('weak-passphrase')
open(kind, bytes, passphrase)           → Promise<Uint8Array>   // throws Error('bad-passphrase' | 'bad-format')
toBase64Url(bytes) / fromBase64Url(str)
KIND = { BACKUP: 1, SHARE: 2 }
```

### `store/vault.js` (P2) — see CRYPTO.md
```
exists()                 → Promise<boolean>     // a vault is present on this device
create(pin, data)        → Promise<void>        // first launch; leaves the vault unlocked;
                           // throws Error('conflict' | 'invalid-pin')
lockKind()               → Promise<'pin' | 'none'>   // version 1 always answers 'pin'
unlock(pin?)             → Promise<Data>        // throws Error('bad-pin' | 'corrupt' | 'no-vault' |
                           // 'unsupported-version' | 'locked' if lock() is called meanwhile) or
                           // Error('too-many-attempts') with .retryInSeconds
isUnlocked()             → boolean
lock()                   → void                 // forgets the key held in memory
load()                   → Promise<Data>        // throws Error('locked')
save(data)               → Promise<void>        // throws Error('locked' | 'conflict')
changePin(oldPin, newPin)→ Promise<void>        // errors of unlock, 'conflict' or 'invalid-pin'
wipe()                   → Promise<void>        // deletes everything on this device
requestPersistence()     → Promise<boolean>     // navigator.storage.persist()
```

### `store/backup.js` (P2)
```
exportBackup(data, passphrase)   → Promise<{ filename, bytes }>
importBackup(bytes, passphrase)  → Promise<unknown>   // parsed JSON; the caller runs validateData
```

### Share (P4) and calendar (P5)
```
share/link.js   buildShareLink(cycle, today, passphrase, baseUrl) → Promise<string>
                readShareFragment(hash) → Uint8Array | null
                openShare(bytes, passphrase) → Promise<Snapshot>
ics.js          buildIcs(cycle, today) → string
```

Calendar event: one all-day `VEVENT` on `next.start` (`DTSTART;VALUE=DATE`, `DTEND` the next
day), `SUMMARY:Rappel`, random `UID`, `CLASS:PRIVATE`, `TRANSP:TRANSPARENT`, one display
alarm at 9:00 the day before (`TRIGGER:-PT15H`). No description, location, URL or category;
`PRODID` is neutral. CRLF line ends.

Offline (P5): `sw.js` precaches every app file at install, then answers **from the cache
only**, never falling back to the network. A version is the hash of the app's files:
`sw.js` holds the file list and that hash, written by `scripts/update-sw.mjs`, and
`npm run check` fails when they are out of date. A changed `sw.js` installs a new versioned
cache, used at the next cold start.

Documented limit of "no request after installation" (measured in Chromium): **at each
opening**, when the phone is online, the browser itself asks the host for `sw.js`, to look
for an update. Nothing else is requested and no user data is sent, but the host can see the
IP address and the time. The app cannot switch this off.

Lost cache: when the page is requested, `sw.js` first checks that every `.html`, `.js` and
`.css` file of its list is present in its cache. If one is missing or unreadable, it calls
`registration.unregister()` and returns an error, so that the next opening loads the whole app
as on a first visit, vault intact. (Checking at page level matters: a blank page that still
runs `offline.js` would register the worker again and cancel the repair.) Without this, the
only way out would be to clear the site's data, vault included.

Dedicated origin: browser storage belongs to a whole origin (`<account>.github.io`), not to a
path. Another Pages site on the same account could read or delete the encrypted vault and the
offline cache. The owner's account already hosts one, so Lune **must be published on an origin
of its own**. The owner chose the GitHub organisation `Kpiforge`, which must host no other
Pages site. The repository moves there after the final reviews and before the first real use: changing origin later means moving the data with a backup. As a second protection,
`sw.js` names its caches `lune-<hash>` and deletes only caches with that prefix. Nothing in
the app depends on the host name or on the path.

### Import (P6)
See IMPORT.md: `import/index.js`, `import/zip.js`, `import/clue.js`.

## Screens and routing

One HTML page. Screens are switched in JavaScript; the URL never carries state except the
share fragment `#s=...` (CRYPTO.md). Screens: first launch, PIN lock, Aujourd'hui (home,
two states), Calendrier, Historique (with the edit sheet), Partager et sauvegarder,
Vue du conjoint. The bottom navigation has three tabs as in the mockups.

### What the browser and Android do around the app
- Secret fields are `type="password"` with `autocomplete="one-time-code"`: otherwise Chrome may
  offer to save a passphrase in the Google account.
- `index.html` has `<meta name="google" content="notranslate">`: translation would send the
  text on screen to Google.
- When the page is hidden or loses focus, a neutral cover hides it until it is back, for the
  recent-apps preview. Best effort: a web page cannot guarantee it.
- The app draws nothing when it is framed by another page.

### Backup (lost or broken phone)
- **Export**: passphrase, then a sheet "ready" with two buttons: send it through the phone's
  share sheet (`navigator.share` with the file, only when `navigator.canShare` accepts it), or
  save it on the phone (download). The share sheet is the phone's own; the app makes no
  request. `markBackup` is recorded only after the share resolves or the download starts.
- **Prompt**: after a start or an end is declared, while `changedSinceBackup` is true, home shows
  one discreet line "Sauvegarder maintenant", on the day of the tap and the next day only. It
  leads to the export and can be dismissed. The dot on the share icon appears only when
  `changedSinceBackup` is true and there is no backup or the last is 30 days old or more.
- **Restore**: offered at first launch as "Restaurer une sauvegarde", next to starting fresh.
- The app's version number is shown at the bottom of the share screen.

## Design tokens (from the mockups; defined in `app/css/app.css`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#F6F4F8` | page background |
| `--ink` | `#2B1B3D` | text, dark banner |
| `--ink-soft` | `#5B4B6B` | secondary text |
| `--surface` | `#FFFFFF` | cards, nav |
| `--line` | `#E6DFEC` | separators, ring track, info banner |
| `--period` | `#B3245A` | main button, period arc, active tab |
| `--period-soft` | `#FBE9F0` / text `#8E1B47` | predicted period days |
| `--fertile` | `#2A9D8F` | fertile arc |
| `--fertile-soft` | `#D5EFEB` / text `#0B4F4A` | fertile days |
| `--ovulation` | `#0F766E` | ovulation day |
| `--banner-btn` | `#43305A` | button inside dark banner |

Headings and large numbers: Space Grotesk 700. Body: Inter 400/500/600. Touch targets are
at least 44 px. Cards have a 20 px radius; the main button is 68 px high with a 34 px radius.

### The cycle ring (mockups 1, 2, 6)
SVG 280 x 280, circle radius 116, stroke 20, starting at the top and going clockwise.
With `C = 2π·116` and a cycle of `N` days (`N = cycleLength`):
- period arc: from day 1, length `periodLength / N · C`;
- fertile arc: from `fertileStart` to `fertileEnd` of the current cycle;
- small white dot: centre of the ovulation day;
- today marker: centre of today's cycle day, at angle `(cycleDay − 0.5) / N · 360°`.
  If `cycleDay > N` (late), the marker stays at the end of the ring.

### Calendar day precedence
One fill per day: recorded period, then predicted period, then ovulation, then fertile. The
"today" outline is added on top. Predictions are drawn only from today onwards;
while `late`, no fertile or ovulation day is drawn.

## Deviations from the mockups decided in P0

- Dates are written "1er janvier" (correct French) where the mockup shows "1 janvier".
- Screens that have no mockup (first launch, PIN, edit sheet, passphrase prompts) reuse
  the same cards, buttons and tokens. Their wording is in `fr.js`.

## Branches and done

Builders push to `work/P<n>-<topic>` only, never to `main`. A part is done when the brief
is met, `npm run check` passes on the branch rebased on current `main`, and the builder has
reported to the manager. The manager merges after an independent review.
