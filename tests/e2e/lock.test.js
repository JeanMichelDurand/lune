import { test } from './test.js';
import assert from 'node:assert/strict';
import { openApp } from './helpers.js';
import {
  MOCKUP_HISTORY, PIN, at, background, bodyText, button, heading, launched, patchModule, typePin, using,
} from './ui-helpers.js';

const SECRET = /janvier|décembre|cycle|dans 11 jours/i;
const openShare = (page) => page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();

test('wrong PIN, waiting time, then the right PIN', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.reload();
    await heading(page, 'Entrez votre code');
    assert.doesNotMatch(await page.evaluate(() => document.body.textContent), SECRET);
    for (let i = 0; i < 4; i++) {
      await typePin(page, '000000');
      await page.getByText('Code incorrect.').waitFor();
      await page.locator('.pin-dots:not(.busy)').waitFor();
    }
    await typePin(page, '000000'); // the fifth one: the waiting time shows at once
    await page.locator('.pin-message', { hasText: /^Trop d'essais\. Réessayez dans \d+ s\.$/ }).waitFor();
    assert.equal(await button(page, 'Chiffre 1').getAttribute('aria-disabled'), 'true');
    await page.clock.setFixedTime(new Date(at('2027-01-01', '10:01:00')));
    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page);
    await page.locator('.home').waitFor();
  }));

test('the waiting time keeps running while the phone sleeps', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    // From the next load on, slow timers never fire, as when the phone sleeps.
    await page.addInitScript(() => { window.setInterval = () => 0; });
    await page.reload();
    await heading(page, 'Entrez votre code');
    for (let i = 0; i < 5; i++) {
      await typePin(page, '000000');
      await page.getByText(i < 4 ? 'Code incorrect.' : /^Trop d'essais/).first().waitFor();
      await page.locator('.pin-dots:not(.busy)').waitFor();
    }
    await background(app, 10);
    assert.equal(await button(page, 'Chiffre 1').getAttribute('aria-disabled'), 'true');
    assert.match(await page.locator('.pin-message').innerText(), /dans (19|20) s/);
    await background(app, 600);
    assert.equal(await button(page, 'Chiffre 1').getAttribute('aria-disabled'), 'false');
    await typePin(page);
    await page.locator('.home').waitFor();
  }));

test('a lock also removes the messages: they can name a date', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Elles ont commencé un autre jour\u00a0?').tap();
    await page.getByRole('dialog').getByLabel('Premier jour').fill('2027-01-12');
    await button(page.getByRole('dialog'), 'Enregistrer').tap();
    await page.locator('.toast', { hasText: 'Dates enregistrées.' }).waitFor();
    await page.waitForTimeout(1100);
    await button(page, 'Mes règles sont terminées').tap();
    await page.locator('.sr-only[role=status]', { hasText: "Fin enregistrée\u00a0: aujourd'hui, 12 janvier" }).waitFor({ state: 'attached' });
    await background(app, 301);
    await heading(page, 'Entrez votre code');
    assert.deepEqual(await page.locator('.toast, .sr-only[role=status]').allTextContents(), ['', '']);
  }));

const WITHOUT_PIN = (source) => source
  .replace("return 'pin';", "return 'none';")
  .replace('async function unlock(pin) {', `async function unlock(pin = '${PIN}') {\n  if (window.failUnlock) throw new Error(window.failUnlock);`);

test('a vault without a PIN opens at once and is never locked', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY, { serviceWorkers: 'block' }), async (app) => {
    const { page } = app;
    await patchModule(app, 'store/vault.js', WITHOUT_PIN);
    await page.reload();
    await page.locator('.home').waitFor();
    await background(app, 301);
    await page.waitForTimeout(200);
    await page.locator('.home').waitFor();
    await openShare(page);
    assert.equal(await button(page, 'Changer le code').count(), 0);
    assert.equal(await button(page, 'Verrouiller').count(), 0);
  }));

