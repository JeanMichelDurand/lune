// Backups, from the export to a new phone. Every date, history and passphrase is invented.
import { test } from './test.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  MOCKUP_HISTORY, PASSPHRASE, at, bodyText, button, heading, launched, openAppAt, reopen, typePin, using,
} from './ui-helpers.js';
import { VERSION } from '../../app/js/version.js';

const openShare = (page) => page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();

/** From an open export (passphrase sheet) to the sheet that offers the file. */
async function choosePassphrase(page) {
  const pass = page.getByRole('dialog', { name: 'Phrase secrète de la sauvegarde' });
  await pass.getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
  await pass.getByLabel('Confirmer la phrase secrète').fill(PASSPHRASE);
  await button(pass, 'Valider').tap();
  const ready = page.getByRole('dialog', { name: 'La sauvegarde est prête.' });
  await ready.waitFor();
  return ready;
}

const asFile = (buffer, name = 'lune-2027-01-01.txt', mimeType = 'text/plain') => ({ name, mimeType, buffer });

/** Saves the file offered by the sheet, closes it and returns the file, as setFiles() wants it. */
async function save(page, ready) {
  const [download] = await Promise.all([page.waitForEvent('download'), button(ready, 'Enregistrer sur ce téléphone').tap()]);
  const buffer = await readFile(await download.path());
  await ready.getByText(/^Sauvegarde enregistrée dans les téléchargements/).waitFor();
  await button(ready, 'Fermer').tap();
  return asFile(buffer, download.suggestedFilename());
}

async function exportBackup(page) {
  await button(page, 'Exporter').tap();
  return save(page, await choosePassphrase(page));
}

async function choose(page, opener, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, opener).tap()]);
  await chooser.setFiles(file);
}

async function typePassphrase(page, passphrase = PASSPHRASE) {
  const pass = page.getByRole('dialog', { name: 'Phrase secrète de cette sauvegarde' });
  await pass.getByLabel('Phrase secrète', { exact: true }).fill(passphrase);
  await button(pass, 'Valider').tap();
  return pass;
}

const FIRST = 'Restaurer une sauvegarde';

/** On a new phone: file, passphrase, new PIN, home. */
async function restoreOnNewPhone(page, file, passphrase) {
  await choose(page, FIRST, file);
  await typePassphrase(page, passphrase);
  await heading(page, 'Choisissez un code à 6 chiffres');
  await typePin(page, '864209');
  await heading(page, 'Confirmez votre code');
  await typePin(page, '864209');
  await page.locator('.home').waitFor();
}

/** What the three main screens say, predictions included. Ends on the home screen. */
async function everything(page) {
  const texts = [];
  for (const tab of ["Aujourd'hui", 'Calendrier', 'Historique']) {
    await button(page, tab).tap();
    texts.push(await page.locator('main').innerText());
    if (tab !== 'Calendrier') continue;
    for (const step of ['Mois suivant', 'Mois précédent', 'Mois précédent']) {
      await button(page, step).tap();
      texts.push(await page.locator('.month').innerHTML());
    }
  }
  await button(page, "Aujourd'hui").tap();
  return texts;
}

/** Replaces the phone's share sheet. `window.refusal` is the error to answer with, or null. */
const fakeShare = (page) => page.evaluate(() => {
  window.shared = [];
  window.refusal = null;
  navigator.canShare = ({ files }) => files.every((f) => f.type === 'text/plain' && f.name.endsWith('.txt'));
  navigator.share = async (data) => {
    window.shared.push({
      keys: Object.keys(data).sort(), title: data.title, active: navigator.userActivation.isActive,
      files: await Promise.all(data.files.map(async (f) => ({ name: f.name, type: f.type, text: await f.text() }))),
    });
    if (window.refusal) throw new DOMException('x', window.refusal);
  };
});
const refuseWith = (page, name) => page.evaluate((value) => { window.refusal = value; }, name);

