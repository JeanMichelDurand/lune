import { test } from './test.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyText, button, launched, using } from './ui-helpers.js';

// The label also says when a backup is advised.
const openShare = (page) => page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();

test('the calendar event is saved as a neutral file', () =>
  using(launched('2027-01-01', [['2026-12-15', '2026-12-19']]), async ({ page }) => {
    await openShare(page);
    const saved = page.waitForEvent('download');
    await button(page, "Ajouter à l'agenda").tap();
    const file = await saved;
    assert.equal(file.suggestedFilename(), 'rappel.ics');
    const text = readFileSync(await file.path(), 'utf8');
    assert.match(text, /DTSTART;VALUE=DATE:20270112\r\n/);
    assert.match(text, /SUMMARY:Rappel\r\n/);
    assert.match(await bodyText(page), /Ouvrez-le pour ajouter le mardi 12 janvier à l'agenda\./);
  }));

test('without a date ahead, a message explains why and no file is made', async () => {
  const cases = [
    [[], "Enregistrez d'abord un début de règles."],
    [[['2026-12-04', '2026-12-08']], 'Pas de date à venir pour le moment.'], // expected today
    [[['2026-11-20', '2026-11-24']], 'Pas de date à venir pour le moment.'], // late
    [[['2026-09-01', '2026-09-05']], 'Aucune date récente.'], // stale
  ];
  for (const [periods, message] of cases) {
    await using(launched('2027-01-01', periods), async ({ page }) => {
      let files = 0;
      page.on('download', () => { files += 1; });
      await openShare(page);
      await button(page, "Ajouter à l'agenda").tap();
      await page.getByText(message).waitFor();
      await page.waitForTimeout(200);
      assert.equal(files, 0);
    });
  }
});
