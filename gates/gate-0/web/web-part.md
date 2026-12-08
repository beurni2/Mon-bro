# Gate 0: the web lane's part

Written on 8 December 2026 at 16:30 UTC by the web lane. It covers Gate 0's line "Studio's sign-in with its second factor, and the site's placeholder on `dev`" (`docs/MILESTONES.md`, "Gate 0 evidence").

`dev` was deployed from `main` at `3b5641f` (PR #28, deploy-dev run 48099430479). It runs both web apps from their standalone output (PR #24, `bc0c061`), with Studio's sealed cookies (PR #14, ADR-033).

## Studio's sign-in with its second factor, on `dev`

- **Who signed in:** the founder, at 16:23 UTC on 8 December, on the founder's own iPhone, at https://monbro-studio-dev.fly.dev.
  - The steps: the founder's `dev` test number (the one ending 01, granted Studio's administrator role by `ops`), then its test code, then the second factor, an authenticator app's six-digit code (the enrolment window `ops` opened closed at 16:29 UTC). What the session saw is the screenshot below; the steps are as the founder was asked to take them.
- **Where it landed:** S01 / Bureau, "Vue d'ensemble".
  - It shows "Vos rôles : Administration" and "Dernière actualisation · 8 décembre à 16:23" (branch time).
  - Every queue and market figure is 0, the empty state on an empty `dev`.
  - There is no "Démonstration" badge, so Studio was reading the real API, not the contract's mock.
- **Evidence:** `studio-dev-vue-d-ensemble-iphone.png`, the founder's screenshot, with the phone's status bar cropped off. Studio holds no session before the second factor (T21), so the overview shows it passed.

## The site's placeholder, and Studio's sign-in page, on `dev`

Checked from a cloud session at 16:07 UTC on 8 December, with `curl` and Playwright in Chromium (deviceScaleFactor 2, fr-FR, Africa/Ouagadougou).

**Status codes:**

| Address | Answer |
|---|---|
| https://monbro-site-dev.fly.dev/ | 200 |
| …/aide | 200 |
| …/conditions | 200 |
| …/confidentialite | 200 |
| …/robots.txt | 200 |
| https://monbro-studio-dev.fly.dev/ | 303 to `/connexion` (no session) |
| …/connexion | 200 |
| …/robots.txt | 200 |
| https://monbro-api-dev.fly.dev/v1/health | 200 |

**Studio's headers on `/connexion`:**
- a CSP with a nonce, `strict-dynamic` and `frame-ancestors 'none'`;
- `Strict-Transport-Security: max-age=63072000; includeSubDomains`;
- `X-Robots-Tag: noindex, nofollow`;
- `Cache-Control: private, no-store`;
- `Referrer-Policy: same-origin`;
- `X-Frame-Options: DENY`;
- `X-Content-Type-Options: nosniff`.

**The site's headers:** a CSP with a nonce, HSTS, and `Referrer-Policy: no-referrer`.

**Screenshots:** `shots/` holds 10 full pages, the site's four pages and Studio's first sign-in step, each at 390 and 1280 points. None scrolls sideways. `contact-dev-390.png` and `contact-dev-1280.png` are their contact sheets.

## What this part doesn't show

- Studio's other states on `dev`: a wrong code, a lock, sign-out, refresh. The smoke tests cover them against the contract's mock on every push (48 tests, run by `ci` and `web`).
- Studio on a 2 GB Android, or with TalkBack or VoiceOver.
- The legal pages' real text: FQ28's placeholders stand.

## For the lane that writes the Gate 0 report

Quote this part, and put the files in this folder under `gates/` on `evidence`:
- the screenshot `studio-dev-vue-d-ensemble-iphone.png`;
- the two contact sheets;
- `shots/`.
