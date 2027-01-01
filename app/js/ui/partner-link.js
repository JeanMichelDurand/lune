// Creating the link for the partner: passphrase, then sending or copying.
import { h } from './dom.js';
import { fr } from '../fr.js';
import { today } from '../core/dates.js';
import { markShare } from '../core/model.js';
import { computeCycle } from '../core/predict.js';
import { buildShareLink } from '../share/link.js';
import { askPassphrase } from './passphrase.js';
import { openSheet } from './sheet.js';
import { toast } from './messages.js';

export async function shareWithPartner(ctx) {
  const t = fr.share;
  const day = today();
  const cycle = computeCycle(ctx.data.periods, day);
  if (!cycle.hasData) return toast(t.nothingToShare);
  // Such a link would open as outdated at once, which would tell that the period is late.
  if (cycle.next.status === 'late' || cycle.next.status === 'stale') return toast(t.datePassed);
  try {
    const link = await askPassphrase({
      title: t.sharePassTitle,
      text: t.sharePassText,
      choose: true,
      use: (passphrase) => buildShareLink(cycle, day, passphrase, location.href),
    });
    if (link) await offerLink(ctx, link);
  } catch {
    toast(fr.errors.generic);
  }
}

/**
 * The link is ready before this sheet opens: `navigator.share` needs a tap that is only a
 * few seconds old, and deriving the key may take longer than that.
 */
function offerLink(ctx, link) {
  const t = fr.share;
  return openSheet(t.linkReady, (close) => {
    const status = h('p', { class: 'soft', role: 'status' });
    const error = h('p', { class: 'error', role: 'alert' });
    const say = (good, bad = '') => { status.textContent = good; error.textContent = bad; };

    // Called only once the link has left the app. When saving fails, commit() explains it in a
    // message that this sheet would hide.
    const record = async () => { if (!(await ctx.commit(markShare))) close(); };

    async function send() {
      say('');
      try {
        // What the other app shows next to the link: nothing but the name of the app.
        await navigator.share({ title: fr.appName, url: link });
      } catch (err) {
        // AbortError: the user gave up. InvalidStateError: a second tap while it is open.
        if (err.name !== 'AbortError' && err.name !== 'InvalidStateError') say('', t.sendFailed);
        return;
      }
      await record();
    }
    async function copy() {
      say('');
      try {
        await navigator.clipboard.writeText(link);
      } catch {
        return say('', fr.errors.generic);
      }
      say(t.linkCopied);
      await record();
    }

    const canSend = typeof navigator.share === 'function';
    const button = (look, text, onclick) => h('button', { type: 'button', class: `btn ${look}`, onclick }, text);
    return h('div', { class: 'stack' },
      h('p', { class: 'notice-box' }, t.cannotRevoke),
      canSend && button('btn-primary', t.sendLink, send),
      button(canSend ? 'btn-outline' : 'btn-primary', t.copyLink, copy),
      status,
      error,
      button('btn-quiet', t.close, () => close()));
  });
}
