# French wording contract

The list of strings is the file `app/js/fr.js`. It is the single source: no French text is
written anywhere else in the code (screens import `fr.js`). A builder who needs a new string
adds it to `fr.js`, following the rules below, and mentions it in the report.

## Rules

- The text already present in the mockups is validated by the user. Keep it word for word.
- Address the user with "vous" ("vos cycles", "votre phrase secrète").
- Plain, calm, short sentences. No exclamation marks, no emoji, no medical jargon, no
  guilt ("vous avez oublié…" is avoided; prefer a neutral statement).
- Say "règles", "période fertile", "ovulation estimée". Predictions are always worded as
  estimates: "vers le", "à N jours près", "estimée", "prévue".
- Dates: weekday and month in lower case inside a sentence, capitalised when the date is a
  title ("Vendredi 1er janvier"). The first of the month is "1er". The year appears only in
  the history and import lists.
- Plurals: "1 jour", "2 jours". "aujourd'hui", "demain", "hier" replace the date when they apply.
- The calendar event and everything visible outside the app (file names, event title,
  notification-like surfaces, the app's manifest description) never mention periods,
  cycles or fertility. Event title: "Rappel". App name: "Lune".
- The contraception notice is mandatory on the calendar screen and on the partner view, and
  the unrecoverable-secret notice is mandatory where a PIN or passphrase is chosen.

- A non-breaking space (`\u00a0`) precedes `?` and `:`. The `<noscript>` line of
  `index.html` is the only French text outside `fr.js`.

## Date helpers

`fr.js` exports the formatting helpers used everywhere (`longDate`, `titleDate`,
`dayMonth`, `dateRange`, `days`, `relativeDay`). They are covered by unit tests.
