#### 2026-12-12 05:48 UTC · web · web/st2-studio-review-reports · PR #120
**Did:** Fixed a race in slice 2b's `apps/studio/e2e/editor.spec.ts`: `openEntry` now waits for "Vérifier avant publication" to be enabled, which it is only once the page's scripts run (`useHydrated`), before a test changes a field.
**Why:** `ci` on `11536e5` (run 48936877729, job `node`) failed on "the API's refusal of a material change says to create another entry; nothing is saved (CAT-07)": the test chose "Full HD" before the page's scripts ran, so the editor's state stayed clean and "Enregistrer le brouillon", shown only for a changed form, never appeared (30 s timeout). It passed on `fce85cf` in `ci` and `web`; the code under test is unchanged since.
**Verified:** Reproduced here with the page's scripts held 3 s (a scratch spec, not committed): without the wait, the same timeout on "Enregistrer le brouillon"; with it, passed. `e2e/editor.spec.ts` with `--repeat-each=3`: 30 passed. Prettier and ESLint on the file.
**Not verified:** `ci` and `web` on this commit. Other specs that change a field through React's state right after loading may share the race; none has failed.
**Decisions and questions:** None.
**Next:** `ci` and `web` green, `mergeable_state` clean and a trial merge with `main`, then the founder's card at this head.
