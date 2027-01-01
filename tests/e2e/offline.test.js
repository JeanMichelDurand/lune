// Offline use: what reaches the server is read in the server's own log, which also shows the
// requests the browser makes by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  appendFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../../scripts/serve.mjs';
import { updateSw } from '../../scripts/update-sw.mjs';
import { openApp } from './helpers.js';
import { MOCKUP_HISTORY, at, button, createPin, enterPeriods, heading, reopen, typePin, using } from './ui-helpers.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const APP = path.resolve(import.meta.dirname, '..', '..', 'app');
const SW = '/lune/sw.js'; // the browser's own update check, the documented limit
const TODAY = '2027-01-01';

// The label also says when a backup is advised.
const openShare = (page) => page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();

/** Waits until the page is served offline; fails after the default time limit otherwise. */
const installed = (page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');

/** { cache name: [address, …] } */
const cacheContent = (page) => page.evaluate(async () => {
  const out = {};
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    out[name] = (await cache.keys()).map((request) => request.url).sort();
  }
  return out;
});

const state = (page) => page.evaluate(async () => {
  const r = await navigator.serviceWorker.getRegistration();
  return { installing: !!r.installing, waiting: !!r.waiting, active: r.active?.state };
});

const appFiles = () => readdirSync(APP, { recursive: true })
  .filter((name) => statSync(path.join(APP, name)).isFile() && name !== 'sw.js')
  .sort();

/** A copy of the app that a test can change, with its server. */
async function withCopy(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lune-'));
  t.after(() => rmSync(dir, { recursive: true }));
  cpSync(APP, dir, { recursive: true });
  updateSw(dir);
  const server = await startServer(0, dir);
  const app = await openApp({ now: at(TODAY), server });
  return {
    app, server, dir,
    version: () => /VERSION = '(\w+)'/.exec(readFileSync(path.join(dir, 'sw.js'), 'utf8'))[1],
    /** Publishes a version whose title is `title`. */
    publish(title) {
      const file = path.join(dir, 'index.html');
      writeFileSync(file, readFileSync(file, 'utf8').replace(/<title>.*<\/title>/, `<title>${title}</title>`));
      updateSw(dir);
    },
  };
}

/** Asks for the update the browser would look for by itself; resolves with the outcome. */
const update = (page) => page.evaluate(async () => {
  const r = await navigator.serviceWorker.getRegistration();
  // The browser may have found the same update just before.
  const worker = r.waiting ?? r.installing ?? (await r.update().catch(() => null))?.installing ?? r.waiting;
  if (!worker) return 'none';
  while (worker.state === 'installing') await new Promise((resolve) => setTimeout(resolve, 20));
  return worker.state;
});

/** Closes every window of the app, then opens it again. */
async function coldStart(app, page) {
  await page.close();
  const next = await app.context.newPage();
  await next.goto(app.url);
  await button(next, 'Commencer').waitFor();
  return next;
}

