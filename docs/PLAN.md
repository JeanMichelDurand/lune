# Lune: accepted plan

Lune is a private menstrual cycle tracker. This file is the plan the owner accepted;
it is the reference for every part of the work. The screens are drawn in
`docs/mockups/` (one HTML file per screen, inline styles, French copy).

## Product

- Installable web app (PWA), static files only, hosted on GitHub Pages from this public repository.
- Tested first on Chrome Android, at a 390 x 844 viewport. Interface in French.
- No account, no server, no analytics, no third-party script, no remote font at runtime.

## Requirements

### Declaring
- Home shows one large button, "Mes règles ont commencé": one tap records today, with undo.
- While a period is in progress the button becomes "Mes règles sont terminées".
- Any past start or end date can be added or corrected.
- First launch lets the user enter a few past cycles.

### Importing from another app
- The user can import her history from another tracker's export file, starting with Clue.
- The file is read on the phone only; it is never uploaded anywhere.
- Only period start and end dates are taken; everything else in the file is ignored.
- Before saving, the app shows what it found (number of cycles, first and last date) and asks to confirm.
- Import merges with existing entries without creating duplicates.
- The format is handled by a small adapter, so other apps can be added later.
- Test fixtures are invented files in the same format, never a real export.

### Cycle computation
- Next period is predicted from recent cycle lengths, with outliers discounted
  (for example a cycle twice as long because one entry was missed).
- The prediction is a date plus an uncertainty range that narrows as history grows.
- Default cycle of 28 days and period of 5 days until two cycles exist.
- Period length is learned the same way.
- Ovulation is estimated at 14 days before the next predicted period;
  the fertile window runs from 5 days before ovulation to 1 day after.
- The app states clearly that these are calendar estimates and are not suitable as contraception.

### Reminders
- In-app only: countdown and a "late" notice when the app is opened.
- The user can add the predicted date to the phone calendar as an `.ics` event with an alert.
  The event title is neutral (nothing that names periods).
- No push notifications.

### Read-only view for the partner
- The user taps Share; the app builds an encrypted snapshot carried in the fragment of a link
  (the part after `#`, which browsers never send to a server).
- The partner opens the link in the same app and types a passphrase the couple agreed once.
- The partner sees a read-only screen: cycle ring, next period, next fertile window. No editing.

### Privacy and security
- Data lives only in the browser storage of the phone, encrypted at rest with a key derived from a PIN.
- PIN on opening (assumed by default; the owner may later ask to remove it).
- Backup: export and restore of an encrypted file protected by a passphrase. It can be sent to a
  drive through the phone's share sheet, and restored on a new phone at first launch.
- After installation the app makes no network request at all. An automated test enforces this,
  and a strict Content-Security-Policy backs it up.
  One exception, accepted by the owner on 2027-01-01: at each opening with a connection, the
  browser itself asks the host for `sw.js` to look for an update. No user data is sent; the host
  can see the IP address and the time.
- The app requests persistent storage and nudges the user to back up,
  because Android can clear a web app's storage.
- A forgotten PIN or passphrase cannot be recovered. The app says so where the secret is chosen.
- Nothing personal is ever committed to this repository: no real cycle data, no names.

## Parts

| Part | Content |
|---|---|
| P0 | Contracts: data model, encryption format, prediction rules, French wording, project skeleton and CI |
| P1 | Prediction engine, with tests on regular, irregular and sparse histories |
| P2 | Encrypted storage, PIN, backup and restore |
| P3 | Interface: home button, cycle view, calendar, history editing, first launch |
| P4 | Encrypted share link and read-only view |
| P5 | Calendar export, offline install (service worker, manifest), GitHub Pages deployment |
| P6 | Import from another app's export file (Clue first), offered at first launch and in History |
| Review | Privacy audit (no network, no leaks) and a UX review at the Android viewport |

Each part has a builder and an independent reviewer. The manager merges a part only after its review.

## After version 1

The project continues over several real cycles, with feedback and new versions: see
`docs/FEEDBACK.md`. A backup made with version 1 must restore in every later version.

## Not in version 1

Symptoms and notes, push notifications, live sync, a native app, languages other than French.
