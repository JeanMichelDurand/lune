// The share link, on both phones. Every date, history and passphrase is invented.
import { test } from './test.js';
import assert from 'node:assert/strict';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { openApp } from './helpers.js';
import {
  MOCKUP_HISTORY, PASSPHRASE, PIN, appFiles, at, background, bodyText, button, heading, launched, openAppAt,
  reopen, typePin, using,
} from './ui-helpers.js';
import { buildShareLink, openShare, readShareFragment } from '../../app/js/share/link.js';

const SNAPSHOT = {
  v: 1, sharedOn: '2026-12-28', lastStart: '2026-12-15', lastEnd: '2026-12-19', cycleLength: 28, periodLength: 5, margin: 2,
};
const NAMES_IT = /règle|cycle|fertil|ovul|conjoint|partag/i;
const LEAVE = 'Fermer cette vue';
const REOPEN = 'Pour revoir cette page, rouvrez le lien reçu.';

/** A link built outside the browser, so that each test chooses its dates. */
const linkFor = (base, changes = {}) => {
  const { sharedOn, lastStart, lastEnd, ...lengths } = { ...SNAPSHOT, ...changes };
  return buildShareLink({ ...lengths, last: { start: lastStart, end: lastEnd } }, sharedOn, PASSPHRASE, base);
};

async function unlockView(page, passphrase = PASSPHRASE) {
  await heading(page, 'Vue partagée');
  await page.getByText(REOPEN).waitFor();
  await page.getByLabel('Phrase secrète', { exact: true }).fill(passphrase);
  await button(page, 'Ouvrir').tap();
}

/** Opens a link on a phone that has never seen the app, up to the read-only view. */
const withView = (date, changes, body) => using(openApp({ now: at(date) }), async (app) => {
  await app.page.goto(await linkFor(app.url, changes));
  await unlockView(app.page);
  await app.page.locator('.partner').waitFor();
  await body(app, await bodyText(app.page));
  assert.deepEqual(app.consoleErrors, []);
});

// ---------- Creating a link ----------

const openSharePage = (page) => page.getByRole('button', { name: /^Partager et sauvegarder/ }).tap();

async function createLink(page) {
  await button(page, 'Créer le lien de partage').tap();
  const pass = page.getByRole('dialog', { name: 'Phrase secrète du partage' });
  await pass.getByText(/Une phrase secrète oubliée ne peut pas être retrouvée/).waitFor();
  await pass.getByLabel('Phrase secrète', { exact: true }).fill('trop court');
  await button(pass, 'Valider').tap();
  await pass.getByText('La phrase secrète doit compter au moins 12 caractères.').waitFor();
  await pass.getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
  await pass.getByLabel('Confirmer la phrase secrète').fill(PASSPHRASE);
  await button(pass, 'Valider').tap();
  const sheet = page.getByRole('dialog', { name: 'Le lien est prêt.' });
  await sheet.getByText(/Un lien envoyé ne peut pas être annulé/).waitFor();
  return sheet;
}

