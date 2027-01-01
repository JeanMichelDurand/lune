import { test } from './test.js';
import assert from 'node:assert/strict';
import { MOCKUP_HISTORY, at, bodyText, button, launched, reopen, using } from './ui-helpers.js';

const card = (page) => page.locator('.next').innerText();
const PAUSE = 1100; // the main button ignores a double tap

async function see(app, ...texts) {
  const text = await bodyText(app.page);
  for (const t of texts) assert.ok(text.includes(t), `"${t}" in:\n${text}`);
}
async function seeNot(app, ...texts) {
  const text = await bodyText(app.page);
  for (const t of texts) assert.ok(!text.includes(t), `no "${t}" in:\n${text}`);
}

test('mockup 1: 1 January 2027, day 18 of a 28-day cycle', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await see(app, "Aujourd'hui", 'Vendredi 1er janvier', 'Jour\n18\ndu cycle', 'Prochaines règles', 'dans 11 jours',
      'vers le mardi 12 janvier, à 2 jours près', 'Elles ont commencé un autre jour\u00a0?');
    await button(page, 'Mes règles ont commencé').waitFor();
    await page.getByRole('img', { name: 'Cycle de 28 jours, jour 18' }).waitFor();
    const arcs = await page.locator('.ring-period, .ring-fertile').evaluateAll((nodes) =>
      nodes.map((n) => [parseFloat(n.getAttribute('stroke-dasharray')), parseFloat(n.getAttribute('stroke-dashoffset'))]));
    assert.deepEqual(arcs.map((a) => a.map((x) => Math.abs(Math.round(x)))), [[130, 0], [182, 234]]);
    const dot = page.locator('.ring-today');
    assert.deepEqual([await dot.getAttribute('cx'), await dot.getAttribute('cy')].map((x) => Math.round(Number(x))), [58, 222]);
    await seeNot(app, 'Estimation sur un cycle');
    assert.deepEqual(app.consoleErrors, []);
  }));

test('mockup 2: a start declared on 12 January, seen on the 13th, then undone', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Mes règles ont commencé').tap();
    await button(page, 'Annuler').waitFor();
    await see(app, "Début enregistré\u00a0: aujourd'hui, 12 janvier", 'Jour\n1\ndes règles');

    await reopen(app, '2027-01-13');
    await see(app, 'Mercredi 13 janvier', 'Début enregistré\u00a0: hier, 12 janvier', 'Jour\n2\ndes règles',
      'Fin prévue', 'dans 3 jours', "vers le samedi 16 janvier, d'après vos 5 derniers cycles", 'Corriger les dates');
    await page.getByRole('img', { name: 'Cycle de 28 jours, jour 2' }).waitFor();

    await button(page, 'Annuler').tap();
    await button(page, 'Mes règles ont commencé').waitFor();
    await see(app, 'prévues ces jours-ci');
    await seeNot(app, 'Début enregistré');

    await reopen(app, '2027-01-13'); // the undo was saved
    await seeNot(app, 'des règles', 'Début enregistré');
  }));

test('the undo banner disappears two days after the tap', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    await button(app.page, 'Mes règles ont commencé').tap();
    await button(app.page, 'Annuler').waitFor();
    await reopen(app, '2027-01-14');
    await see(app, 'Jour\n3\ndes règles');
    await seeNot(app, 'Début enregistré');
  }));

test('the end is one tap, with undo', () =>
  using(launched('2027-01-13', [['2027-01-09', null], ...MOCKUP_HISTORY]), async (app) => {
    const { page } = app;
    await button(page, 'Mes règles sont terminées').tap();
    await button(page, 'Mes règles ont commencé').waitFor();
    await see(app, "Fin enregistrée\u00a0: aujourd'hui, 13 janvier", 'Jour\n5\ndu cycle');
    await button(page, 'Annuler').tap();
    await button(page, 'Mes règles sont terminées').waitFor();
    await seeNot(app, 'Fin enregistrée');
  }));

test('a double tap declares a start only', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    const box = await button(page, 'Mes règles ont commencé').boundingBox();
    const tap = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await tap();
    await tap();
    await button(page, 'Mes règles sont terminées').waitFor();
    await tap();
    await page.waitForTimeout(PAUSE);
    await see(app, 'Début enregistré', 'Mes règles sont terminées');
    await button(page, 'Mes règles sont terminées').tap(); // works again after the pause
    await button(page, 'Mes règles ont commencé').waitFor();
  }));

test('a start can be declared again right after an undo', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    // In the page, so that the three taps surely take less than the pause.
    await page.evaluate(async () => {
      const tap = async (text) => {
        for (;;) {
          const found = [...document.querySelectorAll('main button')].find((b) => b.textContent === text);
          if (found) return found.click();
          await new Promise((r) => setTimeout(r, 5));
        }
      };
      await tap('Mes règles ont commencé');
      await tap('Annuler');
      await tap('Mes règles ont commencé');
    });
    await button(page, 'Mes règles sont terminées').waitFor({ timeout: 3000 });
  }));

test('a double tap on "Annuler" shows no error', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Mes règles ont commencé').tap();
    await button(page, 'Annuler').evaluate((b) => { b.click(); b.click(); });
    await button(page, 'Mes règles ont commencé').waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.toast').innerText(), '');
  }));

test('no data: the home screen invites to touch the button', () =>
  using(launched('2027-01-01'), async (app) => {
    await see(app, 'Bienvenue', 'Touchez le bouton le jour où vos règles commencent.', 'Mes règles ont commencé');
    await seeNot(app, 'du cycle', 'Prochaines règles');
    assert.deepEqual(app.consoleErrors, []);
  }));

