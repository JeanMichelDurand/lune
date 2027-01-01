# Prediction rules contract (P1)

`computeCycle(periods, today)` is pure and deterministic. All rounding is "half up"
(`Math.floor(x + 0.5)`). Every rule below can be checked by hand.

## 1. Cycle length

1. Cycle lengths: for consecutive periods, `L = diffDays(start[i], start[i+1])`.
2. Drop implausible lengths: keep only `15 <= L <= 90`.
3. Window: the **6 most recent** remaining lengths.
4. Outliers: if the window holds at least 2 lengths, let `m` be their median (the **lower**
   of the two middle values when the count is even, so that a missed entry cannot hide itself). A length is an outlier when
   `L > 1.7 · m` or `L < 0.6 · m`. Outliers are excluded (example: one missed entry gives a
   cycle about twice as long). Examples: 28, 56 → 56 dropped, `n = 1`,
   default 28 ± 5; 56, 28, 56, 28 → 28 ± 3;
   24, 38, 25, 39 → nothing dropped, 32 ± 10 (really irregular, not missed entries).
5. `n` = number of kept lengths.
   - `n < 2`: `cycleLength = 28`, `cycleIsDefault = true`.
   - otherwise `cycleLength = round(mean(kept))`, `cycleIsDefault = false`,
     `cycleMin = min(kept)`, `cycleMax = max(kept)`.

## 2. Uncertainty ("à N jours près")

- `n < 2`: `margin = 5`.
- otherwise, with `s` the sample standard deviation of the kept lengths (divisor `n − 1`):
  `margin = min(10, max(floor_n, round(s · (1 + 2 / n))))` where
  `floor_n = 3` for `n = 2`, `2` for `n = 3 or 4`, `1` for `n >= 5`.

The range narrows as history grows (both the factor and the floor decrease) and widens
when cycles are irregular.

Worked example: starts 25 Aug, 22 Sep, 19 Oct, 17 Nov, 15 Dec 2026 → lengths 28, 27, 29, 28;
median 28, no outlier; `n = 4`; mean 28 → `cycleLength = 28`; `s = 0.816`;
`round(0.816 · 1.5) = 1`; floor 2 → `margin = 2`. Next period 12 Jan 2027, "à 2 jours près"
(this is mockup 1).

## 3. Period length

1. For each period with a known end: `P = diffDays(start, end) + 1`. Keep `1 <= P <= 14`.
2. Window: the 6 most recent. Outliers: if the window holds at least 3 lengths, let
   `m` be their median (**mean** of the two middle values when the count is even) and drop
   `P > 1.5 · m` or `P < 0.6 · m`. With fewer than 3, nothing is dropped. Example: 3, 5, 3, 5 → 4.
3. Fewer than 2 kept values: `periodLength = 5`, `periodIsDefault = true`;
   otherwise `periodLength = round(mean(kept))`, with `periodMin`, `periodMax`.

## 4. Current state

Let `last` be the most recent period (none → see section 7).

- `inProgress` is true when `last.end` is `null` and `diffDays(last.start, today) <= 13`.
  (An open period older than 14 days is treated as "end unknown": the user forgot to
  close it; the home button goes back to "Mes règles ont commencé".)
- `cycleDay = diffDays(last.start, today) + 1`.
- When in progress: `periodDay = cycleDay`, `expectedEnd = addDays(last.start, periodLength − 1)`.

## 5. Next period

- `next.start = addDays(last.start, cycleLength)`; it does not slide when the day passes.
- `next.earliest = next.start − margin`, `next.latest = next.start + margin`.
- `next.end = addDays(next.start, periodLength − 1)`.
- `next.daysUntil = diffDays(today, next.start)` (negative once the date has passed).
- `next.status`:
  - `"before"` when `today < next.start`;
  - `"due"` when `next.start <= today <= next.latest`;
  - `"late"` when `today > next.latest`; `next.lateDays = diffDays(next.start, today)`
    (`null` for the other statuses);
  - `"stale"` instead of `"late"` when `today >= next.start + cycleLength`: an entry was
    probably missed, so the app stops predicting and invites the user to add a date.

