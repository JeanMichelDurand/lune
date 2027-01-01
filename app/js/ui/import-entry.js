// Place reserved for part P6 (docs/contracts/IMPORT.md). It is called by Historique and by
// the first-launch step "Vos dernières règles", both with an unlocked vault.

/**
 * Returns the element that starts the import (fr.import.entry), or null to show nothing.
 * `context` is described in main.js; `context.commit` saves the merged data.
 * `onDone` is called after a successful import (the first launch then goes to the home screen).
 */
export function importEntry(context, onDone = () => {}) {
  return null;
}
