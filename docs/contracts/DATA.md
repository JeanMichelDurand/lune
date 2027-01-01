# Data model contract

All user data is one JSON document, `Data`. It exists in plaintext only in memory; at rest
it is encrypted by the vault (CRYPTO.md). The same document is the content of a backup.

```json
{
  "schema": 1,
  "periods": [
    { "start": "2026-08-25", "end": "2026-08-29" },
    { "start": "2026-09-22", "end": null }
  ],
  "meta": {
    "lastAction": { "kind": "start", "periodStart": "2026-09-22", "on": "2026-09-22" },
    "lastBackupOn": null,
    "lastShareOn": null
  }
}
```

## Rules

- A date is a civil date string `YYYY-MM-DD` (the user's local calendar day). No time, no
  time zone. All arithmetic goes through `core/dates.js`.
- `periods` is sorted by `start`, ascending. Starts are unique.
- `start` is the first day of bleeding; `end` is the **last** day of bleeding (inclusive),
  so a period from the 12th to the 16th lasts 5 days.
- `end` is `null` when it is not known. On the most recent period that means "possibly
  still in progress" (PREDICTION.md decides); on an older period it means "unknown".
- Validity, enforced by `validateData` and by every mutation:
  - no date in the future (compared with the `today` passed by the caller; mutations take
    `today` from `dates.today()` unless given);
  - `end >= start`, and a period lasts at most 14 days (`end − start <= 13`);
  - periods do not overlap and two consecutive periods are separated by at least one day
    without bleeding (`next.start > previous.end + 1`; with an unknown end,
    `next.start > previous.start`);
  - unknown keys are dropped; an unknown `schema` is rejected (`invalid-data`).
- `meta.lastAction` records the last one-tap action of the home button so it can be undone:
  `kind` is `"start"` or `"end"`, `periodStart` identifies the period, `on` is the day of
  the tap. Undo of `start` removes that period; undo of `end` sets its `end` back to `null`.
  Any other edit of that period clears `lastAction`. The home screen offers the undo banner
  while `today − on <= 1` (the day of the tap and the next day, as in mockup 2).
- `meta.lastBackupOn`, `meta.lastShareOn`: civil date of the last export / last share
  link, or `null`.

## One-tap semantics (home button)

- "Mes règles ont commencé": `startPeriod(data, today)`. If the previous period has an
  unknown end it stays unknown.
- "Mes règles sont terminées": `endPeriod(data, today)` sets `end = today` on the open
  period.
- Both are a single tap, with no confirmation dialog; the undo banner is the safety net.

## Fixtures

Test data is invented. Use obviously synthetic histories (for example starts every 28 days
from `2026-01-05`). Never copy real data into the repository.
