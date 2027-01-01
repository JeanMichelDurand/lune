// Every French string shown to the user. Rules: docs/contracts/WORDING.md.
// Text that appears in the mockups is validated: keep it word for word.

import { parts, diffDays } from './core/dates.js';

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dayNum = (d) => (d === 1 ? '1er' : String(d));

/** "12 janvier" — with the year when `withYear` is true. */
export function dayMonth(date, withYear = false) {
  const p = parts(date);
  return `${dayNum(p.d)} ${MONTHS[p.m - 1]}${withYear ? ` ${p.y}` : ''}`;
}

/** "mardi 12 janvier" */
export function longDate(date, withYear = false) {
  return `${WEEKDAYS[parts(date).weekday]} ${dayMonth(date, withYear)}`;
}

/** "Vendredi 1er janvier" (screen title) */
export function titleDate(date) {
  return cap(longDate(date));
}

/** "Janvier 2027" (calendar title) */
export function monthTitle(y, m) {
  return `${cap(MONTHS[m - 1])} ${y}`;
}

/** "12 au 16 janvier", "28 janvier au 1er février" */
export function dateRange(a, b) {
  const pa = parts(a);
  const pb = parts(b);
  if (a === b) return dayMonth(a);
  if (pa.y === pb.y && pa.m === pb.m) return `${dayNum(pa.d)} au ${dayMonth(b)}`;
  return `${dayMonth(a)} au ${dayMonth(b)}`;
}

/** "1 jour", "2 jours" */
export function days(n) {
  return `${n} ${n < 2 ? 'jour' : 'jours'}`;
}

/** "aujourd'hui", "hier", "demain" or null when none applies. */
export function relativeDay(date, today) {
  const d = diffDays(today, date);
  if (d === 0) return "aujourd'hui";
  if (d === -1) return 'hier';
  if (d === 1) return 'demain';
  return null;
}

export const WEEKDAY_INITIALS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Full weekday names, Monday first, for screen readers. */
export const WEEKDAY_NAMES = WEEKDAYS;

