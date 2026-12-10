#### 2026-12-10 15:44 UTC · app · app/st1-pro-storefront · PR none
**Did:** Read the `app` workflow's shots of `48228c6` (run 48578270682, passed; `evidence` `app/st1-pro-storefront/48228c6/app/`): M20 / Fiche, Horaires and Aperçu public beside F40 to F42 as built, with only their inventory rows' differences; Fiche hors connexion, Aperçu restreint and Ajouter une boutique as their rows say; nothing cut at 320 points or 200 %. Fixed the one flaw: F40's "Aperçu public" link read "Aperçu" (the emulator breaks a fit-content link's words early), so the storefront's links take the screen's width (`src/screens/Storefront.tsx` `styles.wide`, as M02's links). The Lab's further branch shows its starting name (`src/lab/registry.tsx`).
**Why:** F40's words; the review's name field (the shot showed it empty in the Lab).
**Verified:** `tests/lab.test.ts`, `tests/screens.test.tsx`, `tests/storefront.test.tsx` pass (314); ESLint, Prettier, `tsc`.
**Not verified:** The emulator's shot of the wider link: this push's `app` run.
**Decisions and questions:** None.
**Next:** `docs/journal/app.md`, "Next, in order", steps 1 and 3.
