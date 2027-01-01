// Offline use. Every file of the app is stored when it is installed; afterwards the app is
// answered from that store only, never from the network (docs/contracts/ARCHITECTURE.md).
// A new version waits until no window of the app is open: there is no skipWaiting on purpose.

// <generated> by `npm run update-sw`, do not edit by hand
const VERSION = '832fa948ab0e1ce7';
const FILES = {
  'css/app.css': 'sha256-LThbEKA4UJw5koGHPVgPpEuJSf2vlZpkuqH3kZN9z9s=',
  'fonts/LICENSE-inter.txt': 'sha256-W5MhpCmM/razQ1QWShw6/D2xFFaZhMUCubNdmI/VjFc=',
  'fonts/LICENSE-space-grotesk.txt': 'sha256-xt7GhYJfc7GMIJJv3cZegxVkLhKYbxXbBpkXCUCgnvw=',
  'fonts/inter-latin-wght-normal.woff2': 'sha256-BKlAZrPzKCuvkbsslOdFgAUVhht+iCQUKP8/cPYZ4ZI=',
  'fonts/space-grotesk-latin-wght-normal.woff2': 'sha256-wwvGzJBb4XRuswRSQ3nFHOBGnhjmX/hIpO0IJri/yI4=',
  'icons/icon-192.png': 'sha256-/DxtXBUX0uxhn4yHgZPhzgWk16oRiqKWIinzm2WqJwY=',
  'icons/icon-512.png': 'sha256-0Gr/GN6T9Yb65EcWh7WGNtxOj0MM3M2qzd34GAoQavE=',
  'icons/icon-maskable-512.png': 'sha256-7LvZAwaIaRmjK7rRse0+LWxFKd5DsFLkl6iwBDPDCF4=',
  'index.html': 'sha256-kMo3YmZiG0LVuZV0PztWuCF6g1XRxIfwpa+F06X1tu4=',
  'js/core/dates.js': 'sha256-8FKpBWXNf/cuV+eVcOjJVY0wv0EkoU3dyel2S9Ui1DI=',
  'js/core/model.js': 'sha256-8BGNMgwE8tAZpAcew5dml+6vSwf5CXLjVWizmQ4nZeg=',
  'js/core/predict.js': 'sha256-R4Lg7brPG0OL6WX83KtScobMR0tGyEZqZ69a0kckOHQ=',
  'js/fr.js': 'sha256-1rpKAKD8vFYp7CdLMIKh9DtJfgdV2npDvsL4CFEne+g=',
  'js/ics.js': 'sha256-/l9GsxUqEVpW6S1IGfxgg4hR6gTWkEK4H4twUc4KHWU=',
  'js/import/clue.js': 'sha256-nGL9KI09QLMr+k+a+XzphuKGODR7WXRoefKeYfaJo5c=',
  'js/import/index.js': 'sha256-AakF7eNyIx2FNL7wVs1h5HApF2K06JBAUzMeBeLbaPs=',
  'js/import/zip.js': 'sha256-8loTjqHjGJ4m5ZOEGQSNtvQrs5LeYG5Jr1IpOxz0Tt0=',
  'js/main.js': 'sha256-8t4Gp6tvTg8URAwThdM6MEc1er89p2xwP4ufoEoBXa8=',
  'js/offline.js': 'sha256-YCbvDp62oif7psnJMEaQIOPoBLPx+eSFO0X4SUUGMIo=',
  'js/share/link.js': 'sha256-LNhHVbl3WrmuIN/EBa04n7BcyRbdZld0Z1PxO2yNjUo=',
  'js/store/backup.js': 'sha256-8ZzKYAVGZwUkx+G2kuWvvGJfWob0GQJwWJxncOI8rvM=',
  'js/store/envelope.js': 'sha256-AgUGMS8kuDPTc9X2p4pcBeQ060ZdRLyyoPnoImfbeM8=',
  'js/store/kdf.js': 'sha256-88LHKMWRn8/fFcE3xk6wqwhgW0K8Owe6mm+utROL1Po=',
  'js/store/plaintext.js': 'sha256-8PxFxoO1+z8BbBH9klSUiMUIbBQD1UDJcqMWqY1LEm8=',
  'js/store/vault.js': 'sha256-xE55Lb3netJhE53xJksMDyz30hJtw+BbBEODLDd/UJ8=',
  'js/ui/backup-advice.js': 'sha256-HoUTngdmvs9MxjHbLU3U2+URg8rh3e+phOwhYNI90T0=',
  'js/ui/backup-export.js': 'sha256-564Lpw4MjT5qeSdxQWeFyl5GOjCi+Wc76FIo3vzOwDI=',
  'js/ui/backup-file.js': 'sha256-pCPbI7QarlbvYYwij9b8vKs+2LZUTB+IipWHnmxgNyc=',
  'js/ui/calendar.js': 'sha256-34OLodVQxtE0cFKgq0k9WJiCy8Qcb9myQqjp1RDtwHM=',
  'js/ui/dom.js': 'sha256-HhHvMFPgFZmtNhZUfarsuGtXuofzzioi+WWOtuniHwU=',
  'js/ui/download.js': 'sha256-e2UkUDLVuwS3XJoNoH39k//tkHt4R7BRYGdNmg3MH7o=',
  'js/ui/edit-sheet.js': 'sha256-ANgM/IVM0HH3JVpIGLy/mwsGnb2eVnXUzMMcNU5gC4I=',
  'js/ui/history.js': 'sha256-OEe4ZykJeAB7NYmtU9XB6+RX6793Vw07vW4vfP8PyAI=',
  'js/ui/home.js': 'sha256-3Jh3XBVxXs8SiiYUwGvtFBV8JmXUtxnCC5Hq4Wq5SrE=',
  'js/ui/import-entry.js': 'sha256-y3qZx5PR4tqKFu28uY3wyf+4+CHyuVR10Q6T86ZbaYk=',
  'js/ui/import-sheet.js': 'sha256-m3YlFg/3htePft6LWnJqnN6UJJFyB27PXpOvbIsD5Nk=',
  'js/ui/lock-screen.js': 'sha256-x/Y7dG0ssCyyIgZUKOyXSp+hiWaXG+UNtUsEVpxFN0I=',
  'js/ui/messages.js': 'sha256-2Omepl5s+T/phJDz33PFnVG1xSnXHNMy3fJwkUR+oMc=',
  'js/ui/partner-link.js': 'sha256-f45sRsi4vTNz5gROGvKgbkxA3Gy2gvuNpEZOdoQx4Cg=',
  'js/ui/partner-view.js': 'sha256-Z/P+pxQQ5V+svaxrcn+DC5+0sRSAVMulsvCVVgv5Phg=',
  'js/ui/passphrase.js': 'sha256-3R492DnXoezr6HHTwDOK4xcpWO/1Pl3Drn3xWLag3FA=',
  'js/ui/period-fields.js': 'sha256-FsK5C8yx+mXkYhBBIwF+r6Nco/vjcVMH3Ruh9yLIYVY=',
  'js/ui/pin-attempts.js': 'sha256-4/mig2nJYxegK25JKWNYPIC0RS0EY5dpWwg0NQjYSKk=',
  'js/ui/pin-change.js': 'sha256-3s/s3tYkH+UwWDXY7UVkvs3q+S9ATHOrXgfS+qCOytM=',
  'js/ui/pin-pad.js': 'sha256-3M9YlnSM+aGe3Z5pOSh8JnHer0yzOKxU2wL61teKe8g=',
  'js/ui/ring.js': 'sha256-qqlsRE1tcc2oNJSBwi4acKGnWAH660ANAEp5xyu9JP0=',
  'js/ui/share-actions.js': 'sha256-RJlnbOAsM7VuuWvLMrkvoAgCHbjMGz43Fq9nt5Gn8r4=',
  'js/ui/share-screen.js': 'sha256-UiFkRLKILTU/BAbHYafq53gUvGsofa5oCt5vgqDXTVw=',
  'js/ui/sheet.js': 'sha256-j+JuOKfNFopecZDbflZf+M4nq30TegHLmbjzQvvfM3s=',
  'js/ui/welcome.js': 'sha256-M3xF5ZULNEjc7YqrfaOuu479cI4TPVMqGlAFSLK2UHM=',
  'js/version.js': 'sha256-ExpF0QnSqtWp1zYQi0LehjcJyC76HxZDD9qdeq8Yr0M=',
  'manifest.webmanifest': 'sha256-40INIom2l5eOuj9I45F6Lr+DZoE/ihL6QNuqkAzF3Es=',
};
// </generated>

