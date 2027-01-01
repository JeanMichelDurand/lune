// The button that starts an import from another app, in Historique and at first launch.
import { h } from './dom.js';
import { fr } from '../fr.js';
import { openImportSheet } from './import-sheet.js';

/**
 * Returns the element that starts the import. `context` is described in main.js; both callers
 * have an unlocked vault. `onDone` is called after a successful import.
 * `before`, for a screen that holds dates not saved yet: called at the tap, it returns the
 * change (data, today) => data that adds them, or null when it has shown what is wrong.
 */
export function importEntry(context, onDone = () => {}, { before = () => (data) => data } = {}) {
  return h('button', {
    type: 'button', class: 'btn btn-outline btn-tall',
    onclick: () => {
      const change = before();
      if (change) openImportSheet(context, onDone, change);
    },
  }, fr.import.entry);
}