test('one period: the default estimate is announced as such', () =>
  using(launched('2027-01-01', [['2026-12-15', '2026-12-19']]), async (app) => {
    assert.equal(await card(app.page),
      'Prochaines règles\ndans 11 jours\nvers le mardi 12 janvier, à 5 jours près\n' +
      'Estimation sur un cycle de 28 jours, en attendant vos premiers cycles.');
  }));

test('the states before, due, late and stale follow the calendar', () =>
  using(launched('2027-01-11', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    assert.equal(await card(page), 'Prochaines règles\ndemain\nvers le mardi 12 janvier, à 2 jours près');
    await reopen(app, '2027-01-12');
    assert.equal(await card(page), 'Prochaines règles\nprévues ces jours-ci\nvers le mardi 12 janvier, à 2 jours près');
    await reopen(app, '2027-01-14');
    assert.match(await card(page), /prévues ces jours-ci/);
    await reopen(app, '2027-01-15');
    assert.equal(await card(page), 'Prochaines règles\nen retard de 3 jours\nprévues vers le mardi 12 janvier');
    await see(app, 'Jour\n32\ndu cycle');
    await reopen(app, '2027-02-09');
    assert.equal(await card(page), 'Pas de prévision pour le moment\n' +
      'Aucune date récente. Ajoutez vos dernières règles pour relancer la prévision.');
    await seeNot(app, 'du cycle', 'Période fertile');
    await button(page, 'Mes règles ont commencé').waitFor();
  }));

test('a period in progress longer than usual, then forgotten', () =>
  using(launched('2027-01-16', [['2027-01-12', null], ...MOCKUP_HISTORY]), async (app) => {
    const { page } = app;
    assert.match(await card(page), /^Fin prévue\naujourd'hui\n/);
    await reopen(app, '2027-01-18');
    assert.match(await card(page), /^Fin prévue\nces jours-ci\nvers le samedi 16 janvier/);
    await reopen(app, '2027-01-26');
    await button(page, 'Mes règles ont commencé').waitFor();
  }));

test('a forgotten end is added later through "Corriger les dates"', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Mes règles ont commencé').tap();
    await button(page, 'Mes règles sont terminées').waitFor();
    await reopen(app, '2027-01-19');
    await see(app, 'Jour\n8\ndes règles');
    await button(page, 'Corriger les dates').tap();
    const sheet = page.getByRole('dialog', { name: 'Modifier ces règles' });
    await sheet.getByLabel('Ces règles sont encore en cours').setChecked(false);
    await sheet.getByLabel('Dernier jour', { exact: true }).fill('2027-01-16');
    await button(sheet, 'Enregistrer').tap();
    await sheet.waitFor({ state: 'detached' });
    await see(app, 'Jour\n8\ndu cycle', 'Mes règles ont commencé');
    await button(page, 'Historique').tap();
    await see(app, '12 janvier 2027\nCycle en cours · règles de 5 jours');
  }));

test('"another day" opens the sheet and records a start in the past', () =>
  using(launched('2027-01-13', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Elles ont commencé un autre jour\u00a0?').tap();
    const sheet = page.getByRole('dialog', { name: 'Ajouter des règles passées' });
    await sheet.getByLabel('Premier jour').fill('2027-01-11');
    assert.equal(await sheet.getByLabel('Ces règles sont encore en cours').isChecked(), true);
    await button(sheet, 'Enregistrer').tap();
    await sheet.waitFor({ state: 'detached' });
    await see(app, 'Jour\n3\ndes règles', 'Dates enregistrées.');

    await button(page, 'Corriger les dates').tap();
    const edit = page.getByRole('dialog', { name: 'Modifier ces règles' });
    await edit.getByLabel('Premier jour').fill('2027-01-12');
    await button(edit, 'Enregistrer').tap();
    await edit.waitFor({ state: 'detached' });
    await see(app, 'Jour\n2\ndes règles');
  }));

test('after travelling west, a start recorded "tomorrow" counts as day 1', () =>
  using(launched('2027-01-13', MOCKUP_HISTORY), async (app) => {
    await button(app.page, 'Mes règles ont commencé').tap();
    await button(app.page, 'Mes règles sont terminées').waitFor();
    await reopen(app, '2027-01-12');
    await see(app, 'Jour\n1\ndes règles', 'Début enregistré\u00a0: demain, 13 janvier');
  }));

test('when the phone refuses to store, the app says so and shows nothing as recorded', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
    });
    await button(page, 'Mes règles ont commencé').tap();
    await page.getByText(/^Rien n'a été enregistré/).waitFor();
    await button(page, 'Mes règles ont commencé').waitFor();
    await seeNot(app, 'Début enregistré');

    await button(page, 'Elles ont commencé un autre jour\u00a0?').tap();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Premier jour').fill('2027-01-11');
    await button(sheet, 'Enregistrer').tap();
    await sheet.getByText(/^Rien n'a été enregistré/).waitFor();
    assert.equal(await sheet.getByLabel('Premier jour').inputValue(), '2027-01-11', 'what was typed is kept');
  }));

test('the screen follows the day when the app stays open', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    await app.page.clock.setFixedTime(new Date(at('2027-01-02', '00:00:10')));
    await app.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await app.page.getByRole('heading', { name: 'Samedi 2 janvier' }).waitFor();
    await see(app, 'dans 10 jours');
  }));