## 6. Ovulation and fertile window

For a cycle whose **following** period starts on `S`:
`ovulation = S − 14`, `fertileStart = ovulation − 5`, `fertileEnd = ovulation + 1`.

- `current`: computed with `S = next.start` (the cycle in progress).
- `upcoming`: an array of the next 6 predicted cycles, `k = 0 … 5`:
  - `start_k = addDays(last.start, (k + 1) · cycleLength)`; `upcoming[0].start = next.start`;
  - `end_k = start_k + periodLength − 1`;
  - `margin_k = min(14, round(margin · sqrt(k + 1)))`;
  - `ovulation_k`, `fertileStart_k`, `fertileEnd_k` computed with `S = start_(k+1)`, that is
    the ovulation that follows the period `k`.
- `nextFertile`: the first window among `current` and `upcoming` whose `fertileEnd >= today`.
- `late`: `nextFertile = null` (it would rest on a period nobody recorded); for the
  same reason the calendar draws no fertile or ovulation day from `upcoming` while `late`.
  `stale`: `nextFertile = null` and `upcoming = []`.

Check with the mockups (last start 15 Dec 2026, cycle 28, today 1 Jan 2027): current
ovulation 29 Dec (passed); `upcoming[0]`: period 12–16 Jan, ovulation 26 Jan, fertile
21–27 Jan. That is mockup 3.

These are calendar estimates. They are not a contraceptive method and the interface says so.

## 7. Empty and sparse histories

- No period at all: `hasData = false`, `last = null`, `next = null`, `current = null`,
  `upcoming = []`, lengths are the defaults.
- One period: defaults (28 / 5, margin 5) applied from that start.
- Two periods (one length): still the default 28 (`n < 2`); the plan says defaults apply
  "until two cycles exist".

## 8. Returned shape

```js
{
  hasData,                                   // boolean
  cycleLength, cycleIsDefault, cycleMin, cycleMax, cyclesUsed,        // cyclesUsed = n
  periodLength, periodIsDefault, periodMin, periodMax, periodsUsed,
  margin,
  last: { start, end } | null,
  inProgress, cycleDay, periodDay, expectedEnd,       // the last two are null when not in progress
  next: { start, earliest, latest, end, daysUntil, status, lateDays } | null,
  current: { ovulation, fertileStart, fertileEnd } | null,
  upcoming: [ { start, end, margin, ovulation, fertileStart, fertileEnd } ],
  nextFertile: { ovulation, fertileStart, fertileEnd } | null,
  history: [ { start, end, cycleLength, periodLength, cycleOutlier, current } ]
}
```

`history` lists every period, most recent first: `cycleLength` is the length of the cycle
that **starts** with that period (`null` for the most recent one, which has `current: true`),
`periodLength` is `null` when the end is unknown, `cycleOutlier` is true when that cycle
length was dropped by rule 1.2 or 1.4 (1.4 is evaluated only
inside the window; an older plausible length is not an outlier). `cycleMin`/`cycleMax`/`periodMin`/`periodMax` are
`null` when the default is used.

## 9. Display choices

- "d'après vos N derniers cycles" (expected end) uses `periodsUsed`, or no count when
  `periodIsDefault`. Mockup 2 shows 4 where this rule gives 5; the rule wins.
- The margin is a typical deviation, not a guarantee: simulations put the real date inside it
  about 80 % of the time for regular cycles and less for very irregular ones.

## 10. Required tests

Unit tests in `tests/unit/` with invented histories covering at least: empty, one period,
two periods, regular, irregular, one missed entry (outlier), a very long history (window of
6), open period in progress, open period forgotten, late, stale, month and year boundaries, leap
day, and the two mockup examples above.
