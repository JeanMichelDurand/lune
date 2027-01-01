// The 6-digit keypad. The digits stay in this closure: never in the page, never stored.
import { h, icon } from './dom.js';
import { fr } from '../fr.js';
import { announce } from './messages.js';

const LENGTH = 6;

/**
 * A full-screen PIN step. `onPin(pin)` receives the six digits; while the promise it returns
 * is pending the keypad is busy, and `onBusy` is told so. `footer` holds extra elements.
 * Returns { element, say(message), ask({ title, text, notice }), block(boolean) }.
 */
export function pinPad({ onPin, onBusy = () => {}, footer = [] }) {
  const t = fr.pin;
  let digits = '';
  let busy = false;
  let blocked = false;

  const title = h('h1', { tabindex: '-1' });
  const text = h('p', { class: 'soft' });
  const notice = h('p', { class: 'notice-box' });
  const message = h('p', { class: 'pin-message', role: 'alert' });
  const dots = h('div', { class: 'pin-dots', role: 'img' },
    Array.from({ length: LENGTH }, () => h('span')));
  const key = (label, content, action, look = '') => h('button', {
    type: 'button', class: `pin-key${look}`, 'aria-label': label, onclick: action,
  }, content);
  const digitKey = (n) => key(t.digit(n), String(n), () => add(String(n)));
  const pad = h('div', { class: 'pin-pad' },
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digitKey),
    h('span'), digitKey(0), key(t.erase, icon('erase', 26), erase, ' pin-erase'));

  function draw() {
    dots.setAttribute('aria-label', t.progress(digits.length));
    [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i < digits.length));
    dots.classList.toggle('busy', busy);
    onBusy(busy);
    for (const button of pad.querySelectorAll('button')) button.setAttribute('aria-disabled', String(busy || blocked));
  }
  async function add(digit) {
    if (busy || blocked || digits.length === LENGTH) return;
    message.textContent = '';
    digits += digit;
    busy = digits.length === LENGTH;
    draw();
    if (!busy) return;
    const pin = digits;
    // Let the sixth dot appear before the key derivation starts.
    await new Promise((resolve) => setTimeout(resolve, 120));
    try {
      await onPin(pin);
    } finally {
      digits = '';
      busy = false;
      draw();
    }
  }
  function erase() {
    if (busy || blocked) return;
    digits = digits.slice(0, -1);
    draw();
  }

  const element = h('main', {
    class: 'screen pin',
    onkeydown: (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (/^[0-9]$/.test(e.key)) add(e.key);
      else if (e.key === 'Backspace') erase();
    },
  }, h('div', { class: 'pin-head' }, title, text, dots, message), pad, notice, h('div', { class: 'pin-foot' }, footer));
  draw();

  return {
    element,
    /** `quiet`: shown but not read out, for a text that changes every second. */
    say(words, quiet = false) {
      message.setAttribute('aria-live', quiet ? 'off' : 'assertive');
      message.textContent = words;
    },
    ask(step) {
      title.textContent = step.title;
      text.textContent = step.text ?? '';
      text.hidden = !step.text;
      notice.textContent = step.notice ?? '';
      notice.hidden = !step.notice;
      if (element.isConnected) title.focus({ preventScroll: true });
    },
    block(value) { blocked = value; draw(); },
  };
}

/** Counts down the waiting time imposed by the vault after wrong attempts. */
export function waitOn(pad, seconds) {
  // Counted from the clock: timers stop while the phone sleeps.
  const startedAt = Date.now();
  pad.block(true);
  announce(fr.pin.wait(Math.ceil(seconds)));
  const tick = () => {
    const spent = (Date.now() - startedAt) / 1000;
    const left = Math.ceil(seconds - spent);
    // A clock set backwards also ends the count: the vault decides at the next attempt.
    if (left <= 0 || spent < 0 || !pad.element.isConnected) {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      pad.block(false);
      pad.say('');
      return;
    }
    pad.say(fr.pin.wait(left), true);
  };
  const timer = setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick);
  tick();
}

/**
 * The two steps that choose a PIN. Returns the function to use as `onPin` from now on; it
 * calls `onChosen(pin)` once both entries match.
 */
export function choosePin(pad, onChosen) {
  const t = fr.pin;
  let first = null;
  const begin = () => { first = null; pad.ask({ title: t.createTitle, text: t.createText, notice: t.unrecoverable }); };
  begin();
  return async (pin) => {
    if (first === null) {
      first = pin;
      pad.ask({ title: t.confirmTitle, notice: t.unrecoverable });
    } else if (pin !== first) {
      begin();
      pad.say(t.mismatch);
    } else {
      await onChosen(pin);
    }
  };
}
