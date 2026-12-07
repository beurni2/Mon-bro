# Stage 0, slice 9 (web): the site's and Studio's shells

Branch `web/st0-shells`, from `main` at `f21a3b6` (slice 4, the contract and its mock). Lane: web. Written on 7 December 2026 by the web thread, at its start.

## Goal

`docs/MILESTONES.md`, Stage 0, "The web apps":
- `apps/site`: a placeholder home with the wordmark, and the legal pages' places, without their texts until counsel's (FQ22);
- `apps/studio`: staff sign-in with the phone code and the second factor, and an empty overview (S01);
- both with the tokens and a self-hosted Source Sans 3, and Playwright screenshots.

And ADR-028's last point: the apps' lint forbids copy written straight into components.

Sources: spec §19, §21, §24, §32; ux §01, §02, §19, §22, §23, §27 (S01, W01 to W04); `docs/TECH-DESIGN.md` sections 1, 5, 9 and 10; the contract (`packages/contracts`, ADR-031): `requestSignInCode`, `verifySignInCode`, `enrollSecondFactor`, `verifySecondFactor`, `refreshSession`, `signOut`, `getStudioOverview`. Invariants: T1, T9, T13, T15, T21, T47, T48, T50, T51, T58, T63.

The plan's dependency "6" (identity, `api/st0-identity`) is met by the contract and its mock: Studio is built against `pnpm --filter @monbro/contracts mock` and switches to `dev` when slice 6 and 8b land (`docs/MILESTONES.md`, "Lanes": "build every screen against the mock first").

## Versions, read on 7 December 2026

