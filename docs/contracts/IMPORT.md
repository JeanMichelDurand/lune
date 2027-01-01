# Import contract (P6): history from another app

The file is read on the phone only. Only period days are used; everything else is ignored
and never stored, displayed or logged. Fixtures are invented; a real export is never committed.

## What is known about the Clue export, and how well

Clue publishes no specification. The structure below was established in January 2027 from
public search excerpts of several independent open-source importers, two of which state they
checked a real export. We have not checked one ourselves.

| Fact | Confidence |
|---|---|
| "Download my data" gives a ZIP named `ClueDataDownload…`, protected by a password | good |
| Clue shows the password during the request, then emails a link valid 72 hours | sources disagree; some say the password is emailed |
| The ZIP uses legacy ZipCrypto encryption and deflate compression | good (observed by others) |
| The data is in `measurements.json`, a flat JSON array | good |
| Entry: `{"date": "2026-01-01", "type": "period", "value": {"option": "light"}}` | good |
| Period options `light`, `medium`, `heavy`, `very_heavy` | good; `super_heavy` also reported |
| Option `none` exists and means no bleeding | reported by one project |
| `spotting` is a separate `type` | good |
| Older backups: `.cluedata`, JSON `{"data": [{"day": "2015-04-22T00:00:00Z", "period": "medium"}]}`; `spotting` is a value of `period` | fair; several importers agree |

An unrecognised file gives a clear error. So does a file whose period values are all unknown:
no bleeding day and `unknownCount > 0` is `unknown-format`, not `no-periods`. Never guess: an unknown period option is skipped
and counted in `unknownCount`, which the preview shows.

## Reading the file — `import/`

```
import/zip.js    readEntry(bytes, name, password?) → Promise<Uint8Array>
                 throws Error('password-required' | 'bad-password' | 'bad-zip' | 'unsupported-zip' |
                              'entry-not-found' | 'too-large')
import/clue.js   detect(json) → boolean
                 parse(json, today) → { days: string[], unknownCount }
import/index.js  readImportFile(bytes, { password, today }) → Promise<{ source, periods, unknownCount }>
                 throws the zip errors, or Error('unknown-format' | 'no-periods')
```

- Accepted: the ZIP (with or without password), a bare `measurements.json`, a `.cluedata` file.
  Detect by content, not by file name. Another app is a new adapter with `detect` and `parse`.
- In a ZIP, read only the entry whose base name is `measurements.json`.
- Inflate with the browser's `DecompressionStream('deflate-raw')`. ZipCrypto is not in
  WebCrypto, so a small decoder is written in `zip.js`, for **reading only**. It is a weak
  legacy cipher, must never protect Lune's data, and is the one exception to the
  "no hand-written cryptography" rule in CRYPTO.md. Check the CRC-32 after inflating.
  On an encrypted entry, a wrong check byte, a failed inflate or a CRC mismatch is
  `bad-password`; on a plain entry the last two are `bad-zip`.
- Read sizes, CRC and method from the central directory. When flag bit 3 is set, the password
  check byte comes from the file time, not from the CRC. AES entries, ZIP64 and methods other
  than stored and deflate give `unsupported-zip`.
- The file is untrusted: refuse more than 10 MB in, 20 MB inflated (stop while
  streaming) or 1,000 periods found (`too-large` in the three cases).
- The password and the file content stay in memory and are dropped after the import.

## From days to periods

1. Bleeding options: `light`, `medium`, `heavy`, `very_heavy`, `super_heavy`.
   - `measurements.json`: entries with `type === "period"`; the option is `value.option`, or
     the `option` of each item when `value` is a list.
   - `.cluedata`: items of `data`; the option is the string `period`, the date is `day`.
   - `spotting` (as a type or as a period value) and `none` are ignored without being counted.
     `unknownCount` counts period values that are none of the above, and bleeding entries
     whose date cannot be read (future dates are skipped without being counted).
   - The date is the first 10 characters. (Assumption: the file stores calendar days, not
     local midnights converted to UTC.) Skip invalid and future dates. Deduplicate, sort.
2. Two consecutive bleeding days belong to the same period when at most 2 days without
   bleeding separate them (`diffDays <= 3`).
3. Each group gives `{ start, end, lastDay }`: first day, last day, last day. `end` becomes
   `null` when the last day is today or yesterday (possibly in progress), or when the group is
   longer than 14 days (the end is not credible). `lastDay` is never stored; the merge uses it.

## Merging — `mergePeriods(data, imported, today)` in `core/model.js` (P1)

Returns `{ data, added, completed, skipped }`; the last three are counts. Pure.

- The span of an existing period is `start … end`; with a `null` end it is `start …
  min(start + 13, day before the next start in the existing list)`. The span of an imported
  period is `start … lastDay`.
- Three passes:
  1. **Complete**: each imported period with the same `start` as an existing period whose
     `end` is `null`, and whose own `end` is known and leaves the data valid, fills in that
     end (`completed`). This is the only change ever made to an existing entry.
  2. **Spans**: compute the existing spans from the list after pass 1.
  3. **Add**: each remaining imported period is `skipped` when its span overlaps an existing
     span, or when at most 2 days without bleeding separate them (`diffDays(end of the
     earlier, start of the later) <= 3`); otherwise it is `added`.
- Importing the same file twice changes nothing the second time. The result must pass
  `validateData(…, today)`.
- `meta` is unchanged, except that completing the period of `lastAction` clears it.

## Screens

Offered at first launch and in Historique. Steps: choose the file → password if the file
needs one → preview (number of periods found, first and last date, how many are new, how
many entries were not recognised; the last date is the last day of bleeding) → "Importer" or "Annuler". Nothing is saved before the
confirmation. Strings are in `fr.import`.

## Required tests

Invented fixtures, built in the tests: bare JSON; plain ZIP; ZipCrypto ZIP with right, wrong
and missing password; `.cluedata`; spotting only; `none`; unknown option; gaps of 2 and 3
days; a period in progress; import twice; overlap with existing entries; damaged and
oversized files. Embed one small ZIP made with `zip -e` as base64 in the test (Python's `zipfile`
cannot write encrypted files), so that our reader is tested against an independent tool.