test('creating a link: sent with the Web Share API, recorded only once it is sent', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.evaluate(() => {
      window.shared = [];
      navigator.share = async (data) => {
        window.shared.push({ data, activated: navigator.userActivation.isActive });
        if (window.refusal) throw new DOMException('x', window.refusal);
      };
    });
    const refuseWith = (name) => page.evaluate((value) => { window.refusal = value; }, name);
    await openSharePage(page);
    let sheet;
    await app.assertNoRequestDuring(async () => { sheet = await createLink(page); });

    await refuseWith('AbortError');
    await button(sheet, 'Envoyer le lien').tap();
    assert.match(await bodyText(page), /Aucun partage pour le moment/);
    await refuseWith('NotAllowedError');
    await button(sheet, 'Envoyer le lien').tap();
    await sheet.getByText(/L'envoi n'a pas abouti/).waitFor();
    assert.match(await bodyText(page), /Aucun partage pour le moment/);
    await refuseWith(null);
    await button(sheet, 'Envoyer le lien').tap();
    await page.getByText('Dernier partage\u00a0: vendredi 1er janvier').waitFor();
    await button(sheet, 'Fermer').tap();

    const shared = await page.evaluate(() => window.shared);
    assert.equal(shared.length, 3);
    for (const { data, activated } of shared) {
      assert.equal(activated, true);
      assert.deepEqual(Object.keys(data).sort(), ['title', 'url']);
      assert.doesNotMatch(data.title, NAMES_IT);
      assert.ok(data.url.startsWith(`${app.url}#s=`));
    }
    const { hash } = new URL(shared[2].data.url);
    assert.deepEqual(await openShare(readShareFragment(hash), PASSPHRASE), { ...SNAPSHOT, sharedOn: '2027-01-01' });
    assert.ok(!(await page.content()).includes(hash.slice(3)), 'the link is never in the page');
    assert.equal(page.url(), app.url);

    await reopen(app, '2027-01-02');
    await openSharePage(page);
    await page.getByText('Dernier partage\u00a0: vendredi 1er janvier').waitFor();
    assert.deepEqual(app.consoleErrors, []);
  }));

test('creating a link: copied when the phone cannot share', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async ({ page, context, url }) => {
    await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined }); });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openSharePage(page);
    const sheet = await createLink(page);
    assert.equal(await button(sheet, 'Envoyer le lien').count(), 0);
    assert.match(await bodyText(page), /Aucun partage pour le moment/);
    await button(sheet, 'Copier le lien').tap();
    await sheet.getByText('Lien copié.').waitFor();
    await page.getByText('Dernier partage\u00a0: vendredi 1er janvier').waitFor();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(copied.startsWith(`${url}#s=`));
    assert.equal((await openShare(readShareFragment(new URL(copied).hash), PASSPHRASE)).lastStart, '2026-12-15');
  }));

test('no link without a period, nor once the expected date has passed', async () => {
  await using(launched('2027-01-01'), async ({ page }) => {
    await openSharePage(page);
    await button(page, 'Créer le lien de partage').tap();
    await page.getByText("Enregistrez d'abord un début de règles.").waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
  });
  await using(launched('2027-01-15', MOCKUP_HISTORY), async ({ page }) => {
    await openSharePage(page);
    await button(page, 'Créer le lien de partage').tap();
    await page.getByText(/Enregistrez vos prochaines règles avant de créer un lien/).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
  });
});

// ---------- Opening a link ----------