export const fr = {
  appName: 'Lune',
  busy: 'Un instant…',
  version: (number) => `Version ${number}`,

  nav: { today: "Aujourd'hui", calendar: 'Calendrier', history: 'Historique' },

  home: {
    eyebrow: "Aujourd'hui",
    shareLabel: 'Partager et sauvegarder',
    shareLabelNudge: 'Partager et sauvegarder, sauvegarde conseillée',
    ringLabel: (n, day) => `Cycle de ${days(n)}, jour ${day}`,
    day: 'Jour',
    ofCycle: 'du cycle',
    ofPeriod: 'des règles',
    legendPeriod: 'Règles',
    legendFertile: 'Période fertile',
    legendToday: "Aujourd'hui",
    nextTitle: 'Prochaines règles',
    inDays: (n) => `dans ${days(n)}`,
    tomorrow: 'demain',
    todayOrSoon: 'prévues ces jours-ci',
    late: (n) => `en retard de ${days(n)}`,
    around: (date, margin) => `vers le ${longDate(date)}, à ${days(margin)} près`,
    expectedOn: (date) => `prévues vers le ${longDate(date)}`,
    staleTitle: 'Pas de prévision pour le moment',
    staleText: 'Aucune date récente. Ajoutez vos dernières règles pour relancer la prévision.',
    defaultsNote: 'Estimation sur un cycle de 28 jours, en attendant vos premiers cycles.',
    endTitle: 'Fin prévue',
    endToday: "aujourd'hui",
    endPassed: 'ces jours-ci',
    endAround: (date, n) =>
      `vers le ${longDate(date)}` +
      (n > 1 ? `, d'après vos ${n} derniers cycles` : n === 1 ? ", d'après votre dernier cycle" : ''),
    start: 'Mes règles ont commencé',
    end: 'Mes règles sont terminées',
    otherDay: 'Elles ont commencé un autre jour\u00a0?',
    fixDates: 'Corriger les dates',
    startRecorded: (when) => `Début enregistré\u00a0: ${when}`,
    endRecorded: (when) => `Fin enregistrée\u00a0: ${when}`,
    undo: 'Annuler',
    backupNow: 'Sauvegarder maintenant',
    backupLater: 'Plus tard',
    undone: 'Enregistrement annulé.',
    emptyTitle: 'Bienvenue',
    emptyText: 'Touchez le bouton le jour où vos règles commencent. Le reste se calcule tout seul.',
  },

  calendar: {
    prevMonth: 'Mois précédent',
    nextMonth: 'Mois suivant',
    legendRecorded: 'Règles',
    legendPredicted: 'Règles prévues',
    legendFertile: 'Période fertile',
    legendOvulation: 'Ovulation estimée',
    legendToday: "Aujourd'hui",
    nextPeriod: 'Prochaines règles',
    margin: (n) => `à ${days(n)} près`,
    fertile: 'Période fertile',
    ovulation: 'Ovulation estimée',
    notice:
      'Ces dates sont des estimations calculées à partir de vos cycles passés. Elles ne conviennent pas comme moyen de contraception.',
  },

  history: {
    title: 'Historique',
    avgCycle: 'Cycle moyen',
    avgPeriod: 'Durée des règles',
    range: (min, max) => (min === max ? `toujours ${days(min)}` : `de ${min} à ${days(max)}`),
    defaultHint: 'valeur par défaut',
    cycleOf: (n) => `Cycle de ${days(n)}`,
    cycleCurrent: 'Cycle en cours',
    periodOf: (n) => `règles de ${days(n)}`,
    periodOngoing: 'règles en cours',
    periodUnknown: 'fin non renseignée',
    outlier: 'non pris en compte dans la moyenne',
    edit: 'Modifier ce cycle',
    add: 'Ajouter une date passée',
    empty: 'Aucune date enregistrée pour le moment.',
  },

  edit: {
    titleAdd: 'Ajouter des règles passées',
    titleEdit: 'Modifier ces règles',
    start: 'Premier jour',
    end: 'Dernier jour',
    endOptional: 'Dernier jour (facultatif)',
    saved: 'Dates enregistrées.',
    removed: 'Règles supprimées.',
    save: 'Enregistrer',
    cancel: 'Annuler',
    remove: 'Supprimer ces règles',
    removeConfirm: 'Supprimer définitivement ces règles\u00a0?',
    errors: {
      'invalid-date': "Cette date n'est pas valide.",
      'start-needed': 'Indiquez le premier jour.',
      'end-needed': 'Indiquez le dernier jour, ou cochez la case si ces règles sont encore en cours.',
      'future-date': 'Cette date est dans le futur.',
      overlap: "Ces dates chevauchent d'autres règles déjà enregistrées.",
      'end-before-start': 'Le dernier jour est avant le premier jour.',
      'period-too-long': 'La durée ne peut pas dépasser 14 jours.',
      'already-open': 'Des règles sont déjà en cours.',
      'no-open-period': "Il n'y a pas de règles en cours.",
      'not-saved': "Rien n'a été enregistré\u00a0: le stockage du téléphone n'est pas disponible. Réessayez.",
      'not-found': 'Ces règles sont introuvables.',
    },
  },

  share: {
    title: 'Partager et sauvegarder',
    back: 'Retour',
    partnerTitle: 'Partager avec mon conjoint',
    partnerText:
      "Crée un lien chiffré à envoyer par votre messagerie. Il l'ouvre en lecture seule avec la phrase secrète convenue entre vous.",
    createLink: 'Créer le lien de partage',
    lastShare: (when) => `Dernier partage\u00a0: ${when}`,
    neverShared: 'Aucun partage pour le moment',
    sharePassTitle: 'Phrase secrète du partage',
    sharePassText:
      'Choisissez-la ensemble, une fois, de vive voix. Elle ne circule jamais avec le lien.',
    linkReady: 'Le lien est prêt.',
    sendLink: 'Envoyer le lien',
    copyLink: 'Copier le lien',
    linkCopied: 'Lien copié.',
    nothingToShare: "Enregistrez d'abord un début de règles.",
    datePassed: 'La date prévue est passée. Enregistrez vos prochaines règles avant de créer un lien.',
    cannotRevoke:
      'Un lien envoyé ne peut pas être annulé\u00a0: il reste lisible avec la phrase secrète.',
    sendFailed: "L'envoi n'a pas abouti. Copiez le lien, puis collez-le dans votre messagerie.",
    close: 'Fermer',
    backupTitle: 'Sauvegarde',
    backupText: 'Un fichier chiffré, protégé par votre phrase secrète, à garder où vous voulez.',
    export: 'Exporter',
    restore: 'Restaurer',
    lastBackup: (when) => `Dernière sauvegarde\u00a0: ${when}`,
    neverBackedUp: 'Aucune sauvegarde pour le moment',
    agoDays: (n) => (n === 0 ? "aujourd'hui" : n === 1 ? 'hier' : `il y a ${days(n)}`),
    backupNudge:
      "Android peut effacer les données d'une application web. Pensez à exporter une sauvegarde.",
    backupPassTitle: 'Phrase secrète de la sauvegarde',
    backupPassText:
      "Elle vous sera demandée pour restaurer vos données sur un autre téléphone. Gardez-la ailleurs que sur celui-ci. Choisissez-en une différente de celle du partage.",
    backupReady: 'La sauvegarde est prête.',
    backupReadyText:
      'Envoyez-la par exemple vers Google Drive, ou à vous-même par e-mail\u00a0: elle vous servira si ce téléphone est perdu ou cassé.',
    backupAddress:
      'Sur un nouveau téléphone, ouvrez Lune à cette adresse, puis touchez «\u00a0Restaurer une sauvegarde\u00a0»\u00a0:',
    backupAddressNote: 'Notez-la avec votre phrase secrète.',
    sendBackup: 'Envoyer la sauvegarde',
    saveBackup: 'Enregistrer sur ce téléphone',
    backupSent: "Sauvegarde transmise à l'application choisie. Vérifiez qu'elle s'y trouve bien.",
    backupSaved: 'Sauvegarde enregistrée dans les téléchargements. Pensez à en garder une copie ailleurs.',
    backupUndated: "Sauvegarde faite, mais sa date n'a pas pu être notée.",
    backupSendFailed: "L'envoi n'a pas abouti. Enregistrez la sauvegarde sur ce téléphone, puis copiez-la ailleurs.",
    restorePassTitle: 'Phrase secrète de cette sauvegarde',
    restoreConfirm:
      'Restaurer remplace toutes les données de ce téléphone par celles du fichier. Continuer\u00a0?',
    restoreDone: 'Sauvegarde restaurée.',
    badFile: "Ce fichier n'est pas une sauvegarde Lune.",
    damagedFile: 'Ce fichier est endommagé ou incomplet. Essayez une autre copie de la sauvegarde.',
    badDates: 'Cette sauvegarde contient des dates impossibles. Vérifiez la date du téléphone, puis réessayez.',
    badPassphrase: 'La phrase secrète ne correspond pas.',
    badPassphraseOrFile: 'La phrase secrète ne correspond pas, ou le fichier est endommagé.',
    calendarTitle: "Rappel dans l'agenda",
    calendarText:
      "Ajoute la date prévue à l'agenda du téléphone, sous un titre neutre. Cet agenda est souvent synchronisé avec votre compte.",
    addToCalendar: "Ajouter à l'agenda",
    privacy: "Vos données restent sur ce téléphone, chiffrées. Aucun compte, aucune publicité. Rien n'en sort sans votre accord.",
    changePin: 'Changer le code',
    lockNow: 'Verrouiller',
  },

  passphrase: {
    label: 'Phrase secrète',
    confirm: 'Confirmer la phrase secrète',
    hint: 'Au moins 12 caractères. Quatre ou cinq mots sans rapport entre eux conviennent bien.',
    tooShort: 'La phrase secrète doit compter au moins 12 caractères.',
    mismatch: 'Les deux phrases ne sont pas identiques.',
    unrecoverable:
      'Une phrase secrète oubliée ne peut pas être retrouvée\u00a0: sans elle, le fichier ou le lien reste illisible.',
    show: 'Afficher la phrase',
    ok: 'Valider',
    cancel: 'Annuler',
  },

  pin: {
    unlockTitle: 'Entrez votre code',
    createTitle: 'Choisissez un code à 6 chiffres',
    confirmTitle: 'Confirmez votre code',
    createText:
      "Il vous sera demandé à l'ouverture. Il protège vos données d'un regard indiscret, mais pas d'un expert qui copierait le contenu du téléphone.",
    unrecoverable:
      'Un code oublié ne peut pas être retrouvé. Sans lui, seules vos sauvegardes permettent de récupérer vos données.',
    wrong: 'Code incorrect.',
    mismatch: 'Les deux codes ne sont pas identiques.',
    wait: (seconds) => 
      `Trop d'essais. Réessayez dans ${seconds > 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds} s`}.`,
    oldTitle: 'Entrez votre code actuel',
    changed: 'Code modifié.',
    digit: (n) => `Chiffre ${n}`,
    erase: 'Effacer',
    cancel: 'Annuler',
    progress: (n) => `${n} ${n < 2 ? 'chiffre saisi' : 'chiffres saisis'} sur 6`,
    forgot: 'Code oublié\u00a0?',
    forgotText:
      'Le code ne peut pas être retrouvé. Vous pouvez effacer les données de ce téléphone, puis restaurer une sauvegarde.',
    wipe: 'Effacer les données de ce téléphone',
    wipeConfirm:
      'Toutes vos dates seront effacées de ce téléphone. Sans sauvegarde, elles seront perdues. Continuer\u00a0?',
  },

  welcome: {
    title: 'Lune',
    text: 'Un suivi de cycle simple et privé.',
    privacy: "Vos données restent sur ce téléphone, chiffrées. Aucun compte, aucune publicité. Rien n'en sort sans votre accord.",
    begin: 'Commencer',
    restore: 'Restaurer une sauvegarde',
    pastTitle: 'Vos dernières règles',
    pastText:
      'Indiquez le premier jour de vos dernières règles. Si vous vous souvenez des précédentes, ajoutez-les\u00a0: la prévision sera plus juste.',
    pastAdd: 'Ajouter des règles plus anciennes',
    pastSkip: 'Plus tard',
    skipTitle: 'Continuer sans ces dates\u00a0?',
    skipText: 'Les dates déjà saisies ne seront pas enregistrées.',
    skipConfirm: 'Continuer',
    pastDone: 'Terminer',
    inProgressQuestion: 'Ces règles sont encore en cours',
  },

  import: {
    entry: 'Importer depuis une autre application',
    title: 'Importer un historique',
    text: "Dans Clue, demandez le téléchargement de vos données et notez le mot de passe affiché ou reçu par e-mail. Choisissez ensuite ici le fichier reçu. Il est lu sur ce téléphone et n'est envoyé nulle part.",
    choose: 'Choisir le fichier',
    passwordTitle: 'Mot de passe du fichier',
    passwordText: "C'est le mot de passe affiché par Clue lors de la demande, ou reçu par e-mail. Lune ne le conserve pas.",
    showPassword: 'Afficher le mot de passe',
    open: 'Ouvrir',
    found: (n) => (n === 1 ? '1 période de règles trouvée' : `${n} périodes de règles trouvées`),
    span: (a, b) => `du ${dayMonth(a, true)} au ${dayMonth(b, true)}`,
    added: (n) => (n === 0 ? 'Rien de nouveau à ajouter.' : n === 1 ? '1 sera ajoutée' : `${n} seront ajoutées`),
    completed: (n) => (n === 1 ? '1 date de fin sera complétée' : `${n} dates de fin seront complétées`),
    unknown: (n) => (n === 1 ? "1 donnée n'a pas été reconnue et sera ignorée." : `${n} données n'ont pas été reconnues et seront ignorées.`),
    typedToo: 'Les dates déjà saisies seront aussi enregistrées.',
    onlyDates: 'Seules les dates de vos règles sont reprises.',
    confirm: 'Importer',
    cancel: 'Annuler',
    close: 'Fermer',
    done: 'Historique importé.',
    errors: {
      'bad-password': 'Le mot de passe ne correspond pas.',
      'bad-zip': 'Ce fichier est endommagé ou illisible.',
      'unsupported-zip': "Ce format de fichier n'est pas encore pris en charge.",
      'entry-not-found': "Ce fichier ne contient pas d'historique reconnu. Choisissez le fichier ZIP reçu de Clue, sans le modifier.",
      'unknown-format': "Ce fichier ne contient pas d'historique reconnu. Choisissez le fichier ZIP reçu de Clue, sans le modifier.",
      'no-periods': 'Aucune date de règles dans ce fichier.',
      'too-large': 'Ce fichier est trop volumineux.',
    },
  },

  partner: {
    unlockTitle: 'Vue partagée',
    unlockText: 'Entrez la phrase secrète convenue entre vous.',
    open: 'Ouvrir',
    badPassphrase: 'La phrase secrète ne correspond pas.',
    badLink: "Ce lien est incomplet ou n'est pas un lien Lune.",
    readOnly: 'Lecture seule.',
    sharedOn: (date) => `Partagé le ${longDate(date)}.`,
    nextPeriod: 'Prochaines règles',
    around: (date) => `vers le ${dayMonth(date)}`,
    inProgress: 'en cours',
    outdated: 'Ce lien est ancien. Demandez-lui un nouveau lien.',
    nextFertile: 'Période fertile suivante',
    notice: 'Ces dates sont des estimations. Pour les mettre à jour, demandez-lui un nouveau lien.',
    contraception: 'Elles ne conviennent pas comme moyen de contraception.',
    wrongClock: 'La date de ce téléphone semble incorrecte. Vérifiez-la, puis rouvrez le lien.',
    reopen: 'Pour revoir cette page, rouvrez le lien reçu.',
    close: 'Fermer cette vue',
  },

  ics: {
    title: 'Rappel',
    filename: 'rappel.ics',
    done: (date) => `Fichier enregistré. Ouvrez-le pour ajouter le ${longDate(date)} à l'agenda.`,
    noData: "Enregistrez d'abord un début de règles.",
    passed: 'Pas de date à venir pour le moment. Elle sera calculée dès que vous enregistrerez vos prochaines règles.',
  },

  errors: {
    generic: "Quelque chose n'a pas fonctionné. Réessayez.",
    corrupt: 'Les données de ce téléphone sont endommagées. Restaurez une sauvegarde.',
    unreadable: "Vos données n'ont pas pu être lues. Vérifiez la date du téléphone, puis réessayez. Rien n'a été modifié.",
    unknownFormat: "Lune ne reconnaît pas le format des données de ce téléphone. Rien n'a été effacé.",
    retry: 'Réessayer',
    corruptNext: 'Effacez d\'abord les données de ce téléphone, puis choisissez votre sauvegarde.',
    notSaved: "Rien n'a été enregistré\u00a0: le stockage du téléphone n'est pas disponible.",
    conflictNotSaved:
      "Vos données ont été modifiées dans une autre fenêtre. Elles viennent d'être rechargées. Votre saisie n'a pas été enregistrée\u00a0: vérifiez, puis recommencez si besoin.",
    conflict: 'Vos données ont été modifiées dans une autre fenêtre. Elles viennent d\'être rechargées.',
    storage: "Le stockage du téléphone n'est pas disponible.",
  },
};
