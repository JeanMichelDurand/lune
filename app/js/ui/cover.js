// Hides the app while it is not in use, for the preview that Android shows among the recent
// apps. Best effort: a web page cannot guarantee it (ARCHITECTURE.md).
// Nothing is removed, blurred or made invisible to the browser: an open date picker, file
// picker, share sheet or keyboard keeps its field, and the screen comes back as it was.
import { h, icon } from './dom.js';

const CHECK_MS = 500;
const page = document.documentElement;
const checks = new Set();
let timer = 0;

/** `check` runs before the cover goes: it locks the app when the time has passed. */
export function beforeUncover(check, signal) {
  checks.add(check);
  signal?.addEventListener('abort', () => checks.delete(check));
}

const isCovered = () => page.classList.contains('covered');

function cover() {
  if (isCovered()) return;
  page.classList.add('covered');
  // In case the browser does not say that the app is back.
  timer = setInterval(() => { if (document.hasFocus()) uncover(); }, CHECK_MS);
}

function uncover() {
  if (!isCovered() || document.visibilityState === 'hidden') return;
  for (const check of [...checks]) check();
  clearInterval(timer);
  page.classList.remove('covered');
}

/** A tap on the cover only removes it: it must not reach a button that nobody sees. */
function swallow(event) {
  if (!isCovered() || !event.isTrusted) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.type === 'click') uncover();
}

export function mountCover() {
  document.body.append(h('div', { class: 'cover', 'aria-hidden': 'true' }, icon('moon', 72, 1.5)));
  const onVisibility = () => (document.visibilityState === 'hidden' ? cover() : uncover());
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', cover);
  window.addEventListener('pagehide', cover);
  window.addEventListener('focus', uncover);
  window.addEventListener('pageshow', uncover);
  for (const type of ['pointerdown', 'pointerup', 'click']) window.addEventListener(type, swallow, { capture: true });
  onVisibility(); // the app may open in the background
}