test('the partner sees mockup 6; the fragment is never sent and nothing is stored', async () => {
  const received = []; // what really reaches the server, headers included
  const listen = ({ request }) => received.push(`${request.url} ${request.rawHeaders.join(' ')}`);
  subscribe('http.server.request.start', listen);
  try {
    await using(openApp({ now: at('2027-01-01') }), async (app) => {
      const { page, context } = app;
      await context.addInitScript(() => {
        window.touched = [];
        const spy = (object, name) => {
          const original = object[name];
          object[name] = function spied(...args) { window.touched.push(name); return original.apply(this, args); };
        };
        for (const name of ['open', 'deleteDatabase']) spy(IDBFactory.prototype, name);
        for (const name of ['getItem', 'setItem']) spy(Storage.prototype, name);
        for (const name of ['open', 'match']) spy(CacheStorage.prototype, name);
        for (const name of ['pushState', 'replaceState']) spy(History.prototype, name);
      });
      const link = await linkFor(app.url);
      const secret = new URL(link).hash.slice(3);
      await page.goto(link.replace('#', '?added=by-a-messenger#'));
      await heading(page, 'Vue partagée');
      assert.equal(page.url(), app.url, 'the address bar is clean before the passphrase is typed');
      assert.equal(await page.getByText('Entrez votre code').count(), 0);

      await app.assertNoRequestDuring(async () => {
        await unlockView(page, 'une autre phrase secrète');
        await page.getByText('La phrase secrète ne correspond pas.').waitFor();
        await unlockView(page);
        await page.locator('.partner').waitFor();
      });
      await heading(page, 'Vendredi 1er janvier');
      const text = await bodyText(page);
      assert.match(text, /Lecture seule\. Partagé le lundi 28 décembre\./);
      assert.match(text, /Jour\s+18\s+du cycle/);
      assert.match(text, /Prochaines règles\s+vers le 12 janvier/);
      assert.match(text, /Période fertile suivante\s+21 au 27 janvier/);
      assert.match(text, /Ces dates sont des estimations\./);
      assert.ok(text.includes(REOPEN));
      assert.match(text, /Elles ne conviennent pas comme moyen de contraception\./);
      assert.equal(await page.getByRole('button').count(), 1, 'nothing to edit');
      assert.equal(await page.getByRole('img', { name: 'Cycle de 28 jours, jour 18' }).count(), 1);

      assert.ok(received.length > 0);
      for (const request of received) assert.ok(!request.includes(secret.slice(0, 20)), 'the fragment reached the server');
      assert.deepEqual(await page.evaluate(() => window.touched), ['replaceState']);
      assert.deepEqual(await page.evaluate(async () => ({
        databases: await indexedDB.databases(), local: localStorage.length,
        session: sessionStorage.length, state: history.state, hash: location.hash,
      })), { databases: [], local: 0, session: 0, state: null, hash: '' });
      assert.deepEqual(await context.cookies(), []);
      // The app's own files are kept on this phone too (sw.js).
      const cached = await page.evaluate(async () => {
        const urls = [];
        for (const name of await caches.keys()) {
          for (const { url } of await (await caches.open(name)).keys()) urls.push(url);
        }
        return urls;
      });
      assert.deepEqual(cached.sort(), appFiles().map((f) => app.url + f).sort(), 'the files of the app, nothing of the link');

      // Leaving: nothing of the view remains, and the app starts normally.
      await button(page, LEAVE).tap();
      await button(page, 'Commencer').waitFor();
      assert.doesNotMatch(await page.content(), /janvier|décembre|fertile/);
      assert.deepEqual(app.consoleErrors, []);
    });
  } finally {
    unsubscribe('http.server.request.start', listen);
  }
});

test('a damaged link is explained before any passphrase is asked', () =>
  using(openApp({ now: at('2027-01-01') }), async (app) => {
    const { page } = app;
    const link = await linkFor(app.url);
    for (const damaged of [`${app.url}#s=`, link.replace('#s=T', '#s=U'), link.slice(0, -40), `${link}.`]) {
      await page.goto('about:blank');
      await page.goto(damaged);
      await page.getByText("Ce lien est incomplet ou n'est pas un lien Lune.").waitFor();
      assert.equal(await page.locator('input').count(), 0);
      assert.equal(page.url(), app.url);
    }
    await button(page, LEAVE).tap();
    await button(page, 'Commencer').waitFor();
    assert.deepEqual(app.consoleErrors, []);
  }));

test('period in progress, then its usual length has passed without a known end', async () => {
  const open = { sharedOn: '2026-12-28', lastStart: '2026-12-28', lastEnd: null };
  await withView('2027-01-01', open, async ({ page }, text) => { // day 5 of 5
    assert.match(text, /Jour\s+5\s+des règles/);
    assert.match(text, /Règles\s+en cours/);
    assert.match(text, /Prochaines règles\s+vers le 25 janvier/);
    // The phone stays on this screen past midnight.
    await page.clock.setFixedTime(new Date(at('2027-01-02')));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await heading(page, 'Samedi 2 janvier');
    const later = await bodyText(page);
    assert.match(later, /Jour\s+6\s+du cycle/);
    assert.doesNotMatch(later, /en cours/);
  });
});

test('around the expected date, then an outdated link: a late period is never announced', async () => {
  await withView('2027-01-14', {}, (app, text) => { // next.latest
    assert.match(text, /Prochaines règles\s+prévues ces jours-ci/);
    assert.ok(text.includes(REOPEN));
  });
  for (const date of ['2027-01-15', '2027-06-01']) { // late, then stale
    await withView(date, {}, (app, text) => {
      assert.match(text, /Ce lien est ancien\. Demandez-lui un nouveau lien\./);
      assert.ok(!text.includes(REOPEN), 'the same link would be outdated again');
      assert.match(text, /Partagé le lundi 28 décembre\./);
      assert.match(text, /moyen de contraception/);
      assert.doesNotMatch(text, /retard|Jour\s+\d|vers le|au \d/);
    });
  }
});

