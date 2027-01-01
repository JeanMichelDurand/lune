# Lune

A small, private cycle tracker that runs entirely on the phone: a static web app with no
account, no server and no third-party code. Interface in French.

- Plan: [`docs/PLAN.md`](docs/PLAN.md)
- Contracts (architecture, data, prediction rules, encryption, wording): [`docs/contracts/`](docs/contracts/)
- Screens: [`docs/mockups/`](docs/mockups/)

## Develop

Requires Node 22. The app has no build step: `app/` is the site.

```
npm ci && npx playwright install chromium   # once, outside the cloud sessions
npm run serve                               # local preview under /lune/
npm run update-sw                           # after any change in app/: refreshes the offline file list in app/sw.js
npm run check                               # static privacy lint + unit tests + browser tests
```
