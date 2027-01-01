// The calendar event (docs/contracts/ARCHITECTURE.md, "Calendar event"). It leaves the app, so
// nothing in it says what the date is about: no cycle word, no app name, no description.
import { addDays } from './core/dates.js';
import { fr } from './fr.js';

/** The predicted date can be put in the calendar only while it is still ahead. */
export function canRemind(cycle) {
  return cycle.next?.status === 'before';
}

/** One all-day event on the predicted date, as iCalendar text. Throws Error('no-date'). */
export function buildIcs(cycle, today) {
  if (!canRemind(cycle)) throw new Error('no-date');
  const compact = (date) => date.replaceAll('-', '');
  const { start } = cycle.next;
  // Every line is far below the 75 bytes above which the format asks for folding.
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rappel//Rappel//FR',
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}`,
    `DTSTAMP:${compact(today)}T000000Z`,
    `DTSTART;VALUE=DATE:${compact(start)}`,
    `DTEND;VALUE=DATE:${compact(addDays(start, 1))}`,
    `SUMMARY:${fr.ics.title}`,
    'CLASS:PRIVATE',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${fr.ics.title}`, // required in a display alarm
    'TRIGGER:-PT15H', // 9:00 the day before
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