test('a link dated "tomorrow" by another time zone, and a phone with a wrong date', async () => {
  const tomorrow = { sharedOn: '2027-01-02', lastStart: '2027-01-02', lastEnd: null };
  await withView('2027-01-01', tomorrow, (app, text) => {
    assert.match(text, /Partagé le vendredi 1er janvier\./);
    assert.match(text, /Jour\s+1\s+des règles/);
  });
  await withView('2026-12-26', {}, (app, text) => {
    assert.match(text, /La date de ce téléphone semble incorrecte/);
    assert.match(text, /moyen de contraception/);
    assert.doesNotMatch(text, /Jour\s+-?\d|vers le/);
  });
});

const SHOWN = /janvier|décembre|fertile|Jour/;
const pageText = (page) => page.evaluate(() => document.body.textContent);

test('after more than 5 minutes in the background, the passphrase is asked again', () =>
  withView('2027-01-01', {}, async (app) => {
    const { page } = app;
    await background(app, 299);
    assert.equal(await page.locator('.partner').count(), 1);
    await app.assertNoRequestDuring(async () => {
      for (const seconds of [301, -60]) { // the second one: the clock was set back
        await background(app, seconds);
        await heading(page, 'Vue partagée');
        assert.doesNotMatch(await pageText(page), SHOWN);
        assert.equal(await page.getByLabel('Phrase secrète', { exact: true }).inputValue(), '');
        await unlockView(page, 'une autre phrase secrète');
        await page.getByText('La phrase secrète ne correspond pas.').waitFor();
        await unlockView(page); // the link need not be opened again
        await page.getByText('vers le 12 janvier').waitFor();
      }
    });
    // Once asked again, a new day does not bring the view back.
    await background(app, 24 * 3600);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await heading(page, 'Vue partagée');
    assert.doesNotMatch(await pageText(page), SHOWN);
  }));

