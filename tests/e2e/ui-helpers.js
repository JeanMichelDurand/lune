// Steps shared by the interface tests. Every date below is invented.
import { readdirSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openApp } from './helpers.js';

export const PIN = '135790';
export const PASSPHRASE = 'nuage lampe tortue granit';

/** The history of the mockups. */
export const MOCKUP_HISTORY = [
  ['2026-12-15', '2026-12-19'],
  ['2026-11-17', '2026-11-21'],
  ['2026-10-19', '2026-10-22'],
  ['2026-09-22', '2026-09-26'],
  ['2026-08-25', '2026-08-29'],
];

/** "Dernier jour", followed by "(facultatif)" when it is optional. */
export const LAST_DAY = /^Dernier jour/;

export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const at = (date, time = '10:00:00') => `${date}T${time}+01:00`;

export async function typePin(page, pin = PIN) {
  for (const digit of pin) await button(page, `Chiffre ${digit}`).tap();
}

export async function heading(page, name) {
  await page.getByRole('heading', { name, exact: true, level: 1 }).waitFor();
}

/** From the welcome screen to the step that asks for past periods. */
export async function createPin(page, pin = PIN) {
  await button(page, 'Commencer').tap();
  await heading(page, 'Choisissez un code à 6 chiffres');
  await typePin(page, pin);
  await heading(page, 'Confirmez votre code');
  await typePin(page, pin);
  await heading(page, 'Vos dernières règles');
}

/** Fills the past periods, [start, end] with the most recent first; end null = in progress. */
export async function enterPeriods(page, periods) {
  for (const [i, [start, end]] of periods.entries()) {
    if (i > 0) await button(page, 'Ajouter des règles plus anciennes').tap();
    const form = page.locator('section.card').nth(i);
    await form.getByLabel('Premier jour').fill(start);
    const ongoing = form.getByLabel('Ces règles sont encore en cours');
    if (await ongoing.isVisible()) await ongoing.setChecked(end === null);
    if (end) await form.getByLabel(LAST_DAY).fill(end);
  }
  await button(page, 'Terminer').tap();
  await page.locator('.home').waitFor();
}

/** A new phone: the app on its welcome screen on `date`. `options` are those of openApp. */
export async function openAppAt(date, options = {}) {
  const app = await openApp({ now: at(date), ...options });
  app.page.setDefaultTimeout(10000); // a failure shows quickly
  await app.page.goto(app.url);
  await button(app.page, 'Commencer').waitFor();
  return app;
}

/**
 * Serves a changed copy of a source file, for states that the real modules cannot reach yet.
 * `change(source)` must change it, otherwise the test would prove nothing.
 * The app must be open with `serviceWorkers: 'block'`: the offline cache would answer first.
 */
export async function patchModule(app, file, change) {
  const source = await readFile(new URL(`../../app/js/${file}`, import.meta.url), 'utf8');
  const body = change(source);
  if (body === source) throw new Error(`nothing changed in ${file}`);
  await app.context.route(`**/js/${file}`, (route) => route.fulfill({ body, contentType: 'text/javascript' }));
}

/** Opens the app on `date` and goes through the first launch. `options` are those of openApp. */
export async function launched(date, periods = [], options = {}) {
  const app = await openApp({ now: at(date), ...options });
  app.page.setDefaultTimeout(10000); // a failure shows quickly
  try {
    await app.page.goto(app.url);
    await createPin(app.page);
    if (periods.length) await enterPeriods(app.page, periods);
    else await button(app.page, 'Plus tard').tap();
    await app.page.locator('.home').waitFor();
  } catch (err) {
    await app.close().catch(() => {});
    throw err;
  }
  return app;
}

/** Runs `body(app)` and always closes the app, which also fails on any external request. */
export async function using(opening, body) {
  const app = await opening;
  try {
    await body(app);
  } finally {
    await app.close();
  }
}

/** Reopens the app on another day, as a cold start. */
export async function reopen(app, date, pin = PIN) {
  await app.page.clock.setFixedTime(new Date(at(date)));
  await app.page.reload();
  await heading(app.page, 'Entrez votre code');
  await typePin(app.page, pin);
  await app.page.locator('.home').waitFor();
}

/** Simulates the app going to the background and coming back `seconds` later. */
export async function background(app, seconds) {
  const set = (state) => app.page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await set('hidden');
  const now = await app.page.evaluate(() => Date.now());
  await app.page.clock.setFixedTime(new Date(now + seconds * 1000));
  await set('visible');
}

/** Waits until the page is served offline; fails after the default time limit otherwise. */
export const installed = (page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');

const APP = fileURLToPath(new URL('../../app/', import.meta.url));
/** The files of the app that are kept offline: all of them but sw.js. */
export const appFiles = () => readdirSync(APP, { recursive: true })
  .filter((name) => statSync(path.join(APP, name)).isFile() && name !== 'sw.js')
  .map((name) => name.split(path.sep).join('/'))
  .sort();

export const bodyText = (page) => page.evaluate(() => document.body.innerText);
