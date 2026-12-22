# Vital

Small health overview for one person: recovery, sleep, steps, training, one tip a day. Cloudflare Worker with its own D1 (EU) and static files in `app/`. Nothing is shared with the coach app except the push code and the exercise figures (copied from `fig/` at deploy).

- `src/health.js` upload to day values (iPhone shortcut first, Muse files as reserve), `src/coach.js` all rules, `src/index.js` API, push, crons.
- Test: `node --test vital/test/vital.test.mjs`. Local: copy `fig/` to `vital/app/fig`, then `wrangler dev`.
- Deploy: `.github/workflows/vital.yml` on push to main.
- After the first deploy the owner opens the app and sets it up. Only the first setup counts, so do it right away.