test('a lost phone: everything comes back on a new one, from a file changed by a mail application', async () => {
  let file;
  let before;
  await using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await button(page, 'Mes règles ont commencé').tap();
    await button(page, 'Mes règles sont terminées').waitFor();
    await openShare(page);
    await app.assertNoRequestDuring(async () => { file = await exportBackup(page); });
    await button(page, 'Retour').tap();
    before = await everything(page);
    assert.equal(file.name, 'lune-2027-01-12.txt');
    assert.match(file.buffer.toString(), /^LUNE-BACKUP-1:[\w-]+:[0-9a-f]{16}$/);
    assert.deepEqual(app.consoleErrors, []);
  });
  const wrapped = Buffer.from(`${file.buffer.toString().replace(/.{70}/g, '$&\r\n')}\r\n`);
  await using(openAppAt('2027-01-12'), async (app) => {
    const { page } = app;
    await app.assertNoRequestDuring(() => restoreOnNewPhone(page, asFile(wrapped, 'lune.txt')));
    await page.getByText('Sauvegarde restaurée.').waitFor();
    assert.deepEqual(await everything(page), before);
    await page.reload();
    await heading(page, 'Entrez votre code');
    await typePin(page, '864209');
    await page.locator('.home').waitFor();
    assert.deepEqual(await everything(page), before);
    await openShare(page);
    await page.getByText("Dernière sauvegarde\u00a0: aujourd'hui").waitFor();
    assert.deepEqual(app.consoleErrors, []);
  });
});

test('the frozen backups of version 1 restore on a new phone', async () => {
  for (const [name, type] of [['backup-v1.txt', 'text/plain'], ['backup-v1.bin', 'application/octet-stream']]) {
    const buffer = await readFile(new URL(`../fixtures/${name}`, import.meta.url));
    await using(openAppAt('2026-07-02'), async ({ page }) => {
      await restoreOnNewPhone(page, asFile(buffer, name, type), 'carafe tilleul horizon marelle');
      await button(page, 'Historique').tap();
      assert.match(await bodyText(page), /22 juin 2026[\s\S]*27 avril 2026[\s\S]*fin non renseignée[\s\S]*5 janvier 2026/);
    });
  }
});

test('a damaged file or a wrong phone date is explained, and nothing is created', () =>
  using(openAppAt('2026-07-02'), async (app) => {
    const { page } = app;
    const good = (await readFile(new URL('../fixtures/backup-v1.txt', import.meta.url))).toString();
    const passphrase = 'carafe tilleul horizon marelle';
    const altered = good.slice(0, 200) + (good[200] === 'A' ? 'B' : 'A') + good.slice(201);
    const notLune = "Ce fichier n'est pas une sauvegarde Lune.";
    const damaged = 'Ce fichier est endommagé ou incomplet. Essayez une autre copie de la sauvegarde.';
    for (const [bad, text] of [
      ['not a backup', notLune], [good.replace('LUNE', 'LUNA'), notLune],
      [good.slice(0, 50), damaged], [good.slice(0, -17), damaged], [good.slice(0, -1), damaged], [altered, damaged],
    ]) {
      await choose(page, FIRST, asFile(Buffer.from(bad)));
      await page.getByText(text).waitFor();
      assert.equal(await page.getByRole('dialog').count(), 0);
      await page.evaluate(() => document.querySelector('.toast').replaceChildren());
    }
    // The binary form has no checksum: the text then names both causes.
    const binary = await readFile(new URL('../fixtures/backup-v1.bin', import.meta.url));
    for (const [file, text] of [
      [asFile(Buffer.from(good)), 'La phrase secrète ne correspond pas.'],
      [asFile(binary.subarray(0, -4)), 'La phrase secrète ne correspond pas, ou le fichier est endommagé.'],
    ]) {
      await choose(page, FIRST, file);
      const sheet = await typePassphrase(page, 'une autre phrase secrète');
      await sheet.getByText(text, { exact: true }).waitFor();
      await button(sheet, 'Annuler').tap();
    }
    await page.clock.setFixedTime(new Date(at('2020-01-01')));
    await choose(page, FIRST, asFile(Buffer.from(good)));
    await typePassphrase(page, passphrase);
    await page.getByText(/^Cette sauvegarde contient des dates impossibles\. Vérifiez la date du téléphone/).waitFor();
    await page.reload();
    await button(page, FIRST).waitFor();
  }));

test('a message about a wrong file covers no button, and goes when another file is chosen', () =>
  using(openAppAt('2026-07-02'), async ({ page }) => {
    const good = asFile(await readFile(new URL('../fixtures/backup-v1.txt', import.meta.url)));
    for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
      await page.setViewportSize(size);
      await choose(page, FIRST, asFile(Buffer.from('not a backup')));
      const message = page.locator('.toast span');
      await message.waitFor();
      const { y, height } = await message.boundingBox();
      for (const name of ['Commencer', FIRST]) {
        const box = await button(page, name).boundingBox();
        assert.ok(y + height <= box.y || y >= box.y + box.height, `${name} at ${size.height}`);
      }
      await choose(page, FIRST, good);
      await page.getByRole('dialog').waitFor();
      assert.equal(await message.count(), 0);
      await button(page.getByRole('dialog'), 'Annuler').tap();
    }
  }));