test('after installation: a reload and a full tour reach no server, then work without network', () =>
  using(openServed(), async (app) => {
    const { page, server } = app;
    await page.goto(app.url);
    await button(page, 'Commencer').waitFor();
    await installed(page);
    await page.waitForLoadState('networkidle');

    const tour = async () => {
      await reopen(app, TODAY);
      await page.evaluate(() => document.fonts.ready);
      await button(page, 'Calendrier').tap();
      await button(page, 'Mois suivant').tap();
      await button(page, 'Historique').tap();
      await button(page, 'Modifier ce cycle').first().tap();
      await button(page, 'Annuler').tap();
      await button(page, "Aujourd'hui").tap();
      await openShare(page);
      const saved = page.waitForEvent('download');
      await button(page, "Ajouter à l'agenda").tap();
      assert.equal(await (await saved).failure(), null);
      await button(page, 'Changer le code').tap();
      await page.goBack();
      await openShare(page);
      await button(page, 'Verrouiller').tap();
      await heading(page, 'Entrez votre code');
    };

    let from = server.log.length;
    await app.assertNoRequestDuring(async () => {
      await createPin(page); // the first visit itself no longer needs the network
      await enterPeriods(page, MOCKUP_HISTORY);
      await tour();
      for (const address of ['?a=b', '#anything', 'index.html?a=b#c']) {
        await page.goto('about:blank');
        await page.goto(app.url + address);
        await heading(page, 'Entrez votre code');
      }
    });
    await page.waitForTimeout(1500); // the browser looks for an update about a second after an opening
    const received = server.log.slice(from);
    assert.deepEqual([...new Set(received.map((r) => r.url))], [SW], 'only the browser, only for sw.js');
    for (const { headers } of received) {
      assert.equal(headers.cookie, undefined);
      assert.ok([undefined, app.url + 'sw.js'].includes(headers.referer), headers.referer);
    }

    // The server answers nothing any more; the browser may still ask it for sw.js.
    server.down(true);
    from = server.log.length;
    await tour();
    assert.deepEqual(server.log.slice(from).filter((r) => r.url !== SW), []);
    server.down(false);

    // Using the app and opening it with a query or a fragment left no trace in the cache.
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).updateViaCache), 'none');
    const [[name, urls], ...others] = Object.entries(await cacheContent(page));
    assert.match(name, /^lune-\w{16}$/);
    assert.deepEqual(others, []);
    assert.deepEqual(urls, appFiles().map((f) => app.url + f).sort());
    assert.deepEqual(app.consoleErrors, []);
  }));

async function openServed(base) {
  const server = await startServer(0, APP, base);
  const app = await openApp({ now: at(TODAY), server });
  return Object.assign(app, { server });
}

test('the cached files are byte for byte those of app/, and an unknown address stays offline', () =>
  using(openServed(), async (app) => {
    const { page, server } = app;
    await page.goto(app.url);
    await installed(page);
    const cached = await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]);
      return Promise.all((await cache.keys()).map(async (request) => {
        const bytes = new Uint8Array(await (await cache.match(request)).arrayBuffer());
        return [new URL(request.url).pathname.replace('/lune/', ''), btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))];
      }));
    });
    for (const [file, base64] of cached) assert.equal(base64, readFileSync(path.join(APP, file), 'base64'), file);

    await page.waitForLoadState('networkidle');
    const from = server.log.length;
    await assert.rejects(page.goto(`${app.url}unknown`));
    assert.deepEqual(server.log.slice(from).filter((r) => r.url !== SW), []);
  }));

test('the app also installs and works offline at the root of a domain', () =>
  using(openServed('/'), async (app) => {
    const { page, server } = app;
    await page.goto(app.url);
    await installed(page);
    await page.waitForLoadState('networkidle');
    server.down(true);
    const from = server.log.length;
    await page.goto(`${app.url}?a=b#c`);
    await button(page, 'Commencer').waitFor();
    assert.deepEqual(server.log.slice(from).filter((r) => r.url !== '/sw.js'), []);
    assert.deepEqual(Object.values(await cacheContent(page)), [appFiles().map((f) => app.url + f).sort()]);
  }));

test('a new version waits for the next cold start, then the old cache is deleted', async (t) => {
  const copy = await withCopy(t);
  await using(copy.app, async () => {
    const { app } = copy;
    let { page } = app;
    await page.goto(app.url);
    await installed(page);
    const first = `lune-${copy.version()}`;
    // Another site of the same account keeps its caches.
    // Even an entry under our own address in there is neither used nor touched.
    await page.evaluate(async (address) => {
      const cache = await caches.open('another-site');
      await cache.put(address, new Response('<title>Other</title>', { headers: { 'Content-Type': 'text/html' } }));
    }, `${app.url}index.html`);

    copy.publish('Lune 2');
    const second = `lune-${copy.version()}`;
    assert.notEqual(first, second);
    assert.equal(await update(page), 'installed');
    await page.reload();
    await button(page, 'Commencer').waitFor();
    assert.equal(await page.title(), 'Lune', 'a reload does not change version');
    assert.deepEqual(await state(page), { installing: false, waiting: true, active: 'activated' });

    page = await coldStart(app, page);
    assert.equal(await page.title(), 'Lune 2');
    await page.waitForFunction(async () => (await caches.keys()).length === 2);
    const content = await cacheContent(page);
    assert.deepEqual(Object.keys(content).sort(), ['another-site', second]);
    assert.deepEqual(content['another-site'], [`${app.url}index.html`]);
  });
});

