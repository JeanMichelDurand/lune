// Messages to the user: a visible one at the bottom of the screen, or one for screen readers
// only. Both regions stay in the page, otherwise aria-live would not be announced.
import { h } from './dom.js';

const SHOWN_MS = 7000;
const visible = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
const spoken = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
let timer = 0;

export function mountMessages() {
  document.body.append(visible, spoken);
}

export function toast(text) {
  clearTimeout(timer);
  visible.replaceChildren(h('span', null, text));
  timer = setTimeout(clearToast, SHOWN_MS);
}

export function clearToast() {
  clearTimeout(timer);
  visible.replaceChildren();
}

export function announce(text) {
  spoken.textContent = text;
}

/** Forgets both messages: they may name a date, so nothing must survive a lock. */
export function clearMessages() {
  clearToast();
  spoken.textContent = '';
}
