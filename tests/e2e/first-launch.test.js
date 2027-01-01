import { test } from './test.js';
import assert from 'node:assert/strict';
import { LAST_DAY, MOCKUP_HISTORY, bodyText, button, createPin, enterPeriods, heading, openAppAt, typePin, using } from './ui-helpers.js';

const opened = () => openAppAt('2027-01-01');

test('first launch: welcome, PIN with confirmation, past periods, home', () =>
  using(opened(), async (app) => {
    const { page } = app;
    assert.match(await bodyText(page), /Vos données restent sur ce téléphone/);
    await button(page, 'Commencer').tap();
    await heading(page, 'Choisissez un code à 6 chiffres');
    assert.match(await bodyText(page), /Un code oublié ne peut pas être retrouvé/);
    await typePin(page, '111222');
    await heading(page, 'Confirmez votre code');
    await typePin(page, '111223');
    await heading(page, 'Choisissez un code à 6 chiffres');
    assert.match(await bodyText(page), /Les deux codes ne sont pas identiques\./);
    await typePin(page, '111222');
    await heading(page, 'Confirmez votre code');
    await typePin(page, '111222');
    await heading(page, 'Vos dernières règles');
    await enterPeriods(page, MOCKUP_HISTORY);
    assert.match(await bodyText(page), /dans 11 jours/);

    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page, '111222');
    await page.locator('.home').waitFor();
    assert.match(await bodyText(page), /dans 11 jours/);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('the PIN can be typed on a keyboard and corrected', () =>
  using(opened(), async (app) => {
    const { page } = app;
    await button(page, 'Commencer').tap();
    await heading(page, 'Choisissez un code à 6 chiffres');
    await page.keyboard.type('12');
    await page.getByRole('img', { name: '2 chiffres saisis sur 6' }).waitFor();
    await button(page, 'Effacer').tap();
    await page.getByRole('img', { name: '1 chiffre saisi sur 6' }).waitFor();
    await page.keyboard.type('23456');
    await heading(page, 'Confirmez votre code');
    await page.keyboard.type('123456');
    await heading(page, 'Vos dernières règles');
  }));

test('mistakes in the past periods are explained next to the field, and nothing is saved', () =>
  using(opened(), async (app) => {
    const { page } = app;
    await createPin(page);
    const first = page.locator('section.card').nth(0);
    await first.getByLabel('Premier jour').fill('2026-12-15');
    await first.getByLabel(LAST_DAY).fill('2026-12-10');
    await button(page, 'Terminer').tap();
    await first.getByText('Le dernier jour est avant le premier jour.').waitFor();
    await first.getByLabel(LAST_DAY).fill('2026-12-19');

    await button(page, 'Ajouter des règles plus anciennes').tap();
    const second = page.locator('section.card').nth(1);
    await second.getByLabel('Premier jour').fill('2026-12-17');
    await button(page, 'Terminer').tap();
    await second.getByText("Ces dates chevauchent d'autres règles déjà enregistrées.").waitFor();
    await second.getByLabel('Premier jour').fill('2026-11-17'); // end unknown: allowed
    await button(page, 'Terminer').tap();
    await page.locator('.home').waitFor();
    await button(page, 'Historique').tap();
    assert.match(await bodyText(page), /17 novembre 2026\nCycle de 28 jours · fin non renseignée/);
  }));

test('recent periods must say whether they are over', () =>
  using(opened(), async (app) => {
    const { page } = app;
    await createPin(page);
    await page.getByLabel('Premier jour').fill('2026-12-30');
    const ongoing = page.getByLabel('Ces règles sont encore en cours');
    assert.equal(await ongoing.isChecked(), true);
    await ongoing.setChecked(false);
    await page.getByLabel('Dernier jour', { exact: true }).waitFor(); // required: not "(facultatif)"
    await button(page, 'Terminer').tap();
    await page.getByText('Indiquez le dernier jour, ou cochez la case').waitFor();
    await ongoing.setChecked(true);
    await button(page, 'Terminer').tap();
    await button(page, 'Mes règles sont terminées').waitFor();
  }));

test('"Plus tard" asks before dropping dates already typed', () =>
  using(opened(), async (app) => {
    const { page } = app;
    await createPin(page);
    await page.getByLabel('Premier jour').fill('2026-12-15');
    await button(page, 'Plus tard').tap();
    const sheet = page.getByRole('dialog');
    await button(sheet, 'Annuler').tap();
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await page.getByLabel('Premier jour').inputValue(), '2026-12-15');
    await button(page, 'Plus tard').tap();
    await button(sheet, 'Continuer').tap();
    await page.getByText('Bienvenue').waitFor();
  }));

test('"Annuler" does nothing while the vault is being created', () =>
  using(opened(), async (app) => {
    const { page } = app;
    await button(page, 'Commencer').tap();
    await typePin(page, '111222');
    await heading(page, 'Confirmez votre code');
    await page.keyboard.type('111222');
    await page.waitForTimeout(150); // the creation has started
    await button(page, 'Annuler').evaluate((b) => b.click());
    await heading(page, 'Vos dernières règles');
  }));

test('a first launch finished in another window is said, on the PIN screen', () =>
  using(opened(), async (app) => {
    const { page } = app;
    const other = await app.context.newPage();
    await other.goto(app.url);
    await createPin(other);
    await page.bringToFront();
    await button(page, 'Commencer').tap();
    await typePin(page, '111222');
    await heading(page, 'Confirmez votre code');
    await typePin(page, '111222');
    await heading(page, 'Entrez votre code');
    await page.locator('.toast', { hasText: 'Vos données ont été modifiées dans une autre fenêtre.' }).waitFor();
  }));

test('the import is offered before the date fields', () =>
  using(opened(), async ({ page }) => {
    await createPin(page);
    const entry = await button(page, 'Importer depuis une autre application').boundingBox();
    const field = await page.getByLabel('Premier jour').boundingBox();
    assert.ok(entry.y + entry.height <= field.y);
  }));
