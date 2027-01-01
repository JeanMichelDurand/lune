// When to remind the user to export a backup: Android can clear a web app's storage.
import { diffDays } from '../core/dates.js';

const EVERY_DAYS = 30;

export function backupAdvised(data, today) {
  if (data.periods.length === 0) return false;
  const last = data.meta.lastBackupOn;
  return last === null || diffDays(last, today) >= EVERY_DAYS;
}
