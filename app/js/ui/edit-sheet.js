// The sheet that adds, corrects or deletes one period.
import { h } from './dom.js';
import { fr, dateRange, dayMonth } from '../fr.js';
import { compare } from '../core/dates.js';
import { upsertPeriod, removePeriod } from '../core/model.js';
import { openSheet, confirmSheet } from './sheet.js';
import { periodFields } from './period-fields.js';
import { toast } from './messages.js';

/** `originalStart` identifies the period to correct; without it the sheet adds one. */
export async function openEditSheet(ctx, originalStart) {
  const t = fr.edit;
  const { data, cycle, today } = ctx;
  const period = originalStart ? data.periods.find((p) => p.start === originalStart) : null;

  const message = await openSheet(period ? t.titleEdit : t.titleAdd, (close) => {
    const fields = periodFields({
      period, today, periodLength: cycle.periodLength,
      isLatest: (start) => data.periods.every((p) => p === period || compare(p.start, start) <= 0),
    });
    async function save() {
      try {
        const value = fields.read();
        // false: not saved for a reason already shown (reloaded data) or because of a lock.
        close((await ctx.commit((d, now) => upsertPeriod(d, value, now, period?.start), { rethrow: true })) ? t.saved : null);
      } catch (err) {
        fields.showError(err);
      }
    }
    async function remove() {
      const sure = await confirmSheet({
        title: period.end ? dateRange(period.start, period.end) : dayMonth(period.start, true),
        text: t.removeConfirm, action: t.remove,
      });
      if (!sure) return;
      try {
        close((await ctx.commit((d) => removePeriod(d, period.start), { rethrow: true })) ? t.removed : null);
      } catch (err) {
        fields.showError(err);
      }
    }
    return h('div', { class: 'stack' }, fields.element,
      h('button', { type: 'button', class: 'btn btn-primary', onclick: save }, t.save),
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => close() }, t.cancel),
      period && h('button', { type: 'button', class: 'link link-danger', onclick: remove }, t.remove));
  });
  if (message) toast(message);
}
