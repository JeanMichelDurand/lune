// The read-only view opened from a share link. It never touches the vault and stores nothing:
// the link and the snapshot live only in the closure of openPartnerView, until the page reloads.
import { h, icon, uid } from './dom.js';
import { fr, titleDate, dateRange } from '../fr.js';
import { compare, diffDays, today } from '../core/dates.js';
import { projectCycle } from '../core/predict.js';
import { isShareFragment, readShareFragment, openShare } from '../share/link.js';
import { cycleRing, emptyRing, ringLegend } from './ring.js';

const NEW_DAY_CHECK_MS = 30000;
let current = null; // AbortController of the view on screen

/** See openSharedView in share-actions.js. */
export function openPartnerView(root) {
  if (!isShareFragment(location.hash)) return false;
  const envelope = readShareFragment(location.hash);
  // At once, and without the query that some messaging apps add to a link.
  history.replaceState(null, '', location.pathname);

  current?.abort(); // a second link replaces the first one
  const view = new AbortController();
  const { signal } = view;
  current = view;

  const show = (element) => {
    root.replaceChildren(element);
    window.scrollTo(0, 0);
    // Later: at `hashchange`, main.js first locks the app, then puts this element back.
    setTimeout(() => { if (!signal.aborted) element.querySelector('h1')?.focus({ preventScroll: true }); });
  };
  // Reloading forgets everything, then starts the app normally: with the PIN if there is one.
  const leave = () => {
    view.abort();
    root.replaceChildren();
    location.reload();
  };
  // The back gesture, when the app was already open before the link.
  window.addEventListener('popstate', () => { if (!isShareFragment(location.hash)) leave(); }, { signal });

  if (!envelope) show(damagedScreen(leave));
  else {
    show(passphraseScreen({
      leave,
      async submit(passphrase) {
        let snapshot;
        try {
          snapshot = await openShare(envelope, passphrase);
        } catch (err) {
          if (signal.aborted) return;
          if (err.message !== 'bad-format') throw err;
          return show(damagedScreen(leave));
        }
        if (!signal.aborted) present(snapshot);
      },
    }));
  }
  return true;

  function present(snapshot) {
    let day = today();
    show(sharedScreen(snapshot, day, leave));
    const refresh = () => {
      if (day === today()) return;
      day = today();
      show(sharedScreen(snapshot, day, leave));
    };
    document.addEventListener('visibilitychange', refresh, { signal });
    const timer = setInterval(refresh, NEW_DAY_CHECK_MS);
    signal.addEventListener('abort', () => clearInterval(timer));
  }
}

const leaveButton = (leave) => h('button', { type: 'button', class: 'link', onclick: leave }, fr.partner.close);

function damagedScreen(leave) {
  const t = fr.partner;
  return h('main', { class: 'screen plain' },
    h('h1', { tabindex: '-1' }, t.unlockTitle),
    h('p', { role: 'alert' }, t.badLink),
    leaveButton(leave));
}

function passphraseScreen({ submit, leave }) {
  const t = fr.partner;
  const error = h('p', { class: 'error', id: uid('error'), role: 'alert' });
  const input = h('input', {
    type: 'password', id: uid('pass'), autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
    'aria-describedby': error.id, oninput: () => { error.textContent = ''; },
    onkeydown: (e) => { if (e.key === 'Enter') go(); },
  });
  const reveal = h('input', {
    type: 'checkbox', id: uid('show'), onchange: () => { input.type = reveal.checked ? 'text' : 'password'; },
  });
  const button = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => go() }, t.open);

  async function go() {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = fr.busy;
    error.textContent = '';
    try {
      if (input.value.trim() === '') throw new Error('bad-passphrase');
      await submit(input.value);
      input.value = '';
    } catch (err) {
      error.textContent = err.message === 'bad-passphrase' ? t.badPassphrase : fr.errors.generic;
      button.disabled = false;
      button.textContent = t.open;
      input.focus();
    }
  }

  return h('main', { class: 'screen plain' },
    h('h1', { tabindex: '-1' }, t.unlockTitle),
    h('p', { class: 'soft' }, t.unlockText),
    h('div', { class: 'field' }, h('label', { for: input.id }, fr.passphrase.label), input),
    h('label', { class: 'check', for: reveal.id }, reveal, fr.passphrase.show),
    error,
    button,
    leaveButton(leave));
}

/** Mockup 6, with the partner's current date. */
function sharedScreen(snapshot, day, leave) {
  const t = fr.partner;
  const { sharedOn, lastStart, lastEnd, cycleLength, periodLength, margin } = snapshot;
  return h('main', { class: 'screen partner' },
    h('header', null,
      h('div', { class: 'eyebrow' }, fr.home.eyebrow),
      h('h1', { tabindex: '-1' }, titleDate(day))),
    h('div', { class: 'info' }, icon('eye'),
      // Shared "tomorrow" in another time zone: here, that moment was today.
      h('div', null, h('strong', null, t.readOnly), ` ${t.sharedOn(compare(sharedOn, day) > 0 ? day : sharedOn)}`)),
    content(),
    h('div', { class: 'partner-foot' },
      h('p', { class: 'soft' }, `${t.notice} ${t.contraception}`),
      leaveButton(leave)));

  function content() {
    const only = (text) => [emptyRing(), h('p', { class: 'card', role: 'status' }, text)];
    // More than a time zone apart: this phone's clock is wrong, so no day can be counted.
    if (diffDays(day, sharedOn) > 1) return only(t.wrongClock);
    const last = { start: lastStart, end: lastEnd };
    const cycle = projectCycle({ last, cycleLength, periodLength, margin }, day);
    const { next, nextFertile } = cycle;
    // The link may simply be old: never say, or let the day count say, that the period is late.
    if (next.status === 'late' || next.status === 'stale') return only(t.outdated);
    // Nobody can tell this phone that the period ended: trust its usual length only.
    const inProgress = cycle.inProgress && cycle.cycleDay <= periodLength;
    const row = (label, value) => h('div', null, h('dt', null, label), h('dd', null, value));
    return [
      cycleRing({ ...cycle, last, cycleLength, periodLength, periodDay: inProgress ? cycle.periodDay : null }),
      ringLegend(),
      h('dl', { class: 'card facts' },
        inProgress && row(fr.home.legendPeriod, t.inProgress),
        row(t.nextPeriod, next.status === 'due' ? fr.home.todayOrSoon : t.around(next.start)),
        nextFertile && row(t.nextFertile, dateRange(nextFertile.fertileStart, nextFertile.fertileEnd))),
    ];
  }
}
