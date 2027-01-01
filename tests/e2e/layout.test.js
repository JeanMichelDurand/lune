// Layout and accessibility rules, checked on every screen at several sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOCKUP_HISTORY, button, heading, launched, typePin, using } from './ui-helpers.js';

/** Horizontal overflow, controls under 44 px and controls without a name, on this screen. */
const problems = (page) => page.evaluate(() => {
  const found = [];
  if (document.documentElement.scrollWidth > window.innerWidth) found.push(`scrolls sideways: ${document.documentElement.scrollWidth}`);
  const scope = document.querySelector('dialog') ?? document;
  for (const el of scope.querySelectorAll('button, input, label.check')) {
    const box = el.getBoundingClientRect();
    if (box.width === 0) continue;
    const name = el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent ?? el.textContent;
    const target = el.type === 'checkbox' ? el.closest('label').getBoundingClientRect() : box;
    if (Math.min(target.width, target.height) < 43.9) found.push(`small: ${name} ${target.width}x${target.height}`);
    if (!name.trim()) found.push(`no name: ${el.outerHTML}`);
    if (box.left < 0 || box.right > window.innerWidth + 0.5) found.push(`outside: ${name}`);
  }
  return found;
});

test('every screen fits, with real touch targets, down to 360 px wide and with larger text', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page }) => {
    for (const [width, height, font] of [[390, 844, '100%'], [360, 640, '100%'], [360, 740, '150%'], [360, 740, '200%']]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, font);
      const check = async (screen) =>
        assert.deepEqual(await problems(page), [], `${screen} at ${width}x${height}, text ${font}`);
      await check('home');
      await button(page, 'Elles ont commencé un autre jour\u00a0?').tap();
      await page.getByRole('dialog').waitFor();
      await check('edit sheet');
      await button(page.getByRole('dialog'), 'Annuler').tap();
      await button(page, 'Calendrier').tap();
      await check('calendar');
      await button(page, 'Historique').tap();
      await check('history');
      await button(page, "Aujourd'hui").tap();
      await page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();
      await check('share');
      await button(page, 'Exporter').tap();
      await page.getByRole('dialog').waitFor();
      await check('passphrase');
      await button(page.getByRole('dialog'), 'Annuler').tap();
      await button(page, 'Changer le code').tap();
      await heading(page, 'Entrez votre code actuel');
      await check('PIN');
      await button(page, 'Annuler').tap();
      await button(page, 'Retour').tap();
      await page.locator('.home').waitFor();
    }
  }));

test('the prompt to back up moves neither the undo nor the main button', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async ({ page }) => {
    for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      const start = button(page, 'Mes règles ont commencé');
      if (await start.count()) await start.tap();
      await button(page, 'Sauvegarder maintenant').waitFor();
      const places = () => Promise.all(['Annuler', 'Mes règles sont terminées'].map((name) => button(page, name).boundingBox()));
      const withPrompt = await places();
      const nav = await page.locator('nav').boundingBox();
      for (const box of withPrompt) assert.ok(box.y >= 0 && box.y + box.height <= nav.y, JSON.stringify(box));
      assert.deepEqual(await problems(page), []);
      await page.evaluate(() => document.querySelector('.backup-prompt').remove());
      assert.deepEqual(await places(), withPrompt);
      await page.reload();
      await heading(page, 'Entrez votre code');
      await typePin(page);
      await page.locator('.home').waitFor();
    }
  }));

test('the tab labels are whole and apart with text at 200 %', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const boxes = await page.locator('nav span').evaluateAll((spans) => spans.map((s) => {
      const range = document.createRange();
      range.selectNodeContents(s);
      const { left, right } = range.getBoundingClientRect();
      return { left, right };
    }));
    assert.equal(boxes.length, 3);
    assert.ok(boxes[0].left >= 4 && boxes[2].right <= 356, JSON.stringify(boxes));
    for (const i of [1, 2]) assert.ok(boxes[i].left - boxes[i - 1].right >= 8, JSON.stringify(boxes));
  }));

test('the main button is in view without scrolling on a short screen', () =>
  using(launched('2027-01-12', MOCKUP_HISTORY), async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const name of ['Mes règles ont commencé', 'Mes règles sont terminées']) {
      const box = await button(page, name).boundingBox();
      const nav = await page.locator('nav').boundingBox();
      assert.ok(box.y + box.height <= nav.y, `${name}: ${box.y + box.height} <= ${nav.y}`);
      if (name.endsWith('commencé')) await button(page, name).tap();
      await button(page, 'Mes règles sont terminées').waitFor();
    }
  }));
