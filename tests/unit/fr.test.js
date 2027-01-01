import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fr, dayMonth, longDate, titleDate, monthTitle, dateRange, days, relativeDay } from '../../app/js/fr.js';

test('dates are written as in the mockups', () => {
  assert.equal(titleDate('2027-01-13'), 'Mercredi 13 janvier');
  assert.equal(titleDate('2027-01-01'), 'Vendredi 1er janvier');
  assert.equal(longDate('2027-01-12'), 'mardi 12 janvier');
  assert.equal(dayMonth('2026-12-15', true), '15 décembre 2026');
  assert.equal(monthTitle(2027, 1), 'Janvier 2027');
  assert.equal(dateRange('2027-01-12', '2027-01-16'), '12 au 16 janvier');
  assert.equal(dateRange('2027-01-28', '2027-02-01'), '28 janvier au 1er février');
  assert.equal(dateRange('2027-01-26', '2027-01-26'), '26 janvier');
});

test('plurals and relative days', () => {
  assert.equal(days(1), '1 jour');
  assert.equal(days(0), '0 jour');
  assert.equal(days(11), '11 jours');
  assert.equal(fr.home.endAround('2027-01-16', 1), "vers le samedi 16 janvier, d'après votre dernier cycle");
  assert.equal(fr.pin.wait(30), "Trop d'essais. Réessayez dans 30 s.");
  assert.equal(fr.pin.wait(900), "Trop d'essais. Réessayez dans 15 min.");
  assert.equal(relativeDay('2027-01-12', '2027-01-13'), 'hier');
  assert.equal(relativeDay('2027-01-13', '2027-01-13'), "aujourd'hui");
  assert.equal(relativeDay('2027-01-14', '2027-01-13'), 'demain');
  assert.equal(relativeDay('2027-01-20', '2027-01-13'), null);
});

test('sentences from the mockups', () => {
  assert.equal(fr.home.inDays(11), 'dans 11 jours');
  assert.equal(fr.home.around('2027-01-12', 2), 'vers le mardi 12 janvier, à 2 jours près');
  assert.equal(fr.home.endAround('2027-01-16', 4), "vers le samedi 16 janvier, d'après vos 4 derniers cycles");
  assert.equal(fr.home.ringLabel(28, 18), 'Cycle de 28 jours, jour 18');
  assert.equal(fr.history.range(27, 29), 'de 27 à 29 jours');
  assert.equal(fr.history.cycleOf(28), 'Cycle de 28 jours');
  assert.equal(fr.partner.sharedOn('2026-12-28'), 'Partagé le lundi 28 décembre.');
  assert.equal(fr.partner.around('2027-01-12'), 'vers le 12 janvier');
  assert.equal(fr.share.agoDays(12), 'il y a 12 jours');
});

test('nothing visible outside the app names periods', () => {
  for (const s of [fr.appName, fr.ics.title, fr.ics.filename]) {
    assert.doesNotMatch(s, /r[eè]gle|cycle|fertil|ovul/i);
  }
});