- Next.js 16.5.0 (npm latest; Next's upgrade guide to 16 and its CSP guide, read the same day): Turbopack by default, async request APIs only, `proxy.ts` in place of `middleware.ts`, no `next lint`. React 19.3.1.
- `@playwright/test` 1.63.0, the version of the session's pre-installed Chromium (1.65.2 is npm's latest; CLAUDE.md: don't install another Playwright in a session). `@axe-core/playwright` 4.14.1.
- `@fontsource/source-sans-3` 5.3.1 (OFL-1.1). 5.3.2 is a day old, and pnpm 12's release-age rule refuses it.
- `qrcode` 1.5.4 (MIT), on Studio's server only, to draw the TOTP key's QR code locally: nothing leaves Studio's server.

## How it's built

- **Two Next.js apps** (ADR-025), each a workspace package (`@monbro/site`, `@monbro/studio`) with `build`, `typecheck`, `test` (Vitest) and `test:smoke` (Playwright), so `ci`'s `web` and `web-smoke` steps find them (`tools/ci/ci_steps.py` TARGETS, REQUIRED_IN). Next's telemetry is off in every script (`NEXT_TELEMETRY_DISABLED=1`: no third-party service, T63).
- **Headers.** Each app's `proxy.ts` sets a strict content security policy with a fresh nonce per request (Next applies it to its own scripts), no inline script or style, nothing from another origin, no framing, no referrer. Every page is rendered per request so it gets the nonce. Studio adds `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
- **Studio's session** (the contract's `Session` schema: "Studio's web server keeps them in an HttpOnly cookie, never in the page's JavaScript"):
    - server actions call the API from Studio's server (`apps/studio/src/api.ts`), typed from the contract's TypeBox schemas (`Static<typeof …>`), so a contract change fails Studio's typecheck;
    - each step's state lives in a `__Host-` cookie, HttpOnly, Secure, SameSite=Strict, lasting no longer than what it holds: the installation id (the refresh token's binding), the SMS challenge (with the number, so "Recevoir un nouveau code" can resend), the second factor's token, the session;
    - every wait (the resend timer, a step's expiry, the access token's minute) is measured from the API's `server_time`, plus what Studio's server measured since (T1);
    - `proxy.ts` sends anyone without a session to `/connexion`, and refreshes an access token with under a minute left before the page calls the API; a refused refresh ends the session;
    - a right SMS code that answers `signed_in` (an account that isn't Studio staff) is signed out at once: Studio holds no session it can't use.
- **The mock in tests.** Studio's smoke tests choose Prism's fixture per operation through an `mb_mock` cookie, which only `MONBRO_MOCK=1` with an API on 127.0.0.1 honours (`apps/studio/src/config.ts` `mockMode`). Against `dev` or any other API it's ignored.
- **Copy** lives in `apps/site/strings/buyer.json` (the public pages' audience, ADR-028) and `apps/studio/strings/studio.json` (vous or neutral), read through each app's typed `t()`; the copy lint reads both.
- **The copy rule** `monbro/no-inline-copy` (`tools/lint/no-inline-copy.js`, wired in `eslint.config.js` for `apps/**/*.tsx`): JSX text with a letter, a string or template child with a letter, or a string with a letter in an attribute a person reads (`alt`, `title`, `placeholder`, `label`, `aria-label` and the like) fails lint. The app lane applies it to `apps/mobile` as it is.
- **Type and colour:** the founder's tokens as CSS variables (`@monbro/design-tokens/tokens.css`); the type scale in rem (each token's pixels over 16, checked by `src/type-scale.test.ts` in each app), so text follows the reader's own size and 200 % text; Source Sans 3 (Latin) served by each app; the wordmark and favicon copied unchanged from `design/reference/brand/`.
- **Studio's rail** follows FQ8's default (ux §01): Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres. Stage 0 builds only the overview, under Marchés; the others are listed as not yet available, never as dead links. At 960 points and wider, the rail; narrower, labelled navigation above the content (ux §02).

## The states and their snapshots

No final frame exists for any of them (`design/reference/INVENTORY.md`): S01 / Connexion and S01 / Bureau are built from spec, with handoff 0's "10b / Numéro et code" and "13a / 13b Studio" component sheets as the visual reference, and handoff 1 (already written, `docs/plans/stage-0.md` §6, items 46 and 47) asks for their frames. Each state is screenshotted at 390 and 320 points, at 200 % text and at 1280 points, checked for sideways scrolling, and checked with axe (WCAG 2.2 A and AA):

| App | State | Smoke test |
|---|---|---|
| Studio | S01 / Connexion: the number; the number refused (and kept); the API not answering (the number kept); too many attempts; the SMS code with the masked destination and the resend timer; a wrong code (kept); an expired code; the second factor; a wrong authenticator code; a locked account; the enrolment before and with its key, and when it isn't open; the four reasons the sign-in starts again (`?motif=fin`, `session`, `refus`, `etape`) | `apps/studio/e2e/signin.spec.ts` |
| Studio | S01 / Bureau: loading (a skeleton); empty ("Aucun dossier à traiter"), with the pilot's queues, access refused, the API not answering, a refusal with its reference; the menu open below 960 points; the keyboard's focus on the rail; a missing page | `apps/studio/e2e/overview.spec.ts` |
| Site | The home; Conditions d’utilisation, Politique de confidentialité, Aide et contact; a missing page | `apps/site/e2e/site.spec.ts` |

## Tests first

- `apps/studio/src/units.test.ts`: the number and code checks, with synthetic numbers only (T60); dates in Ouagadougou's time as FQ29's default writes them ("2 décembre à 08:40", "4 décembre à 18 h", "1er", the year only when it isn't the current one) and waits; the cookies' clock from `server_time` (T1); the cookies' readers refusing anything partial; `MONBRO_API_URL` required in production; the mock's gate; the API client's results (success, the contract's error body, anything else "unreachable", 204); the headers.
- `apps/site/src/no-inline-copy.test.ts`: ESLint's RuleTester over the copy rule, 9 valid and 10 invalid cases (React Native's `accessibilityLabel` and `accessibilityHint` among them).
- `src/type-scale.test.ts` in both apps; `apps/site/src/units.test.ts`.
- The smoke tests above, against the mock through a test-only front (`apps/studio/e2e/api-front.ts`) that records the bearer tokens Studio sends and can hold an answer, including: what Studio keeps is HttpOnly, Secure and SameSite=Strict and never in `document.cookie`; no token or full phone number in the page; a non-staff account signed out; the session refreshed before it expires and the page calling the API with the new token; a session ended when the refresh answers UNAUTHENTICATED or its installation is gone, and kept when the refresh is rate-limited; a prefetch header still meets the sign-in and the headers; an unknown or inherited `?motif=` ("constructor", "__proto__") shows nothing and answers 200; sign-out forgets the session.

## Choices made here, each reversible

- FQ28 (reserved through the coordinator): which legal and support pages the site lists, and their titles. Default: Conditions d’utilisation, Politique de confidentialité, Aide et contact, at `/conditions`, `/confidentialite` and `/aide`, each without its text.
- The site's `robots.txt` disallows everything while it's a placeholder on `dev`.
- Dates are formatted by `apps/studio/src/format.ts` until the api lane's PR #7 puts the shared formatter T48 asks for in `packages/domain`; it writes the same text as that PR's `formatDateTime`, FQ29's default ("2 décembre à 08:40", "4 décembre à 18 h").
- `Strict-Transport-Security` for two years on both apps, with `includeSubDomains` on Studio only: the site may sit on the founder's domain's apex (FQ15).
- "Aide et contact" says the ways to reach Mon Bro will be published there (FQ28): a support page needs no legal review, but its contacts are the founder's to give.
- The mock has no `verifySignInCode` fixture with `enrollment_required: true`, so the enrolment's smoke test plants the step's cookie; asked of the api lane in `docs/PROGRESS.md`.

## Done when

`pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `pnpm -r run test`, and `python3 tools/ci/ci_steps.py web` and `web-smoke` pass; `ci` is green on the last push; the screenshots are on `evidence` under `web/st0-shells/<short-sha>/web/`; a fresh subagent's review is answered; the founder approves.
