// Reading a backup file: choose, decrypt, validate. Nothing is saved here.
import { h } from './dom.js';
import { fr } from '../fr.js';
import { today } from '../core/dates.js';
import { validateData } from '../core/model.js';
import { hasChecksum, importBackup } from '../store/backup.js';
import { askPassphrase } from './passphrase.js';
import { clearToast, toast } from './messages.js';

const MAX_BYTES = 5_000_000; // a real backup holds a few kilobytes

/** Resolves with the chosen File, or null when the user cancels. */
export function chooseFile() {
  return new Promise((resolve) => {
    // No `accept`: a drive may present the file under another type, and Android would grey it out.
    const input = h('input', { type: 'file', hidden: true });
    const finish = (file) => { input.remove(); resolve(file); };
    input.addEventListener('change', () => finish(input.files[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    document.body.append(input);
    input.click();
  });
}

/**
 * Resolves with valid Data, or null (cancelled, or a problem already shown to the user).
 * `stillWanted()` is asked after the file picker: the app may have locked behind it.
 */
export async function readBackupFile(stillWanted = () => true) {
  clearToast(); // about an earlier file
  const file = await chooseFile();
  if (!file || !stillWanted()) return null;
  try {
    if (file.size > MAX_BYTES) throw new Error('bad-format');
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Recognise a wrong or damaged file before asking for a long passphrase.
    await importBackup(bytes, ' ? ').catch((err) => {
      if (err.message === 'bad-format' || err.message === 'damaged') throw err;
    });
    return await askPassphrase({
      title: fr.share.restorePassTitle,
      choose: false,
      wrong: hasChecksum(bytes) ? fr.share.badPassphrase : fr.share.badPassphraseOrFile,
      use: async (passphrase) => validateData(await importBackup(bytes, passphrase), today()),
    });
  } catch (err) {
    const texts = { 'bad-format': fr.share.badFile, damaged: fr.share.damagedFile, 'invalid-data': fr.share.badDates };
    toast(texts[err.message] ?? fr.errors.generic);
    return null;
  }
}
