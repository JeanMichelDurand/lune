// Shared helpers for browser tests. Every browser test goes through openApp(), which
// records all requests and makes the test fail on any request to another origin.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServer } from '../../scripts/serve.mjs';

const require = createRequire(import.meta.url);
// Playwright is preinstalled in the cloud sessions and installed by `npm ci` in CI.
const { chromium } = require('playwright');

export const VIEWPORT = { width: 390, height: 844 };

/**
 * Starts the static server and a Chromium context that looks like the target phone.
 * Returns { page, context, url, requests, external, consoleErrors, close, assertNoExternal }.
 * `options.now` (a Date or ISO string) freezes the browser clock for deterministic screens.
 */
export async function openApp(options = {}) {
  const server = await startServer(0);
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    serviceWorkers: options.serviceWorkers ?? 'allow',
  });
  const requests = [];
  const external = [];
  const consoleErrors = [];
  context.on('request', (req) => {
    const u = req.url();
    requests.push(u);
    if (!u.startsWith(server.origin + '/') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      external.push(u);
    }
  });
  // Belt and braces: nothing outside the local server is ever allowed to load.
  await context.route(
    (u) => u.origin !== server.origin && u.protocol !== 'data:' && u.protocol !== 'blob:',
    (route) => route.abort('blockedbyclient'),
  );
  const page = await context.newPage();
  if (options.now) await page.clock.setFixedTime(new Date(options.now));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));

  return {
    page,
    context,
    browser,
    url: server.url,
    origin: server.origin,
    requests,
    external,
    consoleErrors,
    assertNoExternal() {
      assert.deepEqual(external, [], 'the app must not request any other origin');
    },
    /** Runs `action` and fails if it causes any HTTP request, same origin included (offline use). */
    async assertNoRequestDuring(action) {
      const before = requests.length;
      await action();
      await page.waitForTimeout(300);
      const made = requests.slice(before).filter((u) => /^https?:/.test(u));
      assert.deepEqual(made, [], 'no request is allowed here');
    },
    /** Closes everything, then fails on any external request unless `allowExternal` was set. */
    async close() {
      await context.close();
      await browser.close();
      await server.close();
      if (!options.allowExternal) assert.deepEqual(external, [], 'the app must not request any other origin');
    },
  };
}