test('start-up offers to erase only when the data is damaged', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY, { serviceWorkers: 'block' }), async (app) => {
    const { page } = app;
    await patchModule(app, 'store/vault.js', WITHOUT_PIN);
    await page.addInitScript(() => { window.failUnlock = 'UnknownError'; });
    await page.reload();
    await button(page, 'Réessayer').waitFor({ timeout: 5000 });
    assert.equal(await button(page, 'Effacer les données de ce téléphone').count(), 0);
    await page.evaluate(() => { window.failUnlock = 'corrupt'; });
    await button(page, 'Réessayer').tap();
    await button(page, 'Effacer les données de ce téléphone').waitFor();
  }));

test('locks after more than 5 minutes in the background, not before', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await background(app, 299);
    await page.locator('.home').waitFor();
    await button(page, 'Elles ont commencé un autre jour\u00a0?').tap();
    await page.getByRole('dialog').waitFor();
    await background(app, 301);
    await heading(page, 'Entrez votre code');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.doesNotMatch(await page.evaluate(() => document.body.textContent), SECRET);
    await typePin(page);
    await page.locator('.home').waitFor();
  }));

test('lock now, change the PIN', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await openShare(page);
    await button(page, 'Changer le code').tap();
    await heading(page, 'Entrez votre code actuel');
    await typePin(page, '999999');
    await page.getByText('Code incorrect.').waitFor();
    await page.locator('.pin-dots:not(.busy)').waitFor();
    await typePin(page);
    await heading(page, 'Choisissez un code à 6 chiffres');
    await typePin(page, '246802');
    await heading(page, 'Confirmez votre code');
    await typePin(page, '246802');
    await page.getByText('Code modifié.').waitFor();
    await heading(page, 'Partager et sauvegarder');
    await button(page, 'Verrouiller').tap();
    await heading(page, 'Entrez votre code');
    await typePin(page, PIN);
    await page.getByText('Code incorrect.').waitFor();
    await page.locator('.pin-dots:not(.busy)').waitFor();
    await typePin(page, '246802');
    await page.locator('.home').waitFor();
    await button(page, 'Mes règles ont commencé').tap(); // saving still works after the change
    await button(page, 'Mes règles sont terminées').waitFor();
  }));

test('forgotten PIN: erase after confirmation, back to the first launch', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.reload();
    await button(page, 'Code oublié\u00a0?').tap();
    await button(page, 'Effacer les données de ce téléphone').tap();
    const sheet = page.getByRole('dialog');
    await sheet.getByText('Toutes vos dates seront effacées de ce téléphone. Sans sauvegarde, elles seront perdues. Continuer\u00a0?').waitFor();
    await button(sheet, 'Annuler').tap();
    await sheet.waitFor({ state: 'detached' });
    await button(page, 'Annuler').tap();
    await heading(page, 'Entrez votre code');
    await button(page, 'Code oublié\u00a0?').tap();
    await button(page, 'Effacer les données de ce téléphone').tap();
    await button(sheet, 'Effacer les données de ce téléphone').tap();
    await button(page, 'Commencer').waitFor();
    await page.reload();
    await button(page, 'Commencer').waitFor();
  }));

/** Edits the stored vault record. `edit`: 'damage' or 'newer'. */
const editRecord = (page, edit) => page.evaluate((name) => new Promise((resolve, reject) => {
  const change = { damage: (r) => { r.data.ct[0] ^= 1; }, newer: (r) => { r.v = 2; } }[name];
  const req = indexedDB.open('lune', 1);
  req.onerror = reject;
  req.onsuccess = () => {
    const store = req.result.transaction('kv', 'readwrite').objectStore('kv');
    store.get('vault').onsuccess = (e) => {
      change(e.target.result);
      store.put(e.target.result, 'vault').onsuccess = () => { req.result.close(); resolve(); };
    };
  };
}), edit);

test('damaged data: an explanation instead of a blank screen', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await editRecord(page, 'damage');
    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page);
    await page.getByText('Les données de ce téléphone sont endommagées. Restaurez une sauvegarde.').waitFor();
    await button(page, 'Effacer les données de ce téléphone').waitFor();
  }));