test('a failed or partial update leaves the version in use working', async (t) => {
  const copy = await withCopy(t);
  await using(copy.app, async () => {
    const { app, dir } = copy;
    let { page } = app;
    await page.goto(app.url);
    await installed(page);
    const first = `lune-${copy.version()}`;
    const sw = readFileSync(path.join(dir, 'sw.js'));
    const french = readFileSync(path.join(dir, 'js/fr.js'));

    const stillFirst = async (why) => {
      page = await coldStart(app, page);
      assert.equal(await page.title(), 'Lune', why);
      assert.deepEqual(Object.keys(await cacheContent(page)), [first], why);
    };

    copy.publish('Lune 2');
    rmSync(path.join(dir, 'js/fr.js'));
    assert.equal(await update(page), 'redundant');
    await stillFirst('a file is missing');

    writeFileSync(path.join(dir, 'js/fr.js'), french);
    appendFileSync(path.join(dir, 'js/fr.js'), '// another version\n');
    assert.equal(await update(page), 'redundant');
    await stillFirst('a file comes from another version');

    writeFileSync(path.join(dir, 'js/fr.js'), french);
    assert.equal(await update(page), 'installed');
    page = await coldStart(app, page);
    assert.equal(await page.title(), 'Lune 2', 'the same version installs once it is complete');

    // Going back to the first version, caught halfway: same cache name as an older one.
    writeFileSync(path.join(dir, 'sw.js'), sw);
    assert.equal(await update(page), 'redundant');
    page = await coldStart(app, page);
    assert.equal(await page.title(), 'Lune 2');
  });
});

const LOSSES = {
  'the whole cache': async () => { for (const name of await caches.keys()) await caches.delete(name); },
  'one module': async () => (await caches.open((await caches.keys())[0])).delete('js/main.js'),
  'the stylesheet': async () => (await caches.open((await caches.keys())[0])).delete('css/app.css'),
};
for (const [what, lose] of Object.entries(LOSSES)) {
  test(`when the browser loses ${what}, the next opening online repairs it and keeps the vault`, () =>
    using(openServed(), async (app) => {
      const { server } = app;
      let { page } = app;
      await page.goto(app.url);
      await createPin(page);
      await enterPeriods(page, MOCKUP_HISTORY);
      await installed(page);
      await page.waitForLoadState('networkidle');
      await page.evaluate(lose);

      // Without network at that moment: the browser's own error page, and nothing is lost.
      server.down(true);
      await assert.rejects(page.goto(app.url), /ERR_FAILED/);
      const before = server.log.length;
      await assert.rejects(page.goto(app.url));
      assert.ok(server.log.slice(before).some((r) => r.url === '/lune/'), 'the worker gave way');
      server.down(false);

      await page.close();
      page = await app.context.newPage();
      await page.clock.setFixedTime(new Date(at(TODAY)));
      await page.goto(app.url);
      await heading(page, 'Entrez votre code');
      await typePin(page);
      await page.locator('.home').waitFor();
      await button(page, 'Historique').tap();
      await page.getByText('Cycle en cours').waitFor();
      assert.equal(await page.locator('.rows li').count(), MOCKUP_HISTORY.length);

      // Offline use is back, with every file.
      await installed(page);
      await page.waitForLoadState('networkidle');
      const from = server.log.length;
      await page.reload();
      await heading(page, 'Entrez votre code');
      assert.deepEqual(server.log.slice(from).filter((r) => r.url !== SW), []);
      assert.deepEqual(Object.values(await cacheContent(page)), [appFiles().map((f) => app.url + f).sort()]);
    }));
}

