// What the browser and Android do around the app (ARCHITECTURE.md). All data is invented.
import assert from 'node:assert/strict';
import { test } from './test.js';
import { openApp } from './helpers.js';
import { MOCKUP_HISTORY, PASSPHRASE, at, button, heading, launched, using } from './ui-helpers.js';
import { buildShareLink } from '../../app/js/share/link.js';

const fire = (page, type) => page.evaluate((name) => { window.dispatchEvent(new Event(name)); }, type);
const isCovered = (page) => page.locator('.cover').isVisible();

/** Only what the test does may remove the cover: the page then never claims to have the focus. */
const withoutFocus = (page) => page.evaluate(() => { document.hasFocus = () => false; });

/** Goes to the background `seconds` ago, then fires `type` alone. Returns what is there at once. */
async function comeBack(page, seconds, type) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await isCovered(page), true);
  await fire(page, 'focus'); // still hidden: too early
  assert.equal(await isCovered(page), true);
  const now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(new Date(now + seconds * 1000));
  return page.evaluate((name) => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    const seen = [];
    const { classList } = document.documentElement;
    const remove = classList.remove;
    // What is behind the cover at the very moment it goes.
    classList.remove = (...names) => { seen.push(document.querySelector('h1').textContent); remove.apply(classList, names); };
    (name === 'visibilitychange' ? document : window).dispatchEvent(new Event(name));
    delete classList.remove;
    return { seen, covered: classList.contains('covered') };
  }, type);
}

test('the cover hides every screen in the same way, sheets included, and nothing is lost', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await withoutFocus(page);
    const pictures = [];
    const coverThen = async (event, back) => {
      await fire(page, event);
      pictures.push((await page.screenshot()).toString('base64'));
      await fire(page, back);
      assert.equal(await isCovered(page), false, back);
    };
    await coverThen('blur', 'focus');
    await button(page, 'Elles ont commencé un autre jour\u00a0?').tap();
    // At once: the sheet is still moving when the app is left.
    await coverThen('pagehide', 'pageshow');
    const date = page.getByRole('dialog').getByLabel('Premier jour');
    await date.fill('2026-12-31');
    await date.focus();
    await coverThen('blur', 'focus');
    assert.equal(await date.inputValue(), '2026-12-31');
    assert.equal(await date.evaluate((field) => field === document.activeElement), true, 'an open picker or keyboard keeps its field');
    assert.equal(new Set(pictures).size, 1, 'the same plain cover each time');
    assert.deepEqual(app.consoleErrors, []);
  }));

test('the cover never stays stuck, and a tap on it reaches nothing else', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page }) => {
    await fire(page, 'blur');
    await page.locator('.cover').waitFor({ state: 'hidden' }); // the page has the focus: noticed alone
    await withoutFocus(page);
    const box = await button(page, 'Mes règles ont commencé').boundingBox();
    await fire(page, 'blur');
    await page.waitForTimeout(700);
    assert.equal(await isCovered(page), true);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.cover').waitFor({ state: 'hidden' });
    await page.waitForTimeout(300);
    assert.equal(await button(page, 'Annuler').count(), 0, 'nothing was declared');
    await button(page, 'Mes règles ont commencé').tap();
    await button(page, 'Annuler').waitFor();
  }));

test('after more than 5 minutes the lock comes before the cover goes, whichever event is first', async () => {
  for (const type of ['focus', 'pageshow', 'visibilitychange']) {
    await using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page }) => {
      await withoutFocus(page);
      assert.deepEqual(await comeBack(page, 200, type), { seen: ['Vendredi 1er janvier'], covered: false });
      assert.deepEqual(await comeBack(page, 301, type), { seen: ['Entrez votre code'], covered: false });
    });
  }
});

test('the partner view is covered too, and asks for the passphrase before the cover goes', () =>
  using(openApp({ now: at('2027-01-01') }), async (app) => {
    const { page } = app;
    page.setDefaultTimeout(10000);
    const last = { start: '2026-12-15', end: '2026-12-19' };
    await page.goto(await buildShareLink({ last, cycleLength: 28, periodLength: 5, margin: 2 }, '2026-12-28', PASSPHRASE, app.url));
    await heading(page, 'Vue partagée');
    await page.getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
    await button(page, 'Ouvrir').tap();
    await page.locator('.partner').waitFor();
    await withoutFocus(page);
    assert.deepEqual(await comeBack(page, 200, 'focus'), { seen: ['Vendredi 1er janvier'], covered: false });
    assert.deepEqual(await comeBack(page, 301, 'focus'), { seen: ['Vue partagée'], covered: false });
    assert.equal(await page.locator('.partner').count(), 0);
  }));

test('nothing is drawn inside another page', () =>
  using(openApp({ now: at('2027-01-01'), serviceWorkers: 'block' }), async (app) => {
    const { page } = app;
    await page.route('**/frame.html', (route) => route.fulfill({ contentType: 'text/html', body: '<iframe src="./"></iframe>' }));
    await page.goto(`${app.url}frame.html`);
    const frame = page.frames()[1];
    await frame.waitForLoadState('load');
    await page.waitForTimeout(500);
    assert.equal(frame.url(), app.url);
    assert.equal(await frame.evaluate(() => document.getElementById('app').childNodes.length), 0);
    await frame.evaluate(() => { window.location.hash = '#s=x'; });
    await page.waitForTimeout(300);
    assert.equal(await frame.evaluate(() => document.getElementById('app').childNodes.length), 0);
  }));

test('the browser is asked not to translate, nor to save a secret', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page }) => {
    assert.equal(await page.getAttribute('meta[name="google"]', 'content'), 'notranslate');
    assert.equal(await page.getAttribute('html', 'lang'), 'fr');
    await page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();
    await button(page, 'Exporter').tap();
    const fields = page.getByRole('dialog').locator('input[type=password]');
    assert.deepEqual(await fields.evaluateAll((all) => all.map((f) => f.autocomplete)), ['one-time-code', 'one-time-code']);
  }));
