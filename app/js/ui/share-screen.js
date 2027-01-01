// Partager et sauvegarder: share link, backup, calendar reminder, PIN and lock.
import { h, icon } from './dom.js';
import { fr, longDate } from '../fr.js';
import { VERSION } from '../version.js';
import { diffDays } from '../core/dates.js';
import { backUp } from './backup-export.js';
import { readBackupFile } from './backup-file.js';
import { confirmSheet } from './sheet.js';
import { backupAdvised } from './backup-advice.js';
import { createShareLink, addToCalendar } from './share-actions.js';
import { toast } from './messages.js';

async function restoreData(ctx) {
  const t = fr.share;
  const restored = await readBackupFile(() => ctx.data !== null);
  if (!restored) return;
  const sure = await confirmSheet({ title: t.restore, text: t.restoreConfirm, action: t.restore });
  if (sure && (await ctx.commit(() => restored))) toast(t.restoreDone);
}

export function shareScreen(ctx) {
  const t = fr.share;
  const { meta } = ctx.data;
  const button = (look, text, onclick) => h('button', { type: 'button', class: `btn ${look}`, onclick }, text);
  const card = (title, text, ...rest) =>
    h('section', { class: 'card tool' }, h('h2', null, title), h('p', { class: 'soft' }, text), rest);
  const ago = (date) => t.agoDays(Math.max(0, diffDays(date, ctx.today)));

  return h('main', { class: 'screen share' },
    h('header', { class: 'top top-left' },
      h('button', { type: 'button', class: 'round', 'aria-label': t.back, onclick: () => ctx.go('home') }, icon('left', 20)),
      h('h1', { tabindex: '-1' }, t.title)),
    card(t.partnerTitle, t.partnerText,
      button('btn-primary', t.createLink, () => createShareLink(ctx)),
      h('p', { class: 'hint' }, meta.lastShareOn ? t.lastShare(longDate(meta.lastShareOn)) : t.neverShared)),
    card(t.backupTitle, t.backupText,
      h('div', { class: 'pair' },
        button('btn-outline', t.export, () => backUp(ctx)),
        button('btn-outline', t.restore, () => restoreData(ctx))),
      h('p', { class: 'hint' }, meta.lastBackupOn ? t.lastBackup(ago(meta.lastBackupOn)) : t.neverBackedUp),
      backupAdvised(ctx.data, ctx.today) && h('p', { class: 'notice-box' }, t.backupNudge)),
    card(t.calendarTitle, t.calendarText, button('btn-outline', t.addToCalendar, () => addToCalendar(ctx))),
    ctx.hasPin && h('div', { class: 'pair' },
      button('btn-quiet', t.changePin, () => ctx.go('changePin')),
      button('btn-quiet', t.lockNow, () => ctx.lock())),
    h('div', { class: 'info' }, icon('lock'), h('div', null, t.privacy)),
    h('p', { class: 'hint version' }, fr.version(VERSION)));
}
