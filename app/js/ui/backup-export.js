// Making a backup: passphrase, then sending the file to another application or saving it.
import { h } from './dom.js';
import { fr } from '../fr.js';
import { today } from '../core/dates.js';
import { markBackup } from '../core/model.js';
import { exportBackup } from '../store/backup.js';
import { askPassphrase } from './passphrase.js';
import { download } from './download.js';
import { openSheet } from './sheet.js';
import { toast } from './messages.js';

export async function backUp(ctx) {
  const t = fr.share;
  let periods; // what the file holds
  try {
    const file = await askPassphrase({
      title: t.backupPassTitle,
      text: t.backupPassText,
      choose: true,
      use: async (passphrase) => {
        // Another window may have recorded something since this one read the data.
        if (!(await ctx.sync())) return null;
        // The file says itself that it is a backup of today, so a restore shows the right date.
        const data = markBackup(ctx.data, today());
        periods = JSON.stringify(data.periods);
        return exportBackup(data, passphrase);
      },
    });
    if (file) await offerFile(ctx, file, periods);
  } catch {
    toast(fr.errors.generic);
  }
}

/** Whether this browser can hand this very file to another application. */
function canSend(data) {
  try {
    return typeof navigator.share === 'function' && navigator.canShare(data);
  } catch {
    return false;
  }
}

/**
 * The file is ready before this sheet opens: `navigator.share` needs a tap that is only a few
 * seconds old, and deriving the key may take longer than that.
 */
function offerFile(ctx, { filename, type, bytes }, periods) {
  const t = fr.share;
  return openSheet(t.backupReady, (close) => {
    const status = h('p', { class: 'soft', role: 'status' });
    const error = h('p', { class: 'error', role: 'alert' });
    const say = (good, bad = '') => { status.textContent = good; error.textContent = bad; };

    /** Called only once the file has left the app. */
    async function record(done) {
      const dated = await ctx.commit((data, now) => {
        const marked = markBackup(data, now);
        // Another window may have recorded something that this file does not hold.
        marked.meta.changedSinceBackup = JSON.stringify(data.periods) !== periods;
        return marked;
      }, { rethrow: true, retry: true }).catch(() => false);
      say(dated ? done : t.backupUndated);
    }

    // What the other application shows next to the file: nothing but the name of the app.
    const shared = { title: fr.appName, files: [new File([bytes], filename, { type })] };
    async function send() {
      say('');
      try {
        await navigator.share(shared);
      } catch (err) {
        // AbortError: the user gave up. InvalidStateError: a second tap while it is open.
        if (err.name !== 'AbortError' && err.name !== 'InvalidStateError') say('', t.backupSendFailed);
        return;
      }
      await record(t.backupSent);
    }
    async function save() {
      say('');
      download(filename, bytes, type);
      await record(t.backupSaved);
    }

    const sendable = canSend(shared);
    const button = (look, text, onclick) => h('button', { type: 'button', class: `btn ${look}`, onclick }, text);
    return h('div', { class: 'stack' },
      h('p', { class: 'soft' }, t.backupReadyText),
      // Read from the page: the app does not know where it is published.
      h('div', { class: 'address' },
        h('p', { class: 'soft' }, t.backupAddress),
        h('p', { class: 'address-text' }, location.origin + location.pathname),
        h('p', { class: 'soft' }, t.backupAddressNote)),
      sendable && button('btn-primary', t.sendBackup, send),
      button(sendable ? 'btn-outline' : 'btn-primary', t.saveBackup, save),
      status,
      error,
      button('btn-quiet', t.close, () => close()));
  });
}
