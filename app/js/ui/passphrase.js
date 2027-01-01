// The sheet that asks for a passphrase, to choose one (typed twice) or to open a file.
import { h, uid } from './dom.js';
import { fr } from '../fr.js';
import { openSheet } from './sheet.js';

const MIN_LENGTH = 12;
// Counted after the normalisation of CRYPTO.md, so that padding with spaces does not help.
const lengthOf = (text) => [...text.normalize('NFKC').trim()].length;

/**
 * `use(passphrase)` does the work and returns the result, which the sheet resolves with.
 * When it throws Error('bad-passphrase') the sheet stays open and says so; any other error
 * closes the sheet and is rethrown. `wrong` replaces the usual text in that case: a damaged
 * file cannot be told from a wrong passphrase. Resolves with null when the user gives up.
 */
export async function askPassphrase({ title, text, choose, use, wrong = fr.share.badPassphrase }) {
  const t = fr.passphrase;
  let failure = null;
  const result = await openSheet(title, (close) => {
    const errorId = uid('error');
    const error = h('p', { class: 'error', id: errorId, role: 'alert' });
    const field = (label) => {
      // one-time-code: otherwise Chrome may offer to save the secret in the Google account.
      const input = h('input', {
        type: 'password', id: uid('pass'), autocomplete: 'one-time-code', autocapitalize: 'none', spellcheck: 'false',
        'aria-describedby': errorId, oninput: () => { error.textContent = ''; },
        onkeydown: (e) => { if (e.key === 'Enter') submit(); },
      });
      return { input, row: h('div', { class: 'field' }, h('label', { for: input.id }, label), input) };
    };
    const first = field(t.label);
    const second = choose ? field(t.confirm) : null;
    const inputs = [first, second].filter(Boolean).map((f) => f.input);
    const show = h('input', {
      type: 'checkbox', id: uid('show'),
      onchange: () => { for (const input of inputs) input.type = show.checked ? 'text' : 'password'; },
    });
    const ok = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => submit() }, t.ok);

    function refuse(message, input) {
      error.textContent = message;
      input.focus();
    }
    async function submit() {
      if (ok.disabled) return;
      const passphrase = first.input.value;
      if (choose && lengthOf(passphrase) < MIN_LENGTH) return refuse(t.tooShort, first.input);
      if (choose && passphrase !== second.input.value) return refuse(t.mismatch, second.input);
      if (lengthOf(passphrase) === 0) return refuse(fr.share.badPassphrase, first.input);
      ok.disabled = true;
      ok.textContent = fr.busy;
      try {
        close(await use(passphrase));
      } catch (err) {
        if (err.message !== 'bad-passphrase') {
          failure = err;
          return close();
        }
        ok.disabled = false;
        ok.textContent = t.ok;
        refuse(wrong, first.input);
      }
    }

    return h('div', { class: 'stack' },
      text && h('p', { class: 'soft' }, text),
      first.row,
      choose && h('p', { class: 'hint' }, t.hint),
      second?.row,
      h('label', { class: 'check', for: show.id }, show, t.show),
      error,
      choose && h('p', { class: 'notice-box' }, t.unrecoverable),
      ok,
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => close() }, t.cancel));
  });
  if (failure) throw failure;
  return result;
}
