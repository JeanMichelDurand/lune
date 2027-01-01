// The import screens (docs/contracts/IMPORT.md, "Screens"). Every file and date is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../../app/js/core/dates.js';
import { INFO_ZIP, INFO_ZIP_PASSWORD } from '../fixtures/clue.js';
import { at, background, bodyText, button, createPin, heading, launched, openAppAt, patchModule, reopen, typePin, using } from './ui-helpers.js';

const TODAY = '2026-04-01';
const ENTRY = 'Importer depuis une autre application';
const ZIP = { name: 'ClueDataDownload.zip', mimeType: 'application/zip', buffer: Buffer.from(INFO_ZIP) };
const jsonFile = (content) =>
  ({ name: 'measurements.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) });
/** Entries of one period of `length` days. */
const run = (start, length, option = 'medium') => Array.from({ length }, (_, i) =>
  ({ date: addDays(start, i), type: 'period', value: { option } }));

const sheetOf = (page) => page.getByRole('dialog', { name: 'Importer un historique' });

async function openHistory(page) {
  await button(page, 'Historique').tap();
  await heading(page, 'Historique');
}
async function openSheet(page) {
  await button(page, ENTRY).tap();
  await sheetOf(page).waitFor();
  return sheetOf(page);
}
async function pick(page, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(sheetOf(page), 'Choisir le fichier').tap()]);
  await chooser.setFiles(file);
}
async function typePassword(page, password) {
  const sheet = sheetOf(page);
  await sheet.getByLabel('Mot de passe du fichier').fill(password);
  await button(sheet, 'Ouvrir').tap();
}
const gone = (page) => page.getByRole('dialog').waitFor({ state: 'detached' });
const rows = (page) => page.locator('.rows .row-title').allInnerTexts();
/** Keeps the password field, to look at it once it has left the page. */
const keepField = (page) => page.evaluate(() => { window.kept = document.querySelector('dialog input[type=password]'); });
const keptValue = (page) => page.evaluate(() => window.kept.value);

const breakStorage = (page) => page.evaluate(() => {
  window.original = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = () => { throw new DOMException('full', 'QuotaExceededError'); };
});
const repairStorage = (page) => page.evaluate(() => { IDBDatabase.prototype.transaction = window.original; });

