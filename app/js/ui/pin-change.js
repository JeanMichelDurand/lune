// Change the PIN: current one, then the new one twice.
import { h } from './dom.js';
import { fr } from '../fr.js';
import * as vault from '../store/vault.js';
import { pinPad, choosePin, waitOn } from './pin-pad.js';
import { unlockWithPin } from './pin-attempts.js';
import { toast } from './messages.js';

export function pinChangeScreen(ctx) {
  const t = fr.pin;
  const pad = pinPad({
    onPin: (pin) => step(pin),
    footer: [h('button', { type: 'button', class: 'link', onclick: () => ctx.go('share') }, t.cancel)],
  });
  let step;

  function askCurrent() {
    pad.ask({ title: t.oldTitle });
    step = (oldPin) => attempt(async () => {
      // Checked now rather than after the new PIN has been typed twice.
      const data = await unlockWithPin(oldPin);
      if (!ctx.data) return; // locked meanwhile
      ctx.data = data;
      step = choosePin(pad, (newPin) => attempt(async () => {
        await vault.changePin(oldPin, newPin);
        if (!ctx.data) return;
        ctx.go('share');
        toast(t.changed);
      }));
    });
  }
  async function attempt(work) {
    // A share link took the screen just after the last digit: the vault must stay closed.
    if (!pad.element.isConnected) return;
    try {
      await work();
    } catch (err) {
      if (!ctx.data) return;
      if (err.message === 'conflict') {
        await ctx.reload();
        return;
      }
      askCurrent();
      if (err.message === 'bad-pin') pad.say(t.wrong);
      else if (err.message === 'too-many-attempts') waitOn(pad, err.retryInSeconds);
      else if (err.message === 'unsupported-version') pad.say(fr.errors.unknownFormat);
      else pad.say(fr.errors.notSaved);
    }
  }
  askCurrent();
  return pad.element;
}
