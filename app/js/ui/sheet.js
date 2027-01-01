// Bottom sheets, built on <dialog>: the browser handles the focus trap, Escape and the
// Android back gesture.
import { h, uid } from './dom.js';
import { fr } from '../fr.js';

const open = new Set();

/**
 * Opens a sheet and resolves with the value given to `close(value)`, or null when it is
 * dismissed (cancelled, or closed because the app locks).
 * `build(close)` returns the content, below the title.
 */
export function openSheet(title, build) {
  return new Promise((resolve) => {
    const titleId = uid('sheet');
    const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': titleId });
    let done = false;
    const close = (value = null) => {
      if (done) return;
      done = true;
      open.delete(close);
      dialog.close();
      dialog.remove();
      // The button that opened the sheet may have been redrawn meanwhile.
      if (document.activeElement === document.body) document.querySelector('#app h1')?.focus({ preventScroll: true });
      resolve(value);
    };
    dialog.append(
      h('div', { class: 'sheet-body' }, h('h2', { id: titleId, tabindex: '-1', autofocus: true }, title), build(close)),
    );
    dialog.addEventListener('close', () => close(null));
    document.body.append(dialog);
    open.add(close);
    dialog.showModal();
  });
}

export function closeAllSheets() {
  for (const close of [...open]) close(null);
}

export const hasOpenSheet = () => open.size > 0;

/** Asks before something that cannot be undone. Resolves with true or false. */
export async function confirmSheet({ title, text, action }) {
  const answer = await openSheet(title, (close) =>
    h('div', { class: 'stack' },
      h('p', { class: 'soft' }, text),
      h('button', { type: 'button', class: 'btn btn-danger', onclick: () => close(true) }, action),
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => close(false) }, fr.edit.cancel)));
  return answer === true;
}