test('a stored file cut short on the disk is repaired the same way', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'lune-'));
  const server = await startServer(0);
  let context;
  t.after(async () => {
    await context?.close();
    await server.close();
    rmSync(dir, { recursive: true });
  });
  const open = async () => {
    context = await chromium.launchPersistentContext(dir, { hasTouch: true });
    return context.newPage();
  };
  let page = await open();
  await page.goto(server.url);
  await createPin(page);
  await installed(page);
  // Here the HTTP cache works (openApp turns it off): installing must not take files from it.
  assert.equal(server.log.filter((r) => r.url === '/lune/js/main.js').length, 2);
  await context.close(); // everything is written

  const entries = readdirSync(dir, { recursive: true })
    .filter((name) => name.includes('CacheStorage') && name.endsWith('_0'))
    .map((name) => path.join(dir, name))
    .filter((file) => readFileSync(file).subarray(0, 300).includes('/js/main.js'));
  assert.equal(entries.length, 1);
  truncateSync(entries[0], statSync(entries[0]).size / 2 | 0);

  page = await open();
  await assert.rejects(page.goto(server.url), /ERR_FAILED/);
  await page.close();
  page = await context.newPage();
  await page.goto(server.url);
  await heading(page, 'Entrez votre code');
});

test('a rollback caught halfway does not delete the cache in use', async (t) => {
  const copy = await withCopy(t);
  await using(copy.app, async () => {
    const { app: { page, url }, dir } = copy;
    await page.goto(url);
    await installed(page);
    const first = `lune-${copy.version()}`;
    const sw = readFileSync(path.join(dir, 'sw.js'));
    copy.publish('Lune 2');
    assert.equal(await update(page), 'installed');

    writeFileSync(path.join(dir, 'sw.js'), sw); // version 1 again, with the page of version 2
    const outcome = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      const { waiting } = r;
      const worker = (await r.update()).installing;
      while (worker.state === 'installing') await new Promise((resolve) => setTimeout(resolve, 20));
      return [worker.state, r.waiting === waiting];
    });
    assert.deepEqual(outcome, ['redundant', true]);
    assert.equal((await cacheContent(page))[first]?.length, appFiles().length);
    await page.reload();
    await button(page, 'Commencer').waitFor();
    assert.equal(await page.title(), 'Lune');
  });
});

test('the app works when registration is refused or impossible', async () => {
  for (const broken of [
    () => { navigator.serviceWorker.register = () => Promise.reject(new Error('refused')); },
    () => { Object.defineProperty(navigator, 'serviceWorker', { value: undefined }); },
  ]) {
    await using(openApp({ now: at(TODAY) }), async (app) => {
      await app.page.addInitScript(broken);
      await app.page.goto(app.url);
      await createPin(app.page);
      await button(app.page, 'Plus tard').tap();
      await app.page.locator('.home').waitFor();
      assert.deepEqual(app.consoleErrors, []);
    });
  }
});

test('the manifest is accepted by the browser and says nothing about the app', () =>
  using(openApp({ now: at(TODAY) }), async (app) => {
    await app.page.goto(app.url);
    await installed(app.page);
    const session = await app.context.newCDPSession(app.page);
    const { url, errors, data } = await session.send('Page.getAppManifest');
    assert.equal(url, `${app.url}manifest.webmanifest`);
    assert.deepEqual(errors, []);
    const manifest = JSON.parse(data);
    assert.equal(manifest.name, 'Lune');
    assert.doesNotMatch(data, /r[èe]gle|cycle|fertil|ovul|p[ée]riode|menstr|sant[ée]|health/i);
    for (const { src, sizes } of manifest.icons) {
      const png = readFileSync(path.join(APP, src));
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
    }
  }));
