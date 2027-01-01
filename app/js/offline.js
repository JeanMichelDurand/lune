// Offline use: registers sw.js once the first screen is there. The app works the same when
// this fails (private window, full storage, no network): the next opening tries again.

async function register() {
  try {
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  } catch {
    // Nothing to tell the user: the app is open and working.
  }
}

if (document.readyState === 'complete') register();
else window.addEventListener('load', register, { once: true });
