import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openApp } from './helpers.js';
import {
  MOCKUP_HISTORY, PASSPHRASE, PIN, at, background, bodyText, button, createPin, heading, launched, typePin, using,
} from './ui-helpers.js';

const SECRET = /janvier|décembre|cycle|dans 11 jours/i;
const openShare = (page) => page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();

test('wrong PIN, waiting time, then the right PIN', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.reload();
    await heading(page, 'Entrez votre code');
    assert.doesNotMatch(await page.evaluate(() => document.body.textContent), SECRET);
    for (let i = 0; i < 5; i++) {
      await typePin(page, '000000');
      await page.getByText('Code incorrect.').waitFor();
      await page.locator('.pin-dots:not(.busy)').waitFor();
    }
    await typePin(page);
    await page.getByText(/^Trop d'essais\. Réessayez dans \d+ s\.$/).first().waitFor();
    assert.equal(await button(page, 'Chiffre 1').getAttribute('aria-disabled'), 'true');
    await page.clock.setFixedTime(new Date(at('2027-01-01', '10:01:00')));
    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page);
    await page.locator('.home').waitFor();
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

test('damaged data: an explanation instead of a blank screen', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.evaluate(() => new Promise((resolve, reject) => {
      const req = indexedDB.open('lune', 1);
      req.onerror = reject;
      req.onsuccess = () => {
        const store = req.result.transaction('kv', 'readwrite').objectStore('kv');
        store.get('vault').onsuccess = (e) => {
          const record = e.target.result;
          record.data.ct[0] ^= 1;
          store.put(record, 'vault').onsuccess = () => { req.result.close(); resolve(); };
        };
      };
    }));
    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page);
    await page.getByText('Les données de ce téléphone sont endommagées. Restaurez une sauvegarde.').waitFor();
    await button(page, 'Effacer les données de ce téléphone').waitFor();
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
    await button(page, 'Mes règles sont terminées').waitFor();
  }));

test('backup: export, then restore on a new phone and over existing data', async () => {
  let file;
  await using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await openShare(page);
    assert.match(await bodyText(page), /Aucune sauvegarde pour le moment[\s\S]*Pensez à exporter une sauvegarde/);
    await button(page, 'Exporter').tap();
    const sheet = page.getByRole('dialog', { name: 'Phrase secrète de la sauvegarde' });
    await sheet.getByText(/Une phrase secrète oubliée ne peut pas être retrouvée/).waitFor();
    const first = sheet.getByLabel('Phrase secrète', { exact: true });
    const second = sheet.getByLabel('Confirmer la phrase secrète');
    await first.fill('trop court');
    await button(sheet, 'Valider').tap();
    await sheet.getByText('La phrase secrète doit compter au moins 12 caractères.').waitFor();
    await first.fill(PASSPHRASE);
    await second.fill(`${PASSPHRASE}x`);
    await button(sheet, 'Valider').tap();
    await sheet.getByText('Les deux phrases ne sont pas identiques.').waitFor();
    await second.fill(PASSPHRASE);
    const [download] = await Promise.all([page.waitForEvent('download'), button(sheet, 'Valider').tap()]);
    assert.equal(download.suggestedFilename(), 'lune-2027-01-01.lune');
    file = { name: 'lune-2027-01-01.lune', mimeType: 'application/octet-stream', buffer: await readFile(await download.path()) };
    await page.getByText('Sauvegarde exportée.').waitFor();
    const text = await bodyText(page);
    assert.match(text, /Dernière sauvegarde\u00a0: aujourd'hui/);
    assert.doesNotMatch(text, /Pensez à exporter/);
    assert.ok(!file.buffer.includes('periods'), 'the file is encrypted');
  });

  const choose = async (page, chosen) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, page.restoreName).tap()]);
    await chooser.setFiles(chosen);
  };

  // A new phone.
  await using(openApp({ now: at('2027-01-02') }), async (app) => {
    const { page } = app;
    page.restoreName = "J'ai une sauvegarde";
    await page.goto(app.url);
    await choose(page, { name: 'photo.lune', mimeType: 'application/octet-stream', buffer: Buffer.from('not a backup') });
    await page.getByText("Ce fichier n'est pas une sauvegarde Lune.").waitFor();
    await choose(page, file);
    const sheet = page.getByRole('dialog', { name: 'Phrase secrète de cette sauvegarde' });
    await sheet.getByLabel('Phrase secrète', { exact: true }).fill('une autre phrase secrète');
    await button(sheet, 'Valider').tap();
    await sheet.getByText('La phrase secrète ne correspond pas.').waitFor();
    await sheet.getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
    await button(sheet, 'Valider').tap();
    await heading(page, 'Choisissez un code à 6 chiffres');
    await typePin(page);
    await heading(page, 'Confirmez votre code');
    await typePin(page);
    await page.locator('.home').waitFor();
    assert.match(await bodyText(page), /dans 10 jours\nvers le mardi 12 janvier, à 2 jours près/);
    await openShare(page);
    assert.match(await bodyText(page), /Dernière sauvegarde\u00a0: hier/);
    assert.deepEqual(app.consoleErrors, []);
  });

  // Over other data, after a confirmation.
  await using(openApp({ now: at('2027-01-02') }), async (app) => {
    const { page } = app;
    page.restoreName = 'Restaurer';
    await page.goto(app.url);
    await createPin(page);
    await button(page, 'Plus tard').tap();
    await openShare(page);
    for (const answer of ['Annuler', 'Restaurer']) {
      await choose(page, file);
      const pass = page.getByRole('dialog', { name: 'Phrase secrète de cette sauvegarde' });
      await pass.getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
      await button(pass, 'Valider').tap();
      const confirm = page.getByRole('dialog', { name: 'Restaurer' });
      await confirm.getByText(/Restaurer remplace toutes les données/).waitFor();
      await button(confirm, answer).tap();
      await confirm.waitFor({ state: 'detached' });
      if (answer === 'Annuler') assert.match(await bodyText(page), /Aucune sauvegarde pour le moment/);
    }
    await page.getByText('Sauvegarde restaurée.').waitFor();
    await button(page, 'Retour').tap();
    assert.match(await bodyText(page), /dans 10 jours/);
  });
});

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
