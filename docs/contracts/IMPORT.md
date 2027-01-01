# Import contract (P6): history from another app

The file is read on the phone only. Only period days are used; everything else is ignored
and never stored, displayed or logged. Fixtures are invented; a real export is never committed.

## What is known about the Clue export, and how well

Clue publishes no specification. The structure below was established in January 2027 from
public search excerpts of several independent open-source importers, two of which state they
checked a real export. We have not checked one ourselves.

| Fact | Confidence |
|---|---|
| "Download my data" gives a ZIP named `ClueDataDownload…`, protected by a password Clue shows | good |
| The ZIP uses legacy ZipCrypto encryption and deflate compression | good (observed by others) |
| The data is in `measurements.json`, a flat JSON array | good |
| Entry: `{"date": "2026-01-01", "type": "period", "value": {"option": "light"}}` | good |
| Period options `light`, `medium`, `heavy`, `very_heavy` | good; `super_heavy` also reported |
| Option `none` exists and means no bleeding | reported by one project |
| `spotting` is a separate `type` | good |
| Older backups: `.cluedata`, JSON `{"data": [{"day": …, "period": …}]}` | weak; best effort |

An unrecognised file gives a clear error. Never guess: an unknown period option is skipped
and counted in `unknownCount`, which the preview shows.

## Reading the file — `import/`

```
import/zip.js    readEntry(bytes, name, password?) → Promise<Uint8Array>
                 throws Error('password-required' | 'bad-password' | 'bad-zip' | 'entry-not-found')
import/clue.js   detect(json) → boolean
                 parse(json, today) → { days: string[], unknownCount }
import/index.js  readImportFile(bytes, { password, today }) → Promise<{ source, periods, unknownCount }>
                 throws the zip errors, or Error('unknown-format' | 'no-periods' | 'too-large')
```

- Accepted: the ZIP (with or without password), a bare `measurements.json`, a `.cluedata` file.
  Detect by content, not by file name. Another app is a new adapter with `detect` and `parse`.
- In a ZIP, read only the entry whose base name is `measurements.json`.
- Inflate with the browser's `DecompressionStream('deflate-raw')`. ZipCrypto is not in
  WebCrypto, so a small decoder is written in `zip.js`, for **reading only**. It is a weak
  legacy cipher, must never protect Lune's data, and is the one exception to the
  "no hand-written cryptography" rule in CRYPTO.md. Check the CRC-32 after inflating;
  a mismatch on an encrypted entry is `bad-password`.
- The file is untrusted: refuse more than 20 MB in or 50 MB inflated (stop while streaming).
- The password and the file content stay in memory and are dropped after the import.

## From days to periods

1. Bleeding days: `type === "period"` with an option in `light`, `medium`, `heavy`,
   `very_heavy`, `super_heavy`. `none` is not a bleeding day. `spotting` is ignored.
   Use the first 10 characters of the date; skip invalid and future dates. Deduplicate, sort.
2. Two consecutive bleeding days belong to the same period when at most 2 days without
   bleeding separate them (`diffDays <= 3`).
3. `start` = first day, `end` = last day of the group. `end = null` when the last day is
   today or yesterday (possibly in progress), or when the group is longer than 14 days
   (the end is not credible).

## Merging — `mergePeriods(data, imported, today)` in `core/model.js` (P1)

Returns `{ data, added, skipped }`. Pure.

- Existing entries always win and are never modified.
- The span of a period is `start … end`, or `start … start + 13` when `end` is `null`.
  An imported period is skipped when its span, widened by 2 days on each side, touches the
  span of an existing one. Exception: a span computed from a `null` end stops the day
  before the next period in the same list.
- Importing the same file twice adds nothing. The result must pass `validateData`.
- `meta` is unchanged.

## Screens

Offered at first launch and in Historique. Steps: choose the file → password if the file
needs one → preview (number of periods found, first and last date, how many are new, how
many entries were not recognised) → "Importer" or "Annuler". Nothing is saved before the
confirmation. Strings are in `fr.import`.

## Required tests

Invented fixtures, built in the tests: bare JSON; plain ZIP; ZipCrypto ZIP with right, wrong
and missing password; `.cluedata`; spotting only; `none`; unknown option; gaps of 2 and 3
days; a period in progress; import twice; overlap with existing entries; damaged and
oversized files. Generate at least one encrypted ZIP with an independent tool (`zip -e` or
Python), not only with our own code.