test('Historique: a ZIP with a password, wrong then right, preview, import, second import', () =>
  using(launched(TODAY), async (app) => {
    const { page } = app;
    await openHistory(page);
    const sheet = await openSheet(page);
    await pick(page, ZIP);
    await typePassword(page, 'wrong');
    await sheet.getByText('Le mot de passe ne correspond pas.').waitFor();
    await typePassword(page, '');
    await sheet.getByText('Le mot de passe ne correspond pas.').waitFor();
    await keepField(page);
    await typePassword(page, `${INFO_ZIP_PASSWORD} `); // a pasted space
    await sheet.getByText('3 périodes de règles trouvées').waitFor();
    assert.equal(await keptValue(page), '');
    const preview = await sheet.innerText();
    assert.match(preview, /du 5 janvier 2026 au 6 mars 2026/);
    assert.match(preview, /3 seront ajoutées/);
    assert.doesNotMatch(preview, /reconnue|complétée|déjà saisies/);
    assert.equal(await page.locator('.rows').count(), 0); // nothing before the confirmation
    await button(sheet, 'Importer').tap();
    await page.getByText('Historique importé.').waitFor();
    await gone(page);
    assert.deepEqual(await rows(page), ['2 mars 2026', '2 février 2026', '5 janvier 2026']);

    await openSheet(page);
    await pick(page, ZIP);
    await typePassword(page, INFO_ZIP_PASSWORD);
    await sheet.getByText('Rien de nouveau à ajouter.').waitFor();
    assert.equal(await button(sheet, 'Importer').count(), 0);
    await button(sheet, 'Fermer').tap();
    await gone(page);

    await reopen(app, TODAY);
    await openHistory(page);
    assert.equal((await rows(page)).length, 3);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('cancelling at any step records nothing and forgets the password', () =>
  using(launched(TODAY), async ({ page }) => {
    await openHistory(page);
    const sheet = await openSheet(page);
    await button(sheet, 'Annuler').tap();
    await gone(page);
    await openSheet(page);
    await pick(page, ZIP);
    await sheet.getByLabel('Mot de passe du fichier').fill(INFO_ZIP_PASSWORD);
    await keepField(page);
    await button(sheet, 'Annuler').tap();
    await gone(page);
    assert.equal(await keptValue(page), '');
    await openSheet(page);
    await pick(page, ZIP);
    await typePassword(page, INFO_ZIP_PASSWORD);
    await sheet.getByText('3 périodes de règles trouvées').waitFor();
    await button(sheet, 'Annuler').tap();
    await gone(page);
    await heading(page, 'Historique');
    assert.equal(await page.locator('.rows').count(), 0);
  }));

test('bare JSON: completed end, last day of a period in progress, unknown entries', () =>
  using(launched(TODAY, [['2026-02-02', null]]), async ({ page }) => {
    await openHistory(page);
    const sheet = await openSheet(page);
    await pick(page, jsonFile([...run('2026-02-02', 5), ...run('2026-03-30', 3), ...run('2026-01-20', 1, 'unheard')]));
    await sheet.getByText('2 périodes de règles trouvées').waitFor();
    const preview = await sheet.innerText();
    assert.match(preview, /du 2 février 2026 au 1er avril 2026/);
    assert.match(preview, /1 sera ajoutée/);
    assert.match(preview, /1 date de fin sera complétée/);
    assert.match(preview, /1 donnée n'a pas été reconnue et sera ignorée\./);
    await button(sheet, 'Importer').tap();
    await gone(page);
    assert.match(await bodyText(page), /2 février 2026\nCycle de 56 jours · règles de 5 jours/);
    await button(page, "Aujourd'hui").tap();
    await button(page, 'Mes règles sont terminées').waitFor();
  }));

test('only an end to complete: "nothing new" is not said', () =>
  using(launched(TODAY, [['2026-02-02', null]]), async ({ page }) => {
    await openHistory(page);
    const sheet = await openSheet(page);
    await pick(page, jsonFile(run('2026-02-02', 5)));
    await sheet.getByText('1 date de fin sera complétée').waitFor();
    assert.doesNotMatch(await sheet.innerText(), /Rien de nouveau/);
    await button(sheet, 'Importer').waitFor();
  }));

test('files that cannot be used are explained, and another one can be chosen', () =>
  using(launched(TODAY), async ({ page }) => {
    await openHistory(page);
    const sheet = await openSheet(page);
    const refused = async (buffer, message) => {
      await pick(page, { name: 'x', mimeType: '', buffer });
      await sheet.getByText(message).waitFor();
    };
    await refused(Buffer.from('hello'),
      "Ce fichier ne contient pas d'historique reconnu. Choisissez le fichier ZIP reçu de Clue, sans le modifier.");
    await refused(Buffer.from('[]'), 'Aucune date de règles dans ce fichier.');
    await refused(ZIP.buffer.subarray(0, 300), 'Ce fichier est endommagé ou illisible.');
    await refused(Buffer.alloc(10 * 1024 * 1024 + 1), 'Ce fichier est trop volumineux.');
    await pick(page, jsonFile(run('2026-01-05', 5)));
    await sheet.getByText('1 période de règles trouvée').waitFor();
  }));

test('a file that the phone cannot read', () =>
  using(launched(TODAY), async ({ page }) => {
    await openHistory(page);
    const sheet = await openSheet(page);
    await page.evaluate(() => {
      window.original = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotReadableError'));
    });
    await pick(page, ZIP);
    await sheet.getByText('Ce fichier est endommagé ou illisible.').waitFor();
    await page.evaluate(() => { File.prototype.arrayBuffer = window.original; });
    await pick(page, ZIP);
    await sheet.getByLabel('Mot de passe du fichier').waitFor();
  }));

test('while the save runs: a second tap does nothing, and it cannot be cancelled', () =>
  using(openAppAt(TODAY, { serviceWorkers: 'block' }), async (app) => {
    const { page } = app;
    await patchModule(app, 'store/vault.js', (source) => source.replace('export async function save(data) {',
      `export async function save(data) {
        window.saves = (window.saves ?? 0) + 1;
        await new Promise((done) => { window.finishSave = done; });`));
    await page.reload();
    await createPin(page);
    await button(page, 'Plus tard').tap();
    await openHistory(page);
    const sheet = await openSheet(page);
    await pick(page, jsonFile(run('2026-01-05', 5)));
    const box = await button(sheet, 'Importer').boundingBox();
    const tap = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await tap();
    await tap();
    await page.waitForFunction(() => window.finishSave);
    assert.equal(await button(sheet, 'Annuler').isDisabled(), true);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert.equal(await sheet.isVisible(), true);
    assert.equal(await page.evaluate(() => window.saves), 1);
    await page.evaluate(() => window.finishSave());
    await page.getByText('Historique importé.').waitFor();
    await gone(page);
    assert.equal(await page.evaluate(() => window.saves), 1);
    assert.deepEqual(await rows(page), ['5 janvier 2026']);
  }));

test('a failed save says that nothing was recorded, and can be tried again', () =>
  using(launched(TODAY), async ({ page }) => {
    await openHistory(page);
    const sheet = await openSheet(page);
    await pick(page, jsonFile(run('2026-01-05', 5)));
    await sheet.getByText('1 période de règles trouvée').waitFor();
    await breakStorage(page);
    await button(sheet, 'Importer').tap();
    await sheet.getByText(/Rien n'a été enregistré/).waitFor();
    assert.equal(await button(sheet, 'Annuler').isDisabled(), false);
    await repairStorage(page);
    await button(sheet, 'Importer').tap();
    await page.getByText('Historique importé.').waitFor();
    assert.deepEqual(await rows(page), ['5 janvier 2026']);
  }));

test('a change made in another window: nothing is recorded, and it is said', () =>
  using(launched(TODAY), async (app) => {
    const { page } = app;
    await openHistory(page);
    const sheet = await openSheet(page);
    await pick(page, jsonFile(run('2026-01-05', 5)));
    await sheet.getByText('1 période de règles trouvée').waitFor();
    const other = await app.context.newPage();
    await other.clock.setFixedTime(new Date(at(TODAY)));
    await other.goto(app.url);
    await typePin(other);
    await button(other, 'Mes règles ont commencé').tap();
    await button(other, 'Mes règles sont terminées').waitFor();
    await other.close();
    await page.bringToFront();
    await button(sheet, 'Importer').tap();
    await page.getByText(/Votre saisie n'a pas été enregistrée/).waitFor();
    await gone(page);
    assert.deepEqual(await rows(page), ['1er avril 2026']);
  }));

test('the lock ends the import: password step, and behind the file picker', () =>
  using(launched(TODAY), async (app) => {
    const { page } = app;
    await openHistory(page);
    await openSheet(page);
    await pick(page, ZIP);
    await sheetOf(page).getByLabel('Mot de passe du fichier').fill(INFO_ZIP_PASSWORD);
    await keepField(page);
    await background(app, 301);
    await heading(page, 'Entrez votre code');
    await gone(page);
    assert.equal(await keptValue(page), '');

    await typePin(page);
    await page.locator('.home').waitFor();
    await openHistory(page);
    await openSheet(page);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(sheetOf(page), 'Choisir le fichier').tap()]);
    await background(app, 301);
    await typePin(page);
    await page.locator('.home').waitFor(); // unlocked again before the file arrives
    await chooser.setFiles(ZIP);
    await page.waitForTimeout(300);
    assert.equal(await page.getByRole('dialog').count(), 0);
  }));

test('first launch: the import leads straight to the home screen', () =>
  using(openAppAt(TODAY), async (app) => {
    const { page } = app;
    await createPin(page);
    const sheet = await openSheet(page);
    await pick(page, ZIP);
    await typePassword(page, INFO_ZIP_PASSWORD);
    await button(sheet, 'Importer').tap();
    await page.locator('.home').waitFor();
    await page.getByText('Historique importé.').waitFor();
    await openHistory(page);
    assert.equal((await rows(page)).length, 3);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('first launch: cancelling keeps the dates already typed', () =>
  using(openAppAt(TODAY), async ({ page }) => {
    await createPin(page);
    await page.getByLabel('Premier jour').fill('2026-02-20');
    const sheet = await openSheet(page);
    await pick(page, ZIP);
    await button(sheet, 'Annuler').tap();
    await gone(page);
    assert.equal(await page.getByLabel('Premier jour').inputValue(), '2026-02-20');
  }));

/** The first-launch form `i`, filled with one period. */
async function typeDates(page, i, start, end) {
  const form = page.locator('section.card').nth(i);
  await form.getByLabel('Premier jour').fill(start);
  await form.getByLabel('Dernier jour').fill(end);
}

test('first launch: typed dates are saved with the import, and win over the file', () =>
  using(openAppAt(TODAY), async ({ page }) => {
    await createPin(page);
    await typeDates(page, 0, '2026-03-02', '2026-03-05'); // also in the file, one day longer there
    await button(page, 'Ajouter des règles plus anciennes').tap();
    await typeDates(page, 1, '2025-12-08', '2025-12-11'); // only typed
    const sheet = await openSheet(page);
    await pick(page, ZIP);
    await typePassword(page, INFO_ZIP_PASSWORD);
    await sheet.getByText('2 seront ajoutées').waitFor();
    await sheet.getByText('Les dates déjà saisies seront aussi enregistrées.').waitFor();
    await button(sheet, 'Importer').tap();
    await page.locator('.home').waitFor();
    await openHistory(page);
    assert.deepEqual(await rows(page), ['2 mars 2026', '2 février 2026', '5 janvier 2026', '8 décembre 2025']);
    assert.match(await bodyText(page), /2 mars 2026\nCycle en cours · règles de 4 jours/);
  }));

test('first launch: wrong typed dates are explained before the import starts', () =>
  using(openAppAt(TODAY), async ({ page }) => {
    await createPin(page);
    await typeDates(page, 0, '2026-03-02', '2026-02-20');
    await button(page, ENTRY).tap();
    await page.getByText('Le dernier jour est avant le premier jour.').waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
    await typeDates(page, 0, '2026-03-02', '2026-03-05');
    await button(page, 'Ajouter des règles plus anciennes').tap();
    await typeDates(page, 1, '2026-03-04', '2026-03-06');
    await button(page, ENTRY).tap();
    await page.locator('section.card').nth(1).getByText("Ces dates chevauchent d'autres règles déjà enregistrées.").waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
  }));

test('first launch: after a failed save nothing is recorded and the typed dates are still there', () =>
  using(openAppAt(TODAY), async (app) => {
    const { page } = app;
    await createPin(page);
    await typeDates(page, 0, '2026-02-20', '2026-02-24');
    const sheet = await openSheet(page);
    await pick(page, jsonFile(run('2026-01-05', 5)));
    await sheet.getByText('1 sera ajoutée').waitFor();
    await breakStorage(page);
    await button(sheet, 'Importer').tap();
    await sheet.getByText(/Rien n'a été enregistré/).waitFor();
    await button(sheet, 'Annuler').tap();
    await gone(page);
    assert.equal(await page.getByLabel('Premier jour').inputValue(), '2026-02-20');
    await repairStorage(page);
    await reopen(app, TODAY);
    await openHistory(page);
    assert.equal(await page.locator('.rows').count(), 0);
  }));