const PREFIX = 'lune-'; // the Cache API is shared by every site of the same origin
const CACHE = PREFIX + VERSION;
const SCOPE = new URL('./', self.location.href);
const address = (name) => new URL(name, SCOPE).href;

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('fetch', (event) => event.respondWith(answer(event.request)));

/**
 * All or nothing: one missing file, or one that does not match its hash (a deployment caught
 * halfway), makes the installation fail. The version in use stays; the browser tries again later.
 */
async function install() {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(Object.entries(FILES).map(([name, integrity]) =>
      new Request(address(name), { integrity, cache: 'reload', credentials: 'omit' })));
  } catch (err) {
    // Not empty: an earlier installation of this same version, perhaps the one in use.
    if ((await cache.keys()).length === 0) await caches.delete(CACHE);
    throw err;
  }
}

async function activate() {
  const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE);
  await Promise.all(old.map((name) => caches.delete(name)));
  await self.clients.claim(); // the very first visit is offline too, without a reload
}

/** The address is reduced to a file name: a query or a fragment is neither used nor kept. */
async function answer(request) {
  const { origin, pathname } = new URL(request.url);
  if (origin !== SCOPE.origin || !pathname.startsWith(SCOPE.pathname)) return Response.error();
  const name = pathname.slice(SCOPE.pathname.length) || 'index.html';
  if (name === 'index.html' && !(await isComplete())) {
    // The browser lost files: give way, so that the next opening loads the app as on a first
    // visit. Otherwise only clearing the site's data, vault included, would open it again.
    await self.registration.unregister();
    return Response.error();
  }
  return (await stored(name)) ?? Response.error();
}

/** The stored file, or undefined when it is missing or unreadable. */
const stored = (name) => caches.match(address(name), { cacheName: CACHE }).catch(() => undefined);

/**
 * True when everything the app needs to start is stored. Checked for the page, not for each
 * file: a page that opens, even blank, registers sw.js again and would cancel the repair.
 */
async function isComplete() {
  const needed = Object.keys(FILES).filter((name) => /\.(html|js|css)$/.test(name));
  return (await Promise.all(needed.map(stored))).every(Boolean);
}
