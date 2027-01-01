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

for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test(`the prompt to back up is in view and moves nothing, at ${size.width}x${size.height}`, () =>
    using(launched('2027-01-12', MOCKUP_HISTORY), async ({ page }) => {
      await page.setViewportSize(size);
      const boxes = async (...names) => Object.fromEntries(await Promise.all(
        names.map(async (name) => [name, await button(page, name).boundingBox()])));
      for (const [tapped, main] of [
        ['Mes règles ont commencé', 'Mes règles sont terminées'], ['Mes règles sont terminées', 'Mes règles ont commencé'],
      ]) {
        await button(page, tapped).tap();
        await button(page, main).waitFor();
        const before = await boxes('Annuler', 'Sauvegarder maintenant', 'Plus tard', main);
        assert.equal(await page.evaluate(() => window.scrollY), 0);
        const nav = await page.locator('nav').boundingBox();
        for (const [name, { y, height }] of Object.entries(before)) {
          assert.ok(y >= 0 && y + height <= nav.y, `${name} after "${tapped}": ${y} + ${height} <= ${nav.y}`);
        }
        assert.equal(before['Plus tard'].y, before['Sauvegarder maintenant'].y, 'one line');
        assert.ok(before.Annuler.y + before.Annuler.height <= before['Plus tard'].y, 'the undo is not overlapped');
        assert.deepEqual(await problems(page), []);
        await button(page, 'Plus tard').tap();
        await button(page, 'Plus tard').waitFor({ state: 'detached' });
        assert.deepEqual(await boxes('Annuler', main), { Annuler: before.Annuler, [main]: before[main] });
        await page.waitForTimeout(1100); // the main button ignores a double tap
      }
    }));
}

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
