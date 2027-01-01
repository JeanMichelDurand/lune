// Change the PIN: current one, then the new one twice.
import { h } from './dom.js';
import { fr } from '../fr.js';
import * as vault from '../store/vault.js';
import { pinPad, choosePin, waitOn } from './pin-pad.js';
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
    step = async (oldPin) => {
      step = choosePin(pad, (newPin) => change(oldPin, newPin));
    };
  }
  async function change(oldPin, newPin) {
    try {
      await vault.changePin(oldPin, newPin);
      if (!ctx.data) return; // locked meanwhile
      ctx.go('share');
      toast(t.changed);
    } catch (err) {
      if (!ctx.data) return;
      if (err.message === 'conflict') {
        await ctx.reload();
        return ctx.go('share');
      }
      askCurrent();
      if (err.message === 'bad-pin') pad.say(t.wrong);
      else if (err.message === 'too-many-attempts') waitOn(pad, err.retryInSeconds);
      else pad.say(fr.errors.generic);
    }
  }
  askCurrent();
  return pad.element;
}