test('sharing the backup: recorded only once it has left, neutral outside the app', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await fakeShare(page);
    await openShare(page);
    await button(page, 'Exporter').tap();
    await page.getByText(/^Elle vous sera demandée pour restaurer vos données sur un autre téléphone\./).waitFor();
    await page.getByText(/^Une phrase secrète oubliée ne peut pas être retrouvée/).waitFor();
    await page.getByText(/Notez-la ailleurs, et prenez-en une différente de celle du partage\.$/).waitFor();
    let ready;
    await app.assertNoRequestDuring(async () => {
      ready = await choosePassphrase(page);
      const sheet = await ready.innerText();
      const address = 'Sur un nouveau téléphone, ouvrez Lune à cette adresse, puis touchez «\u00a0Restaurer une sauvegarde\u00a0»\u00a0:';
      assert.ok(sheet.includes(address) && sheet.includes('Notez-la avec votre phrase secrète.'), sheet);
      assert.equal(await ready.locator('.address-text').innerText(), app.url);
      await refuseWith(page, 'AbortError');
      await button(ready, 'Envoyer la sauvegarde').tap();
      await page.waitForFunction(() => window.shared.length === 1);
      assert.equal(await ready.locator('.error').textContent(), '');
      await page.getByText('Aucune sauvegarde pour le moment').waitFor();
      await refuseWith(page, 'NotAllowedError');
      await button(ready, 'Envoyer la sauvegarde').tap();
      await ready.getByText(/^L'envoi n'a pas abouti\./).waitFor();
      await page.getByText('Aucune sauvegarde pour le moment').waitFor();
      await refuseWith(page, null);
      await button(ready, 'Envoyer la sauvegarde').tap();
      await ready.getByText(/^Sauvegarde transmise/).waitFor();
    });
    await page.getByText("Dernière sauvegarde\u00a0: aujourd'hui").waitFor();
    await button(ready, 'Fermer').tap();
    await button(page, 'Retour').tap();
    await button(page, 'Partager et sauvegarder').waitFor(); // no dot

    const shared = await page.evaluate(() => window.shared);
    for (const { keys, title, active, files } of shared) {
      assert.deepEqual([keys, title, active, files.length], [['files', 'title'], 'Lune', true, 1]);
      assert.deepEqual([files[0].name, files[0].type], ['lune-2027-01-01.txt', 'text/plain']);
    }
    assert.match(shared[2].files[0].text, /^LUNE-BACKUP-1:/);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('without file sharing, the backup is saved on the phone', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page }) => {
    await openShare(page);
    const phones = [
      () => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); },
      () => { navigator.share = async () => {}; Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); },
      () => { Object.defineProperty(navigator, 'share', { value: async () => {} }); Object.defineProperty(navigator, 'canShare', { value: () => false }); },
    ];
    for (const phone of phones) {
      await page.evaluate(phone);
      await button(page, 'Exporter').tap();
      const ready = await choosePassphrase(page);
      assert.equal(await button(ready, 'Envoyer la sauvegarde').count(), 0);
      await save(page, ready);
    }
  }));

test('the prompt: after a start or an end, two days at most, until a backup or a refusal', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    const prompt = button(page, 'Sauvegarder maintenant');
    const shows = async (expected, message) => assert.equal(await prompt.count(), expected ? 1 : 0, message);
    await shows(false, 'nothing declared yet');
    await button(page, 'Mes règles ont commencé').tap();
    await prompt.waitFor();
    await reopen(app, '2027-01-13');
    await shows(true, 'the next day');
    await button(page, 'Plus tard').tap();
    await prompt.waitFor({ state: 'detached' });
    await reopen(app, '2027-01-13');
    await shows(false, 'the refusal is remembered');
    await button(page, 'Annuler').waitFor(); // and the undo is still there

    await button(page, 'Mes règles sont terminées').tap();
    await prompt.waitFor();
    await button(page, 'Annuler').tap();
    await prompt.waitFor({ state: 'detached' });
    await button(page, 'Mes règles sont terminées').tap();
    await prompt.tap();
    await save(page, await choosePassphrase(page));
    await prompt.waitFor({ state: 'detached' });
    await button(page, 'Partager et sauvegarder').waitFor(); // no dot either
    await reopen(app, '2027-02-09');
    await button(page, 'Mes règles ont commencé').tap();
    await prompt.waitFor();
    await reopen(app, '2027-02-11');
    await shows(false, 'two days later');
  }));

