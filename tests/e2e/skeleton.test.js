import { test } from './test.js';
import assert from 'node:assert/strict';
import { openApp, VIEWPORT } from './helpers.js';

test('the page loads at the phone viewport with no external request and no error', async () => {
  const app = await openApp({ now: '2027-01-01T10:00:00+01:00' });
  try {
    await app.page.goto(app.url);
    await app.page.waitForSelector('#app *');
    assert.equal(await app.page.title(), 'Lune');
    assert.equal(await app.page.getAttribute('html', 'lang'), 'fr');
    assert.deepEqual(app.page.viewportSize(), VIEWPORT);

    // Self-hosted fonts are really used (no fallback to a remote or missing font).
    await app.page.evaluate(() => document.fonts.ready);
    const loaded = await app.page.evaluate(() =>
      [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')),
    );
    assert.ok(loaded.includes('Inter') || loaded.includes('Space Grotesk'), 'a self-hosted font is loaded');

    // No horizontal scrolling at 390 px.
    const overflow = await app.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false);

    assert.ok(app.requests.length > 0);
    app.assertNoExternal();
    assert.deepEqual(app.consoleErrors, []);
  } finally {
    await app.close();
  }
});

test('the Content-Security-Policy blocks a request to another origin', async () => {
  const app = await openApp({ allowExternal: true }); // this test provokes one on purpose
  try {
    await app.page.goto(app.url);
    const blocked = await app.page.evaluate(async () => {
      try {
        await window['fetch']('https://example.com/');
        return false;
      } catch {
        return true;
      }
    });
    assert.equal(blocked, true);
    const violations = app.consoleErrors.filter((e) => /Content Security Policy/i.test(e));
    assert.ok(violations.length > 0, 'the refusal comes from the CSP');
  } finally {
    await app.close();
  }
});