test('a passphrase typed, or being checked, does not survive 5 minutes in the background', () =>
  using(openApp({ now: at('2027-01-01') }), async (app) => {
    const { page } = app;
    await page.goto(await linkFor(app.url));
    await page.getByLabel('Phrase secrète', { exact: true }).fill(PASSPHRASE);
    await background(app, 301);
    assert.equal(await page.getByLabel('Phrase secrète', { exact: true }).inputValue(), '');
    // Holds the decryption until the 5 minutes have passed.
    await page.evaluate(() => {
      const original = crypto.subtle.decrypt.bind(crypto.subtle);
      crypto.subtle.decrypt = async (...args) => {
        window.decrypting = true;
        await new Promise((resolve) => { window.release = resolve; });
        return original(...args);
      };
    });
    await unlockView(page);
    await page.waitForFunction(() => window.decrypting);
    await background(app, 301);
    await page.evaluate(() => window.release());
    await page.waitForTimeout(300);
    await heading(page, 'Vue partagée');
    assert.equal(await page.locator('.partner').count(), 0);
    assert.equal(await button(page, 'Ouvrir').isEnabled(), true);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('the view is cleared while still in the background, when the phone stays awake', () =>
  using(openApp(), async (app) => {
    const { page } = app;
    await page.clock.install({ time: new Date(at('2027-01-01')) });
    await page.goto(await linkFor(app.url));
    await unlockView(page);
    await page.locator('.partner').waitFor();
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.runFor(290_000);
    assert.equal(await page.locator('.partner').count(), 1);
    await page.clock.runFor(15_000);
    assert.equal(await page.locator('.partner').count(), 0);
    assert.doesNotMatch(await pageText(page), SHOWN);
  }));

/** What a tap on a link does when the app is already open: the page is not reloaded. */
const followLink = (page, link) => page.evaluate((hash) => { window.location.hash = hash; }, new URL(link).hash);

/** Changes the date and makes the page notice it, as its 30-second check would. */
async function newDay(page, date) {
  await page.clock.setFixedTime(new Date(at(date)));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('a link opened over the unlocked app: her data is locked, then found intact', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    for (const from of ['home', 'share', 'sheet']) {
      if (from !== 'home') await openSharePage(page);
      if (from === 'sheet') await button(page, 'Exporter').tap();
      await followLink(page, await linkFor(app.url, { lastStart: '2026-12-10', lastEnd: '2026-12-13' }));
      await heading(page, 'Vue partagée');
      assert.equal(page.url(), app.url);
      assert.equal(await page.getByRole('dialog').count(), 0);
      // A new day redraws the app while it holds her data: here it must hold nothing any more.
      await newDay(page, '2027-01-02');
      await heading(page, 'Vue partagée');
      assert.equal(await page.locator('.home, .share, nav').count(), 0);
      assert.doesNotMatch(await pageText(page), SHOWN);
      await newDay(page, '2027-01-01');
      await unlockView(page);
      await page.getByText('vers le 7 janvier').waitFor();
      await button(page, LEAVE).tap();
      await heading(page, 'Entrez votre code'); // never straight back to the data
      await typePin(page);
      await page.locator('.home').waitFor();
      assert.match(await bodyText(page), /dans 11 jours\nvers le mardi 12 janvier, à 2 jours près/);
    }
    assert.deepEqual(app.consoleErrors, []);
  }));

/** Taps the last digit of a PIN, then follows a link `delay` ms later (0: in the same task). */
const lastDigitThenLink = (page, pin, hash, delay) => page.evaluate(([digit, fragment, ms]) => {
  document.querySelector(`[aria-label="Chiffre ${digit}"]`).click();
  const follow = () => { window.location.hash = fragment; };
  if (ms === 0) follow();
  else setTimeout(follow, ms);
}, [pin.at(-1), hash, delay]);

/** Asks the app's own vault module whether the key is in memory. */
const vaultIsOpen = (page) => page.evaluate(async () =>
  (await import(new URL('js/store/vault.js', window.location.href).pathname)).isUnlocked());

test('a link that arrives with the last digit of the PIN wins, and the app stays locked', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    const { hash } = new URL(await linkFor(app.url));
    for (const delay of [0, 130]) { // in the same task as the tap, then during the key derivation
      await page.reload();
      await heading(page, 'Entrez votre code');
      await typePin(page, PIN.slice(0, -1));
      await lastDigitThenLink(page, PIN, hash, delay);
      await heading(page, 'Vue partagée');
      await page.waitForTimeout(1500); // several times what an unlock takes
      assert.equal(await vaultIsOpen(page), false);
      await newDay(page, '2027-01-02');
      await heading(page, 'Vue partagée');
      assert.equal(await page.locator('.home, .pin, nav').count(), 0, `link after ${delay} ms`);
      assert.doesNotMatch(await pageText(page), SHOWN);
      await newDay(page, '2027-01-01');
      await button(page, LEAVE).tap();
      await heading(page, 'Entrez votre code');
    }
    // Once the app is open, nothing of the partner view reacts any more.
    await typePin(page);
    await page.locator('.home').waitFor();
    await page.evaluate(() => { window.samePage = true; });
    await button(page, 'Calendrier').tap();
    await page.evaluate(() => window.history.back());
    await page.locator('.home').waitFor();
    await background(app, 301);
    await heading(page, 'Entrez votre code');
    assert.equal(await page.evaluate(() => window.samePage), true, 'the page was not reloaded');
    assert.deepEqual(app.consoleErrors, []);
  }));

