import { test } from './test.js';
import assert from 'node:assert/strict';
import { LAST_DAY, MOCKUP_HISTORY, bodyText, button, heading, launched, reopen, using } from './ui-helpers.js';

const daysOf = (page, kind) =>
  page.locator(`.day-${kind}`).evaluateAll((nodes) => nodes.map((n) => parseInt(n.textContent, 10)));

test('mockup 3: January 2027, then the months around it', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Calendrier').tap();
    await heading(page, 'Janvier 2027');
    assert.deepEqual(await daysOf(page, 'today'), [1]);
    assert.deepEqual(await daysOf(page, 'predicted'), [12, 13, 14, 15, 16]);
    assert.deepEqual(await daysOf(page, 'fertile'), [21, 22, 23, 24, 25, 27]);
    assert.deepEqual(await daysOf(page, 'ovulation'), [26]);
    assert.deepEqual(await daysOf(page, 'recorded'), []);
    // 1 January 2027 is a Friday: fifth column.
    assert.equal(await page.locator('.day-today').evaluate((n) => n.closest('td').cellIndex), 4);
    const text = await bodyText(page);
    for (const t of ['12 au 16 janvier\nà 2 jours près', '21 au 27 janvier', '26 janvier', 'Ovulation estimée', 'Règles prévues',
      'Elles ne conviennent pas comme moyen de contraception.']) assert.ok(text.includes(t), t);

    await button(page, 'Mois précédent').tap();
    await heading(page, 'Décembre 2026');
    assert.deepEqual(await daysOf(page, 'recorded'), [15, 16, 17, 18, 19]);
    assert.deepEqual(await daysOf(page, 'fertile'), [], 'nothing estimated is drawn in the past');
    await button(page, 'Mois suivant').tap();
    await button(page, 'Mois suivant').tap();
    await heading(page, 'Février 2027');
    assert.deepEqual(await daysOf(page, 'predicted'), [9, 10, 11, 12, 13]);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('summary: once the expected date has come, the words of the home screen', () =>
  using(launched('2027-01-13', MOCKUP_HISTORY), async ({ page }) => {
    await button(page, 'Calendrier').tap();
    const next = page.locator('.facts div').first();
    assert.match(await next.innerText(), /^Prochaines règles\s+prévues ces jours-ci\s+vers le mardi 12 janvier, à 2 jours près$/);
  }));

test('late: no fertile day; stale: no prediction at all', () =>
  using(launched('2027-01-16', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Calendrier').tap();
    await heading(page, 'Janvier 2027');
    assert.deepEqual(await daysOf(page, 'predicted'), [16]);
    assert.deepEqual(await daysOf(page, 'fertile'), []);
    assert.deepEqual(await daysOf(page, 'ovulation'), []);
    assert.match(await page.locator('.facts').innerText(), /en retard de 4 jours/);
    await reopen(app, '2027-03-01');
    await button(page, 'Calendrier').tap();
    await heading(page, 'Mars 2027');
    assert.deepEqual(await daysOf(page, 'predicted'), []);
    assert.match(await bodyText(page), /Pas de prévision pour le moment/);
  }));

test('mockup 4: averages and list', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Historique').tap();
    await heading(page, 'Historique');
    const text = await bodyText(page);
    for (const t of ['Cycle moyen\n28 jours\nde 27 à 29 jours', 'Durée des règles\n5 jours\nde 4 à 5 jours',
      '15 décembre 2026\nCycle en cours · règles de 5 jours', '17 novembre 2026\nCycle de 28 jours · règles de 5 jours',
      '19 octobre 2026\nCycle de 29 jours · règles de 4 jours', '22 septembre 2026\nCycle de 27 jours · règles de 5 jours',
      '25 août 2026\nCycle de 28 jours · règles de 5 jours']) assert.ok(text.includes(t), `${t}\n---\n${text}`);
  }));

