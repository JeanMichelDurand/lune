// PIN lock, forgotten PIN and damaged data. No cycle data is in the page at this point.
import { h } from './dom.js';
import { fr } from '../fr.js';
import * as vault from '../store/vault.js';
import { pinPad, waitOn } from './pin-pad.js';
import { unlockWithPin, forgetFailures } from './pin-attempts.js';
import { confirmSheet } from './sheet.js';
import { toast } from './messages.js';

/**
 * `app`: { show(element), enter(data), start(), showRetry(text) } from main.js.
 */
export function showLock(app) {
  const t = fr.pin;
  const pad = pinPad({
    footer: [h('button', { type: 'button', class: 'link', onclick: () => showForgotten(app) }, t.forgot)],
    async onPin(pin) {
      if (!pad.element.isConnected) return; // a share link took the screen meanwhile
      try {
        app.enter(await unlockWithPin(pin));
      } catch (err) {
        if (!pad.element.isConnected) return; // something else is shown by now
        if (err.message === 'bad-pin') pad.say(t.wrong);
        else if (err.message === 'too-many-attempts') waitOn(pad, err.retryInSeconds);
        else if (err.message === 'corrupt') showCorrupt(app);
        else if (err.message === 'unsupported-version') app.showRetry(fr.errors.unknownFormat);
        else if (err.message === 'no-vault') await app.start();
        else pad.say(fr.errors.storage);
      }
    },
  });
  pad.ask({ title: t.unlockTitle });
  app.show(pad.element);
}

async function wipe(app) {
  const t = fr.pin;
  if (!(await confirmSheet({ title: t.wipe, text: t.wipeConfirm, action: t.wipe }))) return;
  try {
    await vault.wipe();
    forgetFailures();
    await app.start();
  } catch {
    toast(fr.errors.storage);
  }
}

function showForgotten(app) {
  const t = fr.pin;
  app.show(h('main', { class: 'screen plain' },
    h('h1', { tabindex: '-1' }, t.forgot),
    h('p', { class: 'soft' }, t.forgotText),
    h('button', { type: 'button', class: 'btn btn-danger', onclick: () => wipe(app) }, t.wipe),
    h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => showLock(app) }, t.cancel)));
}

export function showCorrupt(app) {
  app.show(h('main', { class: 'screen plain' },
    h('h1', { tabindex: '-1' }, fr.appName),
    h('p', { role: 'alert' }, fr.errors.corrupt),
    h('p', { class: 'soft' }, fr.errors.corruptNext),
    h('button', { type: 'button', class: 'btn btn-danger', onclick: () => wipe(app) }, fr.pin.wipe)));
}
