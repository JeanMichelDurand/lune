// Civil-date helpers. A date is a string 'YYYY-MM-DD' (a calendar day, no time, no zone).
// All cycle arithmetic goes through this module (docs/contracts/ARCHITECTURE.md, rule 7).

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86400000;

function toDayNumber(s) {
  const m = RE.exec(s);
  if (!m) throw new Error('invalid-date');
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new Error('invalid-date');
  }
  return t / DAY_MS;
}

function fromDayNumber(n) {
  const dt = new Date(n * DAY_MS);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** True when s is a valid civil date string. */
export function isDate(s) {
  if (typeof s !== 'string') return false;
  try {
    toDayNumber(s);
    return true;
  } catch {
    return false;
  }
}

/** The date n days after s (n may be negative). */
export function addDays(s, n) {
  if (!Number.isInteger(n)) throw new Error('invalid-date');
  return fromDayNumber(toDayNumber(s) + n);
}

/** Number of days from a to b (b − a). */
export function diffDays(a, b) {
  return toDayNumber(b) - toDayNumber(a);
}

/** −1, 0 or 1. */
export function compare(a, b) {
  return Math.sign(diffDays(b, a));
}

/** { y, m, d, weekday } with m 1–12 and weekday 0 = Monday … 6 = Sunday. */
export function parts(s) {
  const n = toDayNumber(s);
  const dt = new Date(n * DAY_MS);
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    weekday: (dt.getUTCDay() + 6) % 7,
  };
}

/** Today's civil date on this device (local calendar). `now` is injectable for tests. */
export function today(now = new Date()) {
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
