import { test } from './test.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openApp } from './helpers.js';
import {
  MOCKUP_HISTORY, PASSPHRASE, at, bodyText, button, createPin, heading, launched, reopen, typePin, using,
} from './ui-helpers.js';

const openShare = (page) => page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();

/** Exports from the share screen and returns the file, as setFiles() wants it. */
async function exportBackup(page) {
  await button(page, 'Exporter').tap();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
  await sheet.getByLabel('Confirmer la phrase secrète').fill(PASSPHRASE);
  const [download] = await Promise.all([page.waitForEvent('download'), button(sheet, 'Valider').tap()]);
  return { name: 'a.lune', mimeType: 'application/octet-stream', buffer: await readFile(await download.path()) };
}

test('an export from a window left behind holds what the other window recorded', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await openShare(page);
    const other = await app.context.newPage();
    await other.clock.setFixedTime(new Date(at('2027-01-12')));
    await other.goto(app.url);
    await typePin(other);
    await button(other, 'Mes règles ont commencé').tap();
    await button(other, 'Mes règles sont terminées').waitFor();
    await other.close();
    await page.bringToFront();
    const file = await exportBackup(page);
    await page.getByText('Sauvegarde exportée.').waitFor();
    await button(page, 'Retour').tap();
    await button(page, 'Mes règles sont terminées').waitFor(); // this window has caught up

    await openShare(page);
    await button(page, 'Verrouiller').tap();
    await button(page, 'Code oublié\u00a0?').tap();
    await button(page, 'Effacer les données de ce téléphone').tap();
    await button(page.getByRole('dialog'), 'Effacer les données de ce téléphone').tap();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, "J'ai une sauvegarde").tap()]);
    await chooser.setFiles(file);
    await page.getByRole('dialog').getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
    await button(page.getByRole('dialog'), 'Valider').tap();
    await heading(page, 'Choisissez un code à 6 chiffres');
    await typePin(page);
    await heading(page, 'Confirmez votre code');
    await typePin(page);
    await button(page, 'Mes règles sont terminées').waitFor();
  }));

test('the backup reminder comes back after 30 days', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await openShare(page);
    await exportBackup(page);
    await page.getByText('Sauvegarde exportée.').waitFor();
    await reopen(app, '2027-01-30');
    await button(page, 'Partager et sauvegarder').waitFor();
    await reopen(app, '2027-01-31');
    await button(page, 'Partager et sauvegarder, sauvegarde conseillée').tap();
    await page.getByText(/Pensez à exporter une sauvegarde/).waitFor();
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
