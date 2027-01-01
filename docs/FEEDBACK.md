# Feedback and versions

Version 1 is the start: Lune is used over several real cycles, and feedback leads to new
versions. Newest entries first. This repository is public: describe the request, never real
dates, cycle details or names.

Each release has a number (`major.minor.patch`), shown in the app and tagged in git. The data
and backup formats stay readable: a backup made with any version restores in every later one.
`tests/fixtures/` keeps one frozen, invented backup per format, and it is never regenerated.

| Date | Reported | Decision | Version |
|---|---|---|---|
| 2027-01-01 | Lost or broken phone, with the backup kept on a drive | Share sheet for backups, prompt after a change, restore offered at first launch, tested from an empty profile | 1.0.0 |
| 2027-01-01 | Import the history from Clue | Done, never tried on a real export yet | 1.0.0 |
