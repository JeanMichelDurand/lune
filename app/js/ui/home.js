// Aujourd'hui. Declaring a start or an end is one tap, without confirmation, with undo.
import { h, icon } from './dom.js';
import { fr, titleDate, dayMonth, relativeDay } from '../fr.js';
import { diffDays } from '../core/dates.js';
import { startPeriod, endPeriod, undoLastAction, dismissBackupPrompt } from '../core/model.js';
import { cycleRing, emptyRing, ringLegend } from './ring.js';
import { openEditSheet } from './edit-sheet.js';
import { backupAdvised, backupPrompted } from './backup-advice.js';
import { backUp } from './backup-export.js';
import { announce } from './messages.js';

/** "hier, 12 janvier", "aujourd'hui, 13 janvier", "9 janvier" */
function when(date, today) {
  const near = relativeDay(date, today);
  return near ? `${near}, ${dayMonth(date)}` : dayMonth(date);
}

/** The text of the undo banner, or null when there is nothing recent to undo. */
function lastActionText(data, today) {
  const action = data.meta.lastAction;
  if (!action || diffDays(action.on, today) > 1) return null;
  const period = data.periods.find((p) => p.start === action.periodStart);
  if (!period) return null;
  if (action.kind === 'start') return fr.home.startRecorded(when(period.start, today));
  return period.end ? fr.home.endRecorded(when(period.end, today)) : null;
}

const countdown = (n) => (n === 1 ? fr.home.tomorrow : fr.home.inDays(n));

function card(title, big, small, note) {
  return h('section', { class: 'card next' },
    title && h('div', { class: 'card-eyebrow' }, title),
    h('div', { class: 'card-big' }, big),
    small && h('div', { class: 'card-small' }, small),
    note && h('div', { class: 'card-note' }, note));
}

function nextCard(cycle, today) {
  const t = fr.home;
  if (!cycle.hasData) return card(null, t.emptyTitle, t.emptyText);
  if (cycle.inProgress) {
    const left = diffDays(today, cycle.expectedEnd);
    const big = left > 0 ? countdown(left) : left === 0 ? t.endToday : t.endPassed;
    return card(t.endTitle, big, t.endAround(cycle.expectedEnd, cycle.periodIsDefault ? 0 : cycle.periodsUsed));
  }
  const { next } = cycle;
  const note = cycle.cycleIsDefault ? t.defaultsNote : null;
  if (next.status === 'stale') return card(null, t.staleTitle, t.staleText);
  if (next.status === 'late') return card(t.nextTitle, t.late(next.lateDays), t.expectedOn(next.start), note);
  const big = next.status === 'due' ? t.todayOrSoon : countdown(next.daysUntil);
  return card(t.nextTitle, big, t.around(next.start, cycle.margin), note);
}

// The two main buttons share one place on the screen: without a pause, a double tap would
// declare a start and, at once, its end.
const PAUSE_MS = 1000;
let paused = false;
let pauseTimer = 0;

export function homeScreen(ctx) {
  const t = fr.home;
  const { data, cycle, today } = ctx;
  const noEstimate = !cycle.hasData || (!cycle.inProgress && cycle.next.status === 'stale');

  async function act(mutate, spoken) {
    if (await ctx.commit(mutate)) {
      window.scrollTo(0, 0); // the undo banner is at the top
      announce(spoken());
    }
  }
  async function declare(mutate) {
    if (paused) return;
    paused = true;
    try {
      await act(mutate, () => lastActionText(ctx.data, ctx.today) ?? '');
    } finally {
      pauseTimer = setTimeout(() => { paused = false; }, PAUSE_MS);
    }
  }
  async function undo() {
    // Undoing is deliberate: the main button must answer at once afterwards.
    clearTimeout(pauseTimer);
    paused = false;
    await act(undoLastAction, () => t.undone);
  }

  const done = lastActionText(data, today);
  const advised = backupAdvised(data, today);
  const mainButton = cycle.inProgress
    ? h('button', { type: 'button', class: 'btn-main btn-main-outline', onclick: () => declare(endPeriod) },
      icon('check', 22, 2.4), t.end)
    : h('button', { type: 'button', class: 'btn-main', onclick: () => declare(startPeriod) }, icon('drop'), t.start);

  const otherDay = cycle.inProgress
    ? h('button', { type: 'button', class: 'link', onclick: () => openEditSheet(ctx, cycle.last.start) }, t.fixStart)
    : h('button', { type: 'button', class: 'link', onclick: () => openEditSheet(ctx) }, t.otherDay);

  return h('main', { class: `screen home${cycle.inProgress ? ' in-progress' : ''}${done ? ' has-banner' : ''}` },
    h('header', { class: 'top' },
      h('div', null,
        h('div', { class: 'eyebrow' }, t.eyebrow),
        h('h1', { tabindex: '-1' }, titleDate(today))),
      h('button', {
        type: 'button', class: `round${advised ? ' round-dot' : ''}`,
        'aria-label': advised ? t.shareLabelNudge : t.shareLabel, onclick: () => ctx.go('share'),
      }, icon('share', 20))),
    done && h('div', { class: 'undo' },
      h('div', null, done),
      h('button', { type: 'button', onclick: undo }, t.undo)),
    noEstimate ? emptyRing() : cycleRing(cycle),
    !noEstimate && !cycle.inProgress && ringLegend(),
    nextCard(cycle, today),
    h('div', { class: 'actions' }, mainButton, otherDay),
    backupPrompted(data, today) && h('div', { class: 'backup-prompt' },
      h('button', { type: 'button', class: 'link', onclick: () => backUp(ctx) }, t.backupNow),
      h('button', {
        type: 'button', class: 'round round-plain', 'aria-label': t.backupIgnore,
        onclick: () => ctx.commit(dismissBackupPrompt),
      }, icon('close', 18))));
}
