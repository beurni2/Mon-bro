#### 2026-12-09 21:05 UTC · web · web/st1-studio-controls · PR none
**Did:** Two smoke tests read the API's answer's time with `à \d\d:\d\d` only (`e2e/geography.spec.ts` "the list shows each locality and its zones…", on `main` since PR #41, and `e2e/switches.spec.ts`'s list test); on the hour `formatDateTime` writes "à 21 h" (T48), so they failed whenever they ran in an hour's first minute. They now take both forms, as the catalog's and verification's `REFRESHED` already did.
**Why:** the api lane's PR #51 (`ci` run 48403316879) and this lane's `web/st1-contact-sheets` (run 48403406289) failed at `geography.spec.ts:57` at 21:00 UTC; the api lane found the cause and passed it on.
**Verified:** in the session: `formatDateTime("2026-12-09T21:00:31Z")` gives "9 décembre à 21 h", which both new patterns take; the two tests pass against Prism; Prettier and lint on both files; `python3 tools/ci/journal_check.py --branch`.
**Not verified:** `ci` and `web` on this push (next).
**Decisions and questions:** None. Other live times in Studio's tests already take both forms.
**Next:** as section 1.4 says: the contact-sheet PR, then `main` merged in, then this slice's PR.

---
