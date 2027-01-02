# Lune — rules for every session working in this repository

- Read `docs/contracts/ARCHITECTURE.md` first, then the contract for your part. `docs/PLAN.md` is the accepted plan.
- `npm run check` must pass before you report anything as done. Do not run `npm install` or `playwright install` in a cloud session: Playwright is preinstalled.
- The repository is public. Never commit anything personal: no real cycle data, no names of real people, no email address, in files or commit messages. Fixtures are invented.
- The app must never talk to a network and has no runtime dependency. Do not add a dependency.
- Builders push only to their `work/P<n>-<topic>` branch. Only the manager session pushes to `main`. No pull requests.
- After any change in `app/`, and after every merge, run `npm run update-sw` and commit `app/sw.js`: it lists the files the phone keeps offline. A merge conflict inside its generated block is solved by the same command.
- French text lives only in `app/js/fr.js`.

## Working between sessions

- `docs/STATE.md` holds the project state (version, parts, who waits on whom). Only the manager edits it.
- Report to the manager once, when done or truly blocked. No progress notes.
- The builder and the reviewer of a part settle the fix loop directly; the manager gets one final verdict.
- Child to manager, at most 8 lines: part, branch, commit, check result (counts), not tested, open points, what you need.
- Reviewer verdict: `APPROVE` or `CHANGES`, then one line per must-fix with file and line. Details go in `review/<part>.md` on the branch.
- Point to files and commits instead of pasting content, diffs or logs.
- The builder runs the full check and CI confirms it. A reviewer runs what bears on its findings. Every part keeps an independent review.
- Every push to `main` publishes the app: push there only reviewed work.