test('the dot: only after a change, and once the last backup is 30 days old', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    const dot = button(page, 'Partager et sauvegarder, sauvegarde conseillée');
    await dot.tap(); // never backed up
    await page.getByText(/Pensez à exporter une sauvegarde/).waitFor();
    await exportBackup(page);
    await reopen(app, '2027-02-20');
    await button(page, 'Partager et sauvegarder').tap(); // old, but nothing has changed
    await exportBackup(page);
    await button(page, 'Retour').tap();
    await button(page, 'Mes règles ont commencé').tap();
    await button(page, 'Mes règles sont terminées').waitFor();
    await reopen(app, '2027-03-21');
    await button(page, 'Partager et sauvegarder').waitFor();
    await reopen(app, '2027-03-22');
    await dot.waitFor();
  }));

/** Opens the app in a second window and declares a start there. */
async function startElsewhere(app, date) {
  const other = await app.context.newPage();
  await other.clock.setFixedTime(new Date(at(date)));
  await other.goto(app.url);
  await typePin(other);
  await button(other, 'Mes règles ont commencé').tap();
  await button(other, 'Mes règles sont terminées').waitFor();
  await other.close();
  await app.page.bringToFront();
}

test('an export from a window left behind holds what the other window recorded', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await openShare(page);
    await startElsewhere(app, '2027-01-12');
    const file = await exportBackup(page);
    await button(page, 'Retour').tap();
    await button(page, 'Mes règles sont terminées').waitFor(); // this window has caught up
    assert.equal(await button(page, 'Sauvegarder maintenant').count(), 0);
    await using(openAppAt('2027-01-12'), async (fresh) => {
      await restoreOnNewPhone(fresh.page, file);
      await button(fresh.page, 'Mes règles sont terminées').waitFor();
    });
  }));

test('a start recorded elsewhere after the file was made still counts as not backed up', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await openShare(page);
    await button(page, 'Exporter').tap();
    const ready = await choosePassphrase(page);
    await startElsewhere(app, '2027-01-12');
    await save(page, ready);
    await button(page, 'Retour').tap();
    await button(page, 'Sauvegarder maintenant').waitFor();
  }));

test('restoring over other data asks first', async () => {
  const file = asFile(await readFile(new URL('../fixtures/backup-v1.txt', import.meta.url)));
  await using(launched('2026-07-02'), async ({ page }) => {
    await openShare(page);
    for (const answer of ['Annuler', 'Restaurer']) {
      await choose(page, 'Restaurer', file);
      if (answer === 'Annuler') {
        const sheet = await typePassphrase(page, 'une autre phrase secrète');
        await sheet.getByText('La phrase secrète ne correspond pas.', { exact: true }).waitFor();
      }
      await typePassphrase(page, 'carafe tilleul horizon marelle');
      const confirm = page.getByRole('dialog', { name: 'Restaurer' });
      await confirm.getByText(/Restaurer remplace toutes les données/).waitFor();
      await button(confirm, answer).tap();
      await confirm.waitFor({ state: 'detached' });
      if (answer === 'Annuler') assert.match(await bodyText(page), /Aucune sauvegarde pour le moment/);
    }
    await page.getByText('Sauvegarde restaurée.').waitFor();
    await page.getByText('Dernière sauvegarde\u00a0: hier').waitFor();
  });
});

test('the passphrase of a backup must be long enough and typed twice', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page }) => {
    await openShare(page);
    await button(page, 'Exporter').tap();
    const sheet = page.getByRole('dialog', { name: 'Phrase secrète de la sauvegarde' });
    const [first, second] = [sheet.getByLabel('Phrase secrète', { exact: true }), sheet.getByLabel('Confirmer la phrase secrète')];
    await first.fill('trop court');
    await button(sheet, 'Valider').tap();
    await sheet.getByText('La phrase secrète doit compter au moins 12 caractères.').waitFor();
    await first.fill(PASSPHRASE);
    await second.fill(`${PASSPHRASE}x`);
    await button(sheet, 'Valider').tap();
    await sheet.getByText('Les deux phrases ne sont pas identiques.').waitFor();
  }));

test('the version is shown at the bottom of the share screen', () =>
  using(launched('2027-01-01'), async ({ page }) => {
    await openShare(page);
    assert.match(await page.locator('main').innerText(), new RegExp(`Version ${VERSION.replaceAll('.', '\\.')}$`));
  }));