test('data in an unknown format is never called damaged, nor offered for erasing', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await editRecord(page, 'newer');
    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page);
    await page.getByText(/Lune ne reconnaît pas le format des données/).waitFor();
    assert.deepEqual(await page.getByRole('button').allInnerTexts(), ['Réessayer']);
  }));

test('a wrong phone clock: an error, no way to erase, and the data is intact afterwards', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.clock.setFixedTime(new Date(at('2026-02-01')));
    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page);
    await page.getByText(/Vérifiez la date du téléphone/).waitFor();
    assert.equal(await page.getByRole('button').count(), 1);
    await page.clock.setFixedTime(new Date(at('2027-01-01')));
    await button(page, 'Réessayer').tap();
    await typePin(page);
    await page.locator('.home').waitFor();
    assert.match(await bodyText(page), /dans 11 jours/);
  }));

test('a change made in another window is reloaded, and said', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    const other = await app.context.newPage();
    await other.clock.setFixedTime(new Date(at('2027-01-12')));
    await other.goto(app.url);
    await typePin(other);
    await button(other, 'Mes règles ont commencé').tap();
    await button(other, 'Mes règles sont terminées').waitFor();
    await page.bringToFront();
    await button(page, 'Mes règles ont commencé').tap();
    await page.getByText("Vos données ont été modifiées dans une autre fenêtre. Elles viennent d'être rechargées.").waitFor();
    await page.getByText(/Votre saisie n'a pas été enregistrée/).waitFor();
    await button(page, 'Mes règles sont terminées').waitFor();
  }));

test('the back gesture returns to the home screen, and the address never changes', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Calendrier').tap();
    await button(page, 'Historique').tap();
    await page.evaluate(() => window.history.back());
    await page.locator('.home').waitFor();
    await openShare(page);
    await button(page, 'Retour').tap();
    await page.locator('.home').waitFor();
    await button(page, 'Calendrier').tap();
    await heading(page, 'Janvier 2027');
    assert.equal(page.url(), app.url);
  }));

/** A stand-in for the shared view, drawn after `ms`. */
const withView = (ms) => (source) => source.replace(/export async function openSharedView[\s\S]*$/, `
  export async function openSharedView(root) {
    if (!window.location.hash.startsWith('#s=')) return false;
    await new Promise((r) => setTimeout(r, ${ms}));
    root.replaceChildren(Object.assign(document.createElement('h1'), { textContent: 'shared' }));
    return true;
  }`);

test('a share link that arrives during start-up is not covered by another screen', async () => {
  // With a slow storage.
  const slow = (source) => source.replace('async function exists() {', `async function exists() {
    window.asked = true;
    await new Promise((r) => setTimeout(r, 400));`);
  await using(openApp({ now: at('2027-01-01'), serviceWorkers: 'block' }), async (app) => {
    const { page } = app;
    page.setDefaultTimeout(10000);
    await patchModule(app, 'ui/share-actions.js', withView(100));
    await patchModule(app, 'store/vault.js', slow);
    for (const delay of [0, 330]) { // the link arrives early, or just before the end
      await page.goto('about:blank');
      await page.goto(app.url);
      await page.waitForFunction(() => window.asked);
      await page.evaluate((ms) => new Promise((r) => setTimeout(r, ms)).then(() => { window.location.hash = '#s=x'; }), delay);
      await page.waitForTimeout(700);
      assert.equal(await page.locator('#app').innerText(), 'shared', `link after ${delay} ms`);
    }
  });
});

test('a share link that arrives just after the right PIN is not covered by the home screen', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY, { serviceWorkers: 'block' }), async (app) => {
    const { page } = app;
    await patchModule(app, 'ui/share-actions.js', withView(10));
    await page.reload();
    await heading(page, 'Entrez votre code');
    await page.evaluate((pin) => {
      for (const digit of pin) document.querySelector(`[aria-label="Chiffre ${digit}"]`).click();
      window.location.hash = '#s=x';
    }, PIN);
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('#app').innerText(), 'shared');
  }));
