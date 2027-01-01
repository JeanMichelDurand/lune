// Prediction engine. Rules and section numbers: docs/contracts/PREDICTION.md. Pure.
import { addDays, diffDays, compare } from './dates.js';

const DEFAULT_CYCLE = 28;
const DEFAULT_PERIOD = 5;
const DEFAULT_MARGIN = 5;
const WINDOW = 6;
const UPCOMING = 6;

const round = (x) => Math.floor(x + 0.5); // half up
const sum = (list) => list.reduce((a, b) => a + b, 0);
const ascending = (list) => [...list].sort((a, b) => a - b);

// Outlier limits are compared as integers (17/10, 6/10, 3/2) so that the bounds are exact.

/** Section 1.4. `lengths` is the window. */
function isCycleOutlier(length, lengths) {
  if (lengths.length < 2) return false;
  const median = ascending(lengths)[Math.floor((lengths.length - 1) / 2)]; // lower middle value
  return length * 10 > median * 17 || length * 10 < median * 6;
}

/** Section 3.2. `lengths` is the window. */
function isPeriodOutlier(length, lengths) {
  if (lengths.length < 3) return false;
  const sorted = ascending(lengths);
  const twiceMedian = sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)];
  return length * 4 > twiceMedian * 3 || length * 20 < twiceMedian * 6;
}

/** Section 2. */
function marginOf(lengths) {
  const n = lengths.length;
  if (n < 2) return DEFAULT_MARGIN;
  const mean = sum(lengths) / n;
  const deviation = Math.sqrt(sum(lengths.map((l) => (l - mean) ** 2)) / (n - 1));
  const floor = n === 2 ? 3 : n <= 4 ? 2 : 1;
  return Math.min(10, Math.max(floor, round(deviation * (1 + 2 / n))));
}

/** Section 6: the window that precedes a period starting on `nextStart`. */
function fertility(nextStart) {
  const ovulation = addDays(nextStart, -14);
  return { ovulation, fertileStart: addDays(ovulation, -5), fertileEnd: addDays(ovulation, 1) };
}

/**
 * Sections 4 to 6: current state and predictions from the last period and the learned lengths.
 * The partner view calls it directly, without any history.
 */
export function projectCycle({ last, cycleLength, periodLength, margin }, today) {
  if (!last) {
    return {
      inProgress: false, cycleDay: null, periodDay: null, expectedEnd: null,
      next: null, current: null, upcoming: [], nextFertile: null,
    };
  }

  const sinceStart = diffDays(last.start, today);
  const inProgress = last.end === null && sinceStart <= 13;
  const cycleDay = sinceStart + 1;

  const start = addDays(last.start, cycleLength);
  const latest = addDays(start, margin);
  const daysUntil = diffDays(today, start);
  let status = 'before';
  if (compare(today, latest) > 0) status = -daysUntil >= cycleLength ? 'stale' : 'late';
  else if (daysUntil <= 0) status = 'due';

  const current = fertility(start);
  const upcoming = status === 'stale' ? [] : Array.from({ length: UPCOMING }, (_, k) => {
    const startK = addDays(start, k * cycleLength);
    return {
      start: startK,
      end: addDays(startK, periodLength - 1),
      margin: Math.min(14, round(margin * Math.sqrt(k + 1))),
      ...fertility(addDays(startK, cycleLength)),
    };
  });

  let nextFertile = null;
  if (status === 'before' || status === 'due') {
    const found = [current, ...upcoming].find((w) => compare(w.fertileEnd, today) >= 0);
    if (found) {
      const { ovulation, fertileStart, fertileEnd } = found;
      nextFertile = { ovulation, fertileStart, fertileEnd };
    }
  }

  return {
    inProgress,
    cycleDay,
    periodDay: inProgress ? cycleDay : null,
    expectedEnd: inProgress ? addDays(last.start, periodLength - 1) : null,
    next: {
      start,
      earliest: addDays(start, -margin),
      latest,
      end: addDays(start, periodLength - 1),
      daysUntil,
      status,
      lateDays: status === 'late' ? -daysUntil : null,
    },
    current,
    upcoming,
    nextFertile,
  };
}

/** The whole prediction from the recorded periods (sorted by start, as in DATA.md). */
export function computeCycle(periods, today) {
  // Cycle i goes from period i to period i + 1.
  const cycles = periods.slice(1).map((p, i) => diffDays(periods[i].start, p.start));
  const isPlausible = (l) => l >= 15 && l <= 90;
  const plausible = cycles.map((_, i) => i).filter((i) => isPlausible(cycles[i]));
  const recent = plausible.slice(-WINDOW);
  const recentLengths = recent.map((i) => cycles[i]);
  const outliers = new Set(recent.filter((i) => isCycleOutlier(cycles[i], recentLengths)));
  const keptCycles = recent.filter((i) => !outliers.has(i)).map((i) => cycles[i]);

  const durations = periods.map((p) => (p.end === null ? null : diffDays(p.start, p.end) + 1));
  const recentDurations = durations.filter((d) => d !== null && d >= 1 && d <= 14).slice(-WINDOW);
  const keptDurations = recentDurations.filter((d) => !isPeriodOutlier(d, recentDurations));

  const learn = (kept, fallback) => (kept.length < 2
    ? { length: fallback, isDefault: true, min: null, max: null }
    : { length: round(sum(kept) / kept.length), isDefault: false, min: Math.min(...kept), max: Math.max(...kept) });
  const cycle = learn(keptCycles, DEFAULT_CYCLE);
  const period = learn(keptDurations, DEFAULT_PERIOD);
  const margin = marginOf(keptCycles);

  const latest = periods.at(-1);
  const last = latest ? { start: latest.start, end: latest.end } : null;

  return {
    hasData: last !== null,
    cycleLength: cycle.length,
    cycleIsDefault: cycle.isDefault,
    cycleMin: cycle.min,
    cycleMax: cycle.max,
    cyclesUsed: keptCycles.length,
    periodLength: period.length,
    periodIsDefault: period.isDefault,
    periodMin: period.min,
    periodMax: period.max,
    periodsUsed: keptDurations.length,
    margin,
    last,
    ...projectCycle({ last, cycleLength: cycle.length, periodLength: period.length, margin }, today),
    history: periods.map((p, i) => ({
      start: p.start,
      end: p.end,
      cycleLength: cycles[i] ?? null,
      periodLength: durations[i],
      cycleOutlier: i < cycles.length && (!isPlausible(cycles[i]) || outliers.has(i)),
      current: i === periods.length - 1,
    })).reverse(),
  };
}
