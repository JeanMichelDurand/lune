// The date fields of one period, shared by the edit sheet and the first launch.
import { h, uid } from './dom.js';
import { fr } from '../fr.js';
import { compare, diffDays } from '../core/dates.js';

const LONGEST = 14; // days; after that a period without an end is no longer "in progress"
const END_ERRORS = new Set(['end-before-start', 'period-too-long', 'end-needed']);

/**
 * `period`: { start, end } to correct, or null for a new one.
 * `isLatest(start)`: true when no recorded period starts after `start`; only that one can be
 * in progress. `periodLength`: usual length, to guess whether a recent start is in progress.
 */
export function periodFields({ period = null, today, isLatest, periodLength }) {
  const t = fr.edit;
  const errorId = uid('error');
  const date = (value) => h('input', { type: 'date', id: uid('date'), max: today, value: value ?? '', 'aria-describedby': errorId });
  const start = date(period?.start);
  const end = date(period?.end);
  const ongoing = h('input', { type: 'checkbox', id: uid('ongoing') });
  const error = h('p', { class: 'error', id: errorId, role: 'alert' });
  let touched = false;

  const canBeOngoing = () => {
    if (!start.value || compare(start.value, today) > 0) return false;
    return diffDays(start.value, today) < LONGEST && isLatest(start.value);
  };
  const ongoingRow = h('label', { class: 'check', for: ongoing.id }, ongoing, fr.welcome.inProgressQuestion);
  const endLabel = h('label', { for: end.id });
  const endRow = h('div', { class: 'field' }, endLabel, end);

  function update() {
    const possible = canBeOngoing();
    if (!touched) {
      // Never ticked by itself once an end is known: clearing that date must not reopen the period.
      ongoing.checked = possible && !end.value &&
        (period ? period.end === null : diffDays(start.value, today) < periodLength);
    }
    ongoingRow.hidden = !possible;
    endLabel.textContent = possible ? t.end : t.endOptional;
    endRow.hidden = possible && ongoing.checked;
    end.min = start.value;
  }
  function clearError() {
    error.textContent = '';
    start.removeAttribute('aria-invalid');
    end.removeAttribute('aria-invalid');
  }
  end.addEventListener('input', () => { touched = true; });
  for (const input of [start, end]) input.addEventListener('input', () => { clearError(); update(); });
  ongoing.addEventListener('change', () => { touched = true; clearError(); update(); });
  update();

  return {
    element: h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: start.id }, t.start), start), ongoingRow, endRow, error),
    startValue: () => start.value,
    isBlank: () => !start.value && !end.value && !start.validity.badInput && !end.validity.badInput,
    /** { start, end } or throws an Error whose message is a code of fr.edit.errors. */
    read() {
      if (start.validity.badInput) throw new Error('invalid-date');
      if (!start.value) throw new Error('start-needed');
      const possible = canBeOngoing();
      if (possible && ongoing.checked) return { start: start.value, end: null };
      if (end.validity.badInput) throw Object.assign(new Error('invalid-date'), { field: 'end' });
      if (!end.value && possible) throw new Error('end-needed');
      return { start: start.value, end: end.value || null };
    },
    showError(err) {
      const code = err.message;
      if (code === 'not-saved') { // the dates are right, the storage failed
        error.textContent = t.errors[code];
        return;
      }
      const onEnd = err.field === 'end' || END_ERRORS.has(code) ||
        (code === 'future-date' && compare(start.value, today) <= 0);
      const field = onEnd ? end : start;
      error.textContent = t.errors[code] ?? fr.errors.generic;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    },
  };
}
