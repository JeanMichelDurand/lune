# Lune — rules for every session working in this repository

- Read `docs/contracts/ARCHITECTURE.md` first, then the contract for your part. `docs/PLAN.md` is the accepted plan.
- `npm run check` must pass before you report anything as done. Do not run `npm install` or `playwright install` in a cloud session: Playwright is preinstalled.
- The repository is public. Never commit anything personal: no real cycle data, no names of real people, no email address, in files or commit messages. Fixtures are invented.
- The app must never talk to a network and has no runtime dependency. Do not add a dependency.
- Builders push only to their `work/P<n>-<topic>` branch. Only the manager session pushes to `main`. No pull requests.
- After any change in `app/`, and after every merge, run `npm run update-sw` and commit `app/sw.js`: it lists the files the phone keeps offline. A merge conflict inside its generated block is solved by the same command.
- French text lives only in `app/js/fr.js`.
