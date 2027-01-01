// When to remind the user to back up: a phone can be lost, and Android can clear a web app's storage.
import { diffDays } from '../core/dates.js';

const EVERY_DAYS = 30;

/** The dot on the share icon, and the text on the share screen. */
export function backupAdvised(data, today) {
  if (data.periods.length === 0) return false; // nothing to lose
  const { changedSinceBackup, lastBackupOn } = data.meta;
  return changedSinceBackup && (lastBackupOn === null || diffDays(lastBackupOn, today) >= EVERY_DAYS);
}

/** The line on the home screen, on the day of a one-tap action and the next day. */
export function backupPrompted(data, today) {
  const { changedSinceBackup, backupPromptDismissed, lastAction } = data.meta;
  return changedSinceBackup && !backupPromptDismissed && lastAction !== null && diffDays(lastAction.on, today) <= 1;
}
