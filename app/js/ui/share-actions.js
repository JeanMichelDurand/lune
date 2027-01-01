// Actions that other parts plug in. `context` is described in main.js.
import { fr } from '../fr.js';
import { toast } from './messages.js';
import { shareWithPartner } from './partner-link.js';
import { openPartnerView } from './partner-view.js';

/** P4: asks the passphrase (see passphrase.js), builds the link, then commits markShare. */
export async function createShareLink(context) {
  await shareWithPartner(context);
}

/** P5: downloads the calendar event (see download.js). */
export async function addToCalendar(context) {
  toast(fr.errors.generic);
}

/**
 * P4: called at start-up before the vault is read, and again on `hashchange`. When the
 * address holds a `#s=` link, removes it from the address bar, shows the read-only view in
 * `root` and returns true as soon as it has drawn something: the app then shows neither the PIN screen nor any other screen.
 */
export async function openSharedView(root) {
  return openPartnerView(root);
}
