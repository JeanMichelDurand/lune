// The import sheet (docs/contracts/IMPORT.md, "Screens"): file, password, preview, confirmation.
// A single sheet stays open for all the steps: once it is closed, by the user or by the lock,
// whatever is still running is dropped.
import { h, uid } from './dom.js';
import { fr } from '../fr.js';
import { today } from '../core/dates.js';
import { mergePeriods } from '../core/model.js';
import { readImportFile } from '../import/index.js';
import { MAX_INPUT } from '../import/zip.js';
import { chooseFile } from './backup-file.js';
import { openSheet } from './sheet.js';
import { toast } from './messages.js';

/** `change` adds to the data what the calling screen has not saved yet (import-entry.js). */
export async function openImportSheet(ctx, onDone, change) {
  const t = fr.import;
  let open = true;
  let bytes = null; // kept only while the password is asked
  let clearPassword = () => {};
  const forget = () => {
    bytes = null;
    clearPassword();
  };

  await openSheet(t.title, (close) => {
    const body = h('div', { class: 'stack' });
    const button = (look, text, onclick) => h('button', { type: 'button', class: `btn ${look}`, onclick }, text);
    const cancel = (text = t.cancel) => button('btn-quiet', text, () => close());
    const errorLine = (code) =>
      h('p', { class: 'error', id: uid('error'), role: 'alert' }, code && (t.errors[code] ?? fr.errors.generic));

    /** Runs `work` once at a time, with the button showing that it is busy. */
    async function busy(node, work) {
      if (node.disabled) return;
      const text = node.textContent;
      node.disabled = true;
      node.textContent = fr.busy;
      try {
        await work();
      } finally {
        node.disabled = false;
        node.textContent = text;
      }
    }

    // ---------- 1. The file ----------

    function askFile(code) {
      forget();
      const choose = button('btn-primary', t.choose, async () => {
        const file = await chooseFile();
        if (file && open) await busy(choose, () => readFile(file));
      });
      body.replaceChildren(
        h('p', { class: 'soft' }, t.text), h('p', { class: 'soft' }, t.onlyDates), errorLine(code), choose, cancel());
      if (code) choose.focus();
    }

    async function readFile(file) {
      if (file.size > MAX_INPUT) return askFile('too-large');
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        if (open) askFile('bad-zip'); // the phone could not give the file
        return;
      }
      if (open) await read();
      else forget();
    }

    /** Shows the next step. Resolves with false when the password is wrong. */
    async function read(password) {
      try {
        const result = await readImportFile(bytes, { password, today: today() });
        if (open) preview(result);
      } catch (err) {
        if (!open) return true;
        if (err.message === 'bad-password') return false;
        if (err.message === 'password-required') askPassword();
        else askFile(err.message);
      }
      return true;
    }

    // ---------- 2. The password ----------

    function askPassword() {
      const error = errorLine();
      const input = h('input', {
        type: 'password', id: uid('password'), autocomplete: 'one-time-code', autocapitalize: 'none', spellcheck: 'false',
        'aria-describedby': error.id, oninput: () => { error.textContent = ''; },
        onkeydown: (e) => { if (e.key === 'Enter') submit(); },
      });
      clearPassword = () => { input.value = ''; };
      const show = h('input', {
        type: 'checkbox', id: uid('show'), onchange: () => { input.type = show.checked ? 'text' : 'password'; },
      });
      const ok = button('btn-primary', t.open, () => submit());
      const submit = () => busy(ok, async () => {
        // Pasting from a message often adds a space.
        const password = input.value.trim();
        if (password && (await read(password))) return;
        error.textContent = t.errors['bad-password'];
        input.focus();
      });
      body.replaceChildren(
        h('p', { class: 'soft' }, t.passwordText),
        h('div', { class: 'field' }, h('label', { for: input.id }, t.passwordTitle), input),
        h('label', { class: 'check', for: show.id }, show, t.showPassword),
        error, ok, cancel());
      input.focus();
    }

    // ---------- 3. What was found ----------

    function preview({ periods, unknownCount }) {
      forget();
      const merge = (data, now) => mergePeriods(change(data, now), periods, now);
      const { added, completed } = merge(ctx.data, today());
      const nothing = added + completed === 0;
      const hasTyped = change(ctx.data, today()) !== ctx.data;
      const found = h('p', { class: 'card-strong import-found', tabindex: '-1' }, t.found(periods.length));
      const error = errorLine();
      const back = cancel();
      const ok = button('btn-primary', t.confirm, () => busy(ok, async () => {
        error.textContent = '';
        // Once the save runs it cannot be cancelled: neither the button nor Escape may suggest it.
        const dialog = body.closest('dialog');
        const stay = (e) => e.preventDefault();
        dialog.addEventListener('cancel', stay);
        back.disabled = true;
        try {
          const saved = await ctx.commit((data, now) => merge(data, now).data, { rethrow: true });
          close(); // not saved: the reason is already shown, or the app is locked
          if (!saved) return;
          onDone();
          toast(t.done);
        } catch (err) {
          error.textContent = fr.edit.errors[err.message] ?? fr.errors.generic;
        } finally {
          dialog.removeEventListener('cancel', stay);
          back.disabled = false;
        }
      }));
      body.replaceChildren(
        h('section', { class: 'card import-summary' },
          found,
          h('p', { class: 'soft' }, t.span(periods[0].start, periods.at(-1).lastDay)),
          h('ul', null,
            (added > 0 || nothing) && h('li', null, t.added(added)),
            completed > 0 && h('li', null, t.completed(completed)),
            unknownCount > 0 && h('li', null, t.unknown(unknownCount)))),
        hasTyped && !nothing ? h('p', { class: 'soft' }, t.typedToo) : '',
        h('p', { class: 'soft' }, t.onlyDates),
        error, ...(nothing ? [cancel(t.close)] : [ok, back]));
      found.focus();
    }

    askFile();
    return body;
  });
  open = false;
  forget();
}
