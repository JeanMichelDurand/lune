// First launch: welcome, PIN, last periods; or restore a backup, then PIN.
import { h, icon } from './dom.js';
import { fr } from '../fr.js';
import { emptyData, upsertPeriod } from '../core/model.js';
import { compare } from '../core/dates.js';
import * as vault from '../store/vault.js';
import { pinPad, choosePin } from './pin-pad.js';
import { readBackupFile } from './backup-file.js';
import { periodFields } from './period-fields.js';
import { importEntry } from './import-entry.js';
import { confirmSheet } from './sheet.js';
import { toast } from './messages.js';

/** `app`: { show(element), enter(data, screen), start() } from main.js. */
export function showWelcome(app) {
  const t = fr.welcome;
  async function restore() {
    const data = await readBackupFile();
    if (data) showPinChoice(app, data, () => { app.enter(data); toast(fr.share.restoreDone); });
  }
  app.show(h('main', { class: 'screen welcome' },
    h('div', { class: 'welcome-head' },
      h('div', { class: 'welcome-moon' }, icon('moon', 72, 1.5)),
      h('h1', { tabindex: '-1' }, t.title),
      h('p', null, t.text)),
    h('div', { class: 'info' }, icon('lock'), h('div', null, t.privacy)),
    h('div', { class: 'stack' },
      h('button', {
        type: 'button', class: 'btn-main',
        onclick: () => { const data = emptyData(); showPinChoice(app, data, () => app.enter(data, 'firstPeriods')); },
      }, t.begin),
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: restore }, t.restore))));
}

function showPinChoice(app, data, onCreated) {
  // While the vault is being created it is too late to cancel: it would exist all the same.
  let busy = false;
  const cancel = h('button', { type: 'button', class: 'link', onclick: () => { if (!busy) showWelcome(app); } }, fr.pin.cancel);
  const pad = pinPad({
    onPin: (pin) => step(pin),
    onBusy: (value) => { busy = value; cancel.setAttribute('aria-disabled', String(value)); },
    footer: [cancel],
  });
  const step = choosePin(pad, async (pin) => {
    if (!pad.element.isConnected) return; // cancelled during the last digit
    try {
      await vault.create(pin, data);
    } catch (err) {
      if (!pad.element.isConnected) return;
      await app.start(); // another window may have finished the first launch
      toast(err.message === 'conflict' ? fr.errors.conflict : fr.errors.storage);
      return;
    }
    if (pad.element.isConnected) onCreated();
  });
  app.show(pad.element);
}

/** The step after the PIN: the vault is open, the dates can be skipped. */
export function firstPeriodsScreen(ctx) {
  const t = fr.welcome;
  const { today, cycle } = ctx;
  const forms = [];
  const list = h('div', { class: 'stack' });

  function addForm() {
    const form = { element: null, fields: null };
    form.fields = periodFields({
      today, periodLength: cycle.periodLength,
      isLatest: (start) => forms.every((f) => f === form || !f.start() || compare(f.start(), start) <= 0),
    });
    form.start = form.fields.startValue;
    forms.push(form);
    form.element = h('section', { class: 'card' }, form.fields.element);
    list.append(form.element);
    return form;
  }
  let current = null; // the form that an error is about
  /** The change that adds the typed dates, or null without any. Throws like `fields.read()`. */
  function typedDates() {
    const entries = [];
    for (const { fields } of forms) {
      current = fields;
      if (!fields.isBlank()) entries.push({ fields, value: fields.read() });
    }
    return entries.length === 0 ? null : (data, now) =>
      entries.reduce((d, entry) => {
        current = entry.fields;
        return upsertPeriod(d, entry.value, now);
      }, data);
  }
  async function finish() {
    try {
      const change = typedDates();
      if (!change || (await ctx.commit(change, { rethrow: true }))) ctx.go('home');
    } catch (err) {
      current.showError(err);
    }
  }
  /** An import saves the typed dates with it: they must be right before it starts. */
  function beforeImport() {
    try {
      const change = typedDates() ?? ((data) => data);
      change(ctx.data, ctx.today);
      return change;
    } catch (err) {
      current.showError(err);
      return null;
    }
  }
  async function skip() {
    const typed = forms.some(({ fields }) => !fields.isBlank());
    if (typed && !(await confirmSheet({ title: t.skipTitle, text: t.skipText, action: t.skipConfirm }))) return;
    ctx.go('home');
  }
  addForm();

  return h('main', { class: 'screen first' },
    h('h1', { tabindex: '-1' }, t.pastTitle),
    h('p', { class: 'soft' }, t.pastText),
    list,
    h('button', {
      type: 'button', class: 'btn btn-outline', onclick: () => addForm().element.querySelector('input').focus(),
    }, icon('plus', 20, 2.2), t.pastAdd),
    importEntry(ctx, () => ctx.go('home'), { before: beforeImport }),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: finish }, t.pastDone),
    h('button', { type: 'button', class: 'btn btn-quiet', onclick: skip }, t.pastSkip));
}
