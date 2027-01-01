// Entry point: start-up, routing between screens, lock state.
import { fr } from './fr.js';
import { today } from './core/dates.js';
import { validateData } from './core/model.js';
import { computeCycle } from './core/predict.js';
import * as vault from './store/vault.js';
import { h, icon } from './ui/dom.js';
import { mountMessages, clearMessages, toast } from './ui/messages.js';
import { beforeUncover, mountCover } from './ui/cover.js';
import { closeAllSheets, hasOpenSheet } from './ui/sheet.js';
import { homeScreen } from './ui/home.js';
import { calendarScreen } from './ui/calendar.js';
import { historyScreen } from './ui/history.js';
import { shareScreen } from './ui/share-screen.js';
import { pinChangeScreen } from './ui/pin-change.js';
import { showLock, showCorrupt } from './ui/lock-screen.js';
import { showWelcome, firstPeriodsScreen } from './ui/welcome.js';
import { openSharedView } from './ui/share-actions.js';

const LOCK_AFTER_MS = 5 * 60 * 1000;
const root = document.getElementById('app');

// name → { build(ctx), tab: shown with the navigation, live: redrawn when the data changes }
const SCREENS = {
  home: { build: homeScreen, tab: 'today', icon: 'today', live: true },
  calendar: { build: calendarScreen, tab: 'calendar', icon: 'calendar', live: true },
  history: { build: historyScreen, tab: 'history', icon: 'list', live: true },
  share: { build: shareScreen, live: true },
  changePin: { build: pinChangeScreen },
  firstPeriods: { build: firstPeriodsScreen },
};

/**
 * What every screen receives. `data` is null while locked.
 *   data, cycle, today   the decrypted data, computeCycle(data.periods, today), today's date
 *   view                 small display state of a screen (the month shown), cleared on navigation
 *   hasPin               false when the vault opens without a PIN
 *   commit(mutate, { rethrow, retry })  saves mutate(data, today); see below
 *   sync()               takes what another window may have saved; false when that failed
 *   go(screen), lock(), reload()
 */
const ctx = { data: null, cycle: null, today: null, view: {}, hasPin: true, commit, sync, go, lock, reload };
const app = { show, enter, start, showRetry };
let screen = null;
let session = 0; // changes at every lock, so that work in progress does not outlive it

// ---------- Drawing ----------

function show(element, nav = null) {
  root.replaceChildren(...[element, nav].filter(Boolean));
  window.scrollTo(0, 0);
  root.querySelector('h1')?.focus({ preventScroll: true });
}

function navigation() {
  return h('nav', { class: 'tabs' }, Object.entries(SCREENS).filter(([, s]) => s.tab).map(([name, s]) =>
    h('button', { type: 'button', 'aria-current': name === screen ? 'page' : null, onclick: () => go(name) },
      icon(s.icon), h('span', null, fr.nav[s.tab]))));
}

function compute() {
  ctx.today = today();
  ctx.cycle = computeCycle(ctx.data.periods, ctx.today);
}

function draw() {
  compute();
  show(SCREENS[screen].build(ctx), SCREENS[screen].tab ? navigation() : null);
}

/** Redraws after a change of data or of day, without losing the scroll position. */
function refresh() {
  if (!ctx.data) return;
  if (!SCREENS[screen].live) return compute();
  const y = window.scrollY;
  draw();
  window.scrollTo(0, y);
}

// ---------- Routing ----------
// The address never changes. One history entry is added outside the home screen, so that the
// Android back gesture returns to it instead of leaving the app. It holds no data.

let away = false;
let ownBacks = 0;

function go(name) {
  if (!ctx.data) return;
  screen = name;
  ctx.view = {};
  clearMessages();
  draw();
  const nowAway = name !== 'home' && name !== 'firstPeriods';
  if (nowAway && !away) history.pushState(null, '');
  if (!nowAway && away) {
    ownBacks += 1;
    history.back();
  }
  away = nowAway;
}

window.addEventListener('popstate', () => {
  if (ownBacks > 0) {
    ownBacks -= 1;
    return;
  }
  away = false;
  if (ctx.data && screen !== 'home' && screen !== 'firstPeriods') {
    closeAllSheets();
    go('home');
  }
});

// ---------- Data ----------

let queue = Promise.resolve();

/**
 * Saves mutate(data, today), then redraws. Resolves with true once saved. Resolves with false
 * when nothing was saved and the user has been told why (or the app was locked meanwhile).
 * `rethrow`: let the caller show the error thrown by `mutate`, or 'not-saved' when the storage
 * failed (codes of fr.edit.errors).
 * `retry`: after a conflict, apply `mutate` to the data of the other window without asking.
 */
function commit(mutate, options) {
  return enqueue(() => commitNow(mutate, options));
}

function sync() {
  return enqueue(takeStored);
}

function enqueue(task) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

