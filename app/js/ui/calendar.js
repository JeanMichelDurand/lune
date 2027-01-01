// Calendrier: one month, recorded and predicted days, summary and contraception notice.
import { h, icon } from './dom.js';
import { fr, monthTitle, dayMonth, dateRange, WEEKDAY_INITIALS, WEEKDAY_NAMES } from '../fr.js';
import { addDays, compare, diffDays, parts } from '../core/dates.js';

const within = (date, a, b) => compare(a, date) <= 0 && compare(date, b) <= 0;
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** What to draw on a day: 'recorded', 'predicted', 'ovulation', 'fertile' or null. */
export function dayKind(date, cycle, today) {
  const ongoingStart = cycle.inProgress ? cycle.last.start : null;
  for (const p of cycle.history) {
    // An unknown end is not guessed: only the first day is drawn, or up to today when in progress.
    const end = p.end ?? (p.start === ongoingStart && compare(p.start, today) < 0 ? today : p.start);
    if (within(date, p.start, end)) return 'recorded';
  }
  if (compare(date, today) < 0) return null; // predictions start today
  if (cycle.inProgress && within(date, today, cycle.expectedEnd)) return 'predicted';
  if (cycle.upcoming.some((u) => within(date, u.start, u.end))) return 'predicted';
  if (!cycle.nextFertile) return null; // late or stale: nothing to rest an ovulation on
  const windows = [cycle.current, ...cycle.upcoming];
  if (windows.some((w) => w.ovulation === date)) return 'ovulation';
  if (windows.some((w) => within(date, w.fertileStart, w.fertileEnd))) return 'fertile';
  return null;
}

const KIND_TEXT = {
  recorded: fr.calendar.legendRecorded,
  predicted: fr.calendar.legendPredicted,
  ovulation: fr.calendar.legendOvulation,
  fertile: fr.calendar.legendFertile,
};

function monthTable(y, m, cycle, today) {
  const first = iso(y, m, 1);
  const length = diffDays(first, m === 12 ? iso(y + 1, 1, 1) : iso(y, m + 1, 1));
  const cells = Array.from({ length: parts(first).weekday }, () => h('td'));
  for (let d = 1; d <= length; d++) {
    const date = addDays(first, d - 1);
    const kind = dayKind(date, cycle, today);
    const isToday = date === today;
    const spoken = [kind && KIND_TEXT[kind], isToday && fr.calendar.legendToday].filter(Boolean).join(', ');
    cells.push(h('td', null,
      h('span', {
        class: `day${kind ? ` day-${kind}` : ''}${isToday ? ' day-today' : ''}`,
        'aria-current': isToday ? 'date' : null,
      }, String(d), spoken && h('span', { class: 'sr-only' }, ` ${spoken}`))));
  }
  while (cells.length % 7) cells.push(h('td'));
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(h('tr', null, cells.slice(i, i + 7)));
  return h('table', { class: 'month', 'aria-labelledby': 'month-title' },
    h('thead', null, h('tr', null, WEEKDAY_INITIALS.map((letter, i) =>
      h('th', { scope: 'col' },
        h('span', { 'aria-hidden': 'true' }, letter), h('span', { class: 'sr-only' }, WEEKDAY_NAMES[i]))))),
    h('tbody', null, rows));
}

function summary(cycle) {
  const t = fr.calendar;
  if (!cycle.hasData) return h('section', { class: 'card' }, h('p', { class: 'soft' }, fr.history.empty));
  if (cycle.next.status === 'stale') {
    return h('section', { class: 'card next' },
      h('div', { class: 'card-strong' }, fr.home.staleTitle), h('div', { class: 'card-small' }, fr.home.staleText));
  }
  const row = (name, value, note) => h('div', null, h('dt', null, name),
    h('dd', null, value, note && h('span', { class: 'facts-note' }, note)));
  const { next, nextFertile } = cycle;
  return h('dl', { class: 'card facts' },
    nextRow(),
    nextFertile && row(t.fertile, dateRange(nextFertile.fertileStart, nextFertile.fertileEnd)),
    nextFertile && row(t.ovulation, dayMonth(nextFertile.ovulation)));

  /** Same words as on the home screen once the expected date has come. */
  function nextRow() {
    if (next.status === 'late') return row(t.nextPeriod, fr.home.late(next.lateDays));
    if (next.status === 'due') return row(t.nextPeriod, fr.home.todayOrSoon, fr.home.around(next.start, cycle.margin));
    return row(t.nextPeriod, dateRange(next.start, next.end), t.margin(cycle.margin));
  }
}

function legend() {
  const t = fr.calendar;
  const item = (look, text) => h('li', null, h('span', { class: `swatch swatch-${look}` }), text);
  return h('ul', { class: 'legend-grid' },
    item('recorded', t.legendRecorded), item('predicted', t.legendPredicted), item('fertile', t.legendFertile),
    item('ovulation', t.legendOvulation), item('today', t.legendToday));
}

export function calendarScreen(ctx) {
  const { cycle, today } = ctx;
  const indexOf = (date) => parts(date).y * 12 + parts(date).m - 1;
  const now = indexOf(today);
  // Navigation stops where there is nothing more to show.
  const min = Math.min(now, ...cycle.history.map((p) => indexOf(p.start)));
  const max = Math.max(now, ...cycle.upcoming.map((u) => indexOf(u.end)));
  let shown = Math.min(max, Math.max(min, ctx.view.month ?? now));

  const title = h('h1', { id: 'month-title', tabindex: '-1', 'aria-live': 'polite' });
  const grid = h('div', { class: 'card month-card' });
  const go = (step) => () => {
    shown = Math.min(max, Math.max(min, shown + step));
    ctx.view.month = shown;
    draw();
  };
  const prev = h('button', { type: 'button', class: 'round', 'aria-label': fr.calendar.prevMonth, onclick: go(-1) }, icon('left', 20));
  const next = h('button', { type: 'button', class: 'round', 'aria-label': fr.calendar.nextMonth, onclick: go(1) }, icon('right', 20));

  function draw() {
    const y = Math.floor(shown / 12);
    const m = (shown % 12) + 1;
    title.textContent = monthTitle(y, m);
    grid.replaceChildren(monthTable(y, m, cycle, today));
    // aria-disabled keeps the focus on the button, unlike disabled.
    prev.setAttribute('aria-disabled', String(shown <= min));
    next.setAttribute('aria-disabled', String(shown >= max));
  }
  draw();

  return h('main', { class: 'screen calendar' },
    h('header', { class: 'top' }, prev, title, next),
    grid, legend(), summary(cycle),
    h('p', { class: 'notice' }, fr.calendar.notice));
}
