// Shared helpers for browser tests. Every browser test goes through openApp(), which
// records all requests and makes the test fail on any request to another origin.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServer } from '../../scripts/serve.mjs';

const require = createRequire(import.meta.url);
// Playwright is preinstalled in the cloud sessions and installed by `npm ci` in CI.
const { chromium } = require('playwright');

export const VIEWPORT = { width: 390, height: 844 };

/** Waits until the page is served offline; fails after the default time limit otherwise. */
export const installed = (page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');

/**
 * Starts the static server and a Chromium context that looks like the target phone.
 * Returns { page, context, url, requests, external, consoleErrors, close, assertNoExternal }.
 * `options.server` replaces the server of app/ (see startServer).
 * `options.now` (a Date or ISO string) freezes the browser clock for deterministic screens.
 */
export async function openApp(options = {}) {
  const server = options.server ?? (await startServer(0));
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
  const requestObjects = [];
  const external = [];
  const consoleErrors = [];
  context.on('request', (req) => {
    const u = req.url();
    requests.push(u);
    requestObjects.push(req);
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
    /**
     * Runs `action` and fails if anything reaches the network, same origin included (offline
     * use). Requests answered by the service worker are fine; its own requests are not.
     * The promise holds once the app is installed, so this waits for the installation first.
     */
    async assertNoRequestDuring(action) {
      if (options.serviceWorkers !== 'block') await installed(page);
      const before = requestObjects.length;
      await action();
      await page.waitForTimeout(300);
      const made = [];
      for (const req of requestObjects.slice(before)) {
        if (!/^https?:/.test(req.url())) continue;
        const response = req.serviceWorker()
          ? null
          : await Promise.race([req.response(), new Promise((r) => setTimeout(r, 2000, null))]);
        if (!response?.fromServiceWorker()) made.push(req.url());
      }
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
