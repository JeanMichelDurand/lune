// Historique: averages, list of periods, add and correct.
import { h, icon, uid } from './dom.js';
import { fr, days, dayMonth } from '../fr.js';
import { openEditSheet } from './edit-sheet.js';
import { importEntry } from './import-entry.js';

function average(title, value, isDefault, min, max) {
  return h('section', { class: 'card average' },
    h('h2', { class: 'card-eyebrow' }, title),
    h('div', { class: 'card-number' }, days(value)),
    h('div', { class: 'card-hint' }, isDefault ? fr.history.defaultHint : fr.history.range(min, max)));
}

function detail(p, ongoing) {
  const t = fr.history;
  const cycle = p.cycleLength === null ? t.cycleCurrent : t.cycleOf(p.cycleLength);
  const period = p.periodLength !== null ? t.periodOf(p.periodLength) : ongoing ? t.periodOngoing : t.periodUnknown;
  return `${cycle} · ${period}`;
}

export function historyScreen(ctx) {
  const t = fr.history;
  const { cycle } = ctx;
  const rows = cycle.history.map((p) => {
    const id = uid('cycle');
    return h('li', null,
      h('div', null,
        h('div', { class: 'row-title', id }, dayMonth(p.start, true)),
        h('div', { class: 'row-detail' }, detail(p, p.current && cycle.inProgress)),
        p.cycleOutlier && h('div', { class: 'row-detail' }, t.outlier)),
      h('button', {
        type: 'button', class: 'round round-plain', 'aria-label': t.edit, 'aria-describedby': id,
        onclick: () => openEditSheet(ctx, p.start),
      }, icon('pen', 18)));
  });
  return h('main', { class: 'screen history' },
    h('header', { class: 'top' }, h('h1', { tabindex: '-1' }, t.title)),
    h('div', { class: 'averages' },
      average(t.avgCycle, cycle.cycleLength, cycle.cycleIsDefault, cycle.cycleMin, cycle.cycleMax),
      average(t.avgPeriod, cycle.periodLength, cycle.periodIsDefault, cycle.periodMin, cycle.periodMax)),
    rows.length
      ? h('ul', { class: 'card rows' }, rows)
      : h('section', { class: 'card' }, h('p', { class: 'soft' }, t.empty)),
    h('button', { type: 'button', class: 'btn btn-outline btn-tall', onclick: () => openEditSheet(ctx) }, icon('plus', 20, 2.2), t.add),
    importEntry(ctx));
}
