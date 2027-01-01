// Unlocking, with the waiting time shown right after the wrong PIN that starts it.
import * as vault from '../store/vault.js';

// The fifth wrong PIN in a row starts a waiting time (CRYPTO.md, section 3).
const FAILURES_BEFORE_WAIT = 5;
let failures = 0; // since this page was loaded: fewer than the vault has counted, at worst

export function forgetFailures() {
  failures = 0;
}

/** Same result and same errors as vault.unlock(). */
export async function unlockWithPin(pin) {
  try {
    const data = await vault.unlock(pin);
    forgetFailures();
    return data;
  } catch (err) {
    if (err.message === 'bad-pin') failures += 1;
    else if (err.message === 'too-many-attempts') failures = Math.max(failures, FAILURES_BEFORE_WAIT);
    if (err.message === 'bad-pin' && failures >= FAILURES_BEFORE_WAIT) {
      // The vault now refuses any attempt, without counting it, and tells for how long.
      return vault.unlock(pin);
    }
    throw err;
  }
}