async function commitNow(mutate, { rethrow = false, retry = false } = {}) {
  if (!ctx.data) return false;
  const mine = session;
  let next;
  try {
    next = mutate(ctx.data, today());
  } catch (err) {
    if (rethrow) throw err;
    if (err.message === 'nothing-to-undo') return false; // a second tap: already undone
    toast(fr.edit.errors[err.message] ?? fr.errors.generic);
    return false;
  }
  try {
    await vault.save(next);
  } catch (err) {
    if (mine !== session) return false;
    if (err.message === 'conflict') {
      if (!(await takeStored())) return false;
      if (retry) return commitNow(mutate, { rethrow });
      toast(fr.errors.conflictNotSaved);
    } else if (err.message === 'locked') await start();
    else if (rethrow) throw new Error('not-saved');
    else toast(fr.errors.notSaved); // the screen keeps the old data
    return false;
  }
  if (mine !== session) return false;
  ctx.data = next;
  refresh();
  return true;
}

/** Another window changed the data: take its version and say so. */
async function reload() {
  if (await takeStored()) toast(fr.errors.conflict);
}

/** Replaces the data in memory with what is stored. False when the app is no longer open. */
async function takeStored() {
  if (!ctx.data) return false;
  const mine = session;
  let data;
  try {
    data = await vault.load();
  } catch {
    if (mine === session) await start(); // erased or replaced: begin again from what is there
    return false;
  }
  if (mine !== session) return false;
  try {
    ctx.data = validateData(data, today());
  } catch {
    showUnreadable();
    return false;
  }
  refresh();
  return true;
}

// ---------- Lock ----------

/** Removes every trace of the data from memory and from the page. */
function forget() {
  session += 1;
  vault.lock();
  ctx.data = null;
  ctx.cycle = null;
  ctx.view = {};
  screen = null;
  closeAllSheets();
  clearMessages();
  root.replaceChildren();
}

function lock() {
  forget();
  showLock(app);
}

/**
 * The data was decrypted but breaks a rule, for example because the phone's clock is wrong.
 * It is left untouched: nothing is saved and erasing is not offered here.
 */
const showUnreadable = () => showRetry(fr.errors.unreadable);

function showRetry(text) {
  forget();
  show(h('main', { class: 'screen plain' },
    h('h1', { tabindex: '-1' }, fr.appName),
    h('p', { role: 'alert' }, text),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: start }, fr.errors.retry)));
}

/** The vault is open: shows the app. */
function enter(data, first = 'home') {
  clearMessages();
  try {
    ctx.data = validateData(data, today());
  } catch {
    showUnreadable();
    return;
  }
  vault.requestPersistence().catch(() => {}); // Chrome may accept later what it refused first
  go(first);
}

let hiddenAt = null;
let lockTimer = 0;

/** Also called just before the cover goes, whatever event comes first; a second call does nothing. */
function watchBackground() {
  clearTimeout(lockTimer);
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    lockTimer = setTimeout(lockIfOpen, LOCK_AFTER_MS);
    return;
  }
  const hiddenFor = hiddenAt === null ? 0 : Date.now() - hiddenAt;
  hiddenAt = null;
  // A negative time means that the clock was changed: lock as well.
  if (hiddenFor > LOCK_AFTER_MS || hiddenFor < 0) lockIfOpen();
  newDay();
}

function lockIfOpen() {
  if (ctx.data && ctx.hasPin) lock();
}

/** The app can stay open past midnight. */
function newDay() {
  if (ctx.data && ctx.today !== today() && !hasOpenSheet()) refresh();
}
setInterval(newDay, 30000);

// ---------- Start-up ----------

// Resolves with true once a shared view is on screen.
let sharedView = Promise.resolve(false);

async function start() {
  forget();
  const mine = session;
  // A share link comes first: the partner's phone has no vault and must see no PIN screen.
  sharedView = openSharedView(root);
  // One can also arrive while the vault is being read: nothing may then be drawn over it.
  const overtaken = async () => (await sharedView) || mine !== session;
  if (await overtaken()) return;
  try {
    const present = await vault.exists();
    const hasPin = present && (await vault.lockKind()) !== 'none';
    if (await overtaken()) return;
    if (!present) return showWelcome(app);
    ctx.hasPin = hasPin;
    if (hasPin) return showLock(app);
  } catch {
    if (await overtaken()) return;
    return showRetry(fr.errors.storage);
  }
  try {
    const data = await vault.unlock();
    if (await overtaken()) return;
    enter(data);
  } catch (err) {
    if (await overtaken()) return;
    // Only damaged data leads to the screen that offers to erase.
    if (err.message === 'corrupt') showCorrupt(app);
    else showRetry(err.message === 'unsupported-version' ? fr.errors.unknownFormat : fr.errors.storage);
  }
}

async function openLink() {
  // A link opened while the app is already running does not reload the page.
  sharedView = openSharedView(root);
  if (await sharedView) {
    const view = [...root.childNodes];
    forget();
    root.replaceChildren(...view);
  }
}

// Draws nothing inside another page, which could trick the user into tapping.
if (window.top === window.self) {
  document.addEventListener('visibilitychange', watchBackground);
  window.addEventListener('hashchange', openLink);
  mountMessages();
  beforeUncover(watchBackground);
  mountCover();
  start();
}