test('a link that arrives while the PIN is being changed: the vault stays closed, the PIN is kept', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    const { hash } = new URL(await linkFor(app.url));
    const NEW_PIN = '246802';
    for (const [moment, delay] of [['current', 0], ['current', 130], ['confirmation', 0]]) {
      assert.equal(await vaultIsOpen(page), true);
      await openSharePage(page);
      await button(page, 'Changer le code').tap();
      await heading(page, 'Entrez votre code actuel');
      if (moment === 'confirmation') {
        await typePin(page);
        await heading(page, 'Choisissez un code à 6 chiffres');
        await typePin(page, NEW_PIN);
        await heading(page, 'Confirmez votre code');
      }
      const pin = moment === 'current' ? PIN : NEW_PIN;
      await typePin(page, pin.slice(0, -1));
      await lastDigitThenLink(page, pin, hash, delay);
      await heading(page, 'Vue partagée');
      await page.waitForTimeout(1500); // several times what an unlock takes
      assert.equal(await vaultIsOpen(page), false, `${moment}, ${delay} ms`);
      await heading(page, 'Vue partagée');
      await button(page, LEAVE).tap();
      await heading(page, 'Entrez votre code');
      await typePin(page); // still the old one
      await page.locator('.home').waitFor();
    }
    assert.deepEqual(app.consoleErrors, []);
  }));

test('should another screen ever replace the view, its back gesture and 5-minute check are gone', () =>
  using(openAppAt('2027-01-01'), async (app) => {
    const { page } = app;
    for (const event of ['back', 'background']) {
      await followLink(page, await linkFor(app.url));
      await unlockView(page);
      await page.locator('.partner').waitFor();
      await page.evaluate(() => {
        window.samePage = true;
        document.getElementById('app').replaceChildren('other');
      });
      if (event === 'back') await page.evaluate(() => window.history.back());
      else await background(app, 301);
      await page.waitForTimeout(500);
      assert.equal(await page.locator('#app').innerText(), 'other', event);
      assert.equal(await page.evaluate(() => window.samePage), true, event);
    }
  }));

test('a link opened over the locked app, left with the back gesture: still locked', () =>
  using(launched('2027-01-01', MOCKUP_HISTORY), async (app) => {
    const { page } = app;
    await page.reload();
    await heading(page, 'Entrez votre code');
    await followLink(page, await linkFor(app.url));
    await unlockView(page);
    await page.locator('.partner').waitFor();
    await page.evaluate(() => window.history.back());
    await heading(page, 'Entrez votre code');
    assert.equal(await page.locator('.partner').count(), 0);
    await typePin(page);
    await page.locator('.home').waitFor();
    assert.match(await bodyText(page), /dans 11 jours/);
  }));

test('a second link replaces the first one, even while the first is being opened', () =>
  using(openAppAt('2027-01-01'), async (app) => {
    const { page } = app;
    await followLink(page, await linkFor(app.url));
    await unlockView(page);
    await followLink(page, await linkFor(app.url, { lastStart: '2026-12-20', lastEnd: null }));
    await unlockView(page);
    await page.getByText('vers le 17 janvier').waitFor();
    assert.equal(await page.getByText('vers le 12 janvier').count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  }));

test('the screens of this part fit, with real touch targets', () =>
  using(openApp({ now: at('2027-01-01') }), async (app) => {
    const { page } = app;
    await page.goto(await linkFor(app.url));
    for (const screen of ['passphrase', 'view']) {
      if (screen === 'view') {
        await page.setViewportSize({ width: 390, height: 844 });
        await unlockView(page);
        await page.locator('.partner').waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), 'no scrolling at 390 x 844');
      }
      for (const [width, height, font] of [[390, 844, '100%'], [360, 640, '100%'], [360, 740, '150%']]) {
        await page.setViewportSize({ width, height });
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, font);
        const found = await page.evaluate(() => [
          ...(document.documentElement.scrollWidth > window.innerWidth ? ['scrolls sideways'] : []),
          ...[...document.querySelectorAll('button, .field input, label.check')]
            .filter((el) => el.getBoundingClientRect().height < 43.9).map((el) => `small: ${el.textContent}`),
        ]);
        assert.deepEqual(found, [], `${screen} at ${width}x${height}, text ${font}`);
        await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
      }
    }
  }));