test('a past date is added, corrected, refused when wrong, and deleted', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY.slice(0, 2)), async (app) => {
    const { page } = app;
    await button(page, 'Historique').tap();
    assert.match(await bodyText(page), /valeur par défaut/);

    await button(page, 'Ajouter une date passée').tap();
    let sheet = page.getByRole('dialog', { name: 'Ajouter des règles passées' });
    await button(sheet, 'Enregistrer').tap();
    await sheet.getByText('Indiquez le premier jour.').waitFor();
    await sheet.getByLabel('Premier jour').fill('2026-12-18');
    await sheet.getByLabel(LAST_DAY).fill('2026-12-22');
    await button(sheet, 'Enregistrer').tap();
    await sheet.getByText("Ces dates chevauchent d'autres règles déjà enregistrées.").waitFor();
    await sheet.getByLabel('Premier jour').fill('2026-10-01');
    await sheet.getByLabel(LAST_DAY).fill('2026-10-20');
    await button(sheet, 'Enregistrer').tap();
    await sheet.getByText('La durée ne peut pas dépasser 14 jours.').waitFor();
    await sheet.getByLabel(LAST_DAY).fill('2026-10-05');
    await button(sheet, 'Enregistrer').tap();
    await sheet.waitFor({ state: 'detached' });
    assert.match(await bodyText(page), /1er octobre 2026\nCycle de 47 jours/);

    await button(page, 'Modifier ce cycle').nth(2).tap();
    sheet = page.getByRole('dialog', { name: 'Modifier ces règles' });
    assert.equal(await sheet.getByLabel('Premier jour').inputValue(), '2026-10-01');
    await sheet.getByLabel('Premier jour').fill('2026-10-20');
    await button(sheet, 'Enregistrer').tap();
    await sheet.getByText('Le dernier jour est avant le premier jour.').waitFor();
    await sheet.getByLabel(LAST_DAY).fill('2026-10-24');
    await button(sheet, 'Enregistrer').tap();
    await sheet.waitFor({ state: 'detached' });
    assert.match(await bodyText(page), /20 octobre 2026\nCycle de 28 jours · règles de 5 jours/);

    await button(page, 'Modifier ce cycle').nth(2).tap();
    await button(page, 'Supprimer ces règles').tap();
    const confirm = page.getByRole('dialog', { name: '20 au 24 octobre' });
    await button(confirm, 'Annuler').tap();
    await confirm.waitFor({ state: 'detached' });
    await button(page, 'Supprimer ces règles').tap();
    await button(confirm, 'Supprimer ces règles').tap();
    await page.getByRole('dialog').first().waitFor({ state: 'detached' });
    const text = await bodyText(page);
    assert.ok(!text.includes('octobre'), text);
    assert.ok(text.includes('Règles supprimées.'));
  }));

test('no data: calendar and history stay usable', () =>
  using(launched('2027-01-01'), async (app) => {
    const { page } = app;
    await button(page, 'Calendrier').tap();
    await heading(page, 'Janvier 2027');
    assert.match(await bodyText(page), /Aucune date enregistrée pour le moment\./);
    await button(page, 'Historique').tap();
    assert.match(await bodyText(page), /Aucune date enregistrée pour le moment\./);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('a period in progress is drawn as recorded up to today, then as predicted', () =>
  using(launched('2027-01-14', [['2027-01-12', null], ...MOCKUP_HISTORY]), async (app) => {
    const { page } = app;
    await button(page, 'Calendrier').tap();
    await heading(page, 'Janvier 2027');
    assert.deepEqual(await daysOf(page, 'recorded'), [12, 13, 14]);
    assert.deepEqual(await daysOf(page, 'predicted'), [15, 16]);
  }));

test('clearing the end of a recent finished period does not reopen it', () =>
  using(launched('2027-01-01', [['2026-12-26', '2026-12-29'], ['2026-11-28', '2026-12-02']]), async (app) => {
    const { page } = app;
    await button(page, 'Historique').tap();
    await button(page, 'Modifier ce cycle').first().tap();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel(LAST_DAY).fill('');
    assert.equal(await sheet.getByLabel('Ces règles sont encore en cours').isChecked(), false);
    await button(sheet, 'Enregistrer').tap();
    await sheet.getByText(/^Indiquez le dernier jour/).waitFor();
    await sheet.getByLabel('Ces règles sont encore en cours').setChecked(true); // on purpose: allowed
    await button(sheet, 'Enregistrer').tap();
    await sheet.waitFor({ state: 'detached' });
    assert.match(await bodyText(page), /26 décembre 2026\nCycle en cours · règles en cours/);
  }));
