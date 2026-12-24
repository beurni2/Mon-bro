#### 2026-12-24 09:48 UTC · web · web/st3-followed-packs · PR none

**Did:** An administrator chooses which published products Le Prix du Jour compares (S02). A product's page says whether it's followed; its own page follows it, with exactly what is compared, what starts and a reason, or lists what its record lacks; and stops it from a preview that counts what rests on it. Produits filters by it, an archive and a merge say what ends, and a suggestion made in Le Prix du Jour says so. A merge's search reads Studio's own list instead of the public `searchVariants`. Records PR #336's merge (2026-12-24, 09:08 UTC, `649ccea5b`, at `1979684d2`).

**Why:** Stage 3's plan (`docs/plans/stage-3-web.md`, slice 2; cat §9.3), approved by the founder at 04:31 UTC on 2026-12-24: until a product is followed, no shop has a price to confirm. The API's part, #334, is on `dev`.

**Verified:** `tsc`, `eslint`, the unit tests (1,230), the copy lint, `format:check`; Studio's browser suite, whole, 717 of 717, on this `apps/studio` tree; the pictures read at 1280, 390, 320 and 390 with text at 200 %; on `dev`, the follow's address answers (401 without a session). Three fresh reviews, of the whole, of the changes made since, and against the API's own code once it was on `main`; every finding fixed or answered in the PR. `main`'s runs on `649ccea5b` are green (`ci` 51552284877, `web` 51552284794, `deploy-dev` 51552284770), so the redesign's last part is live on `dev`.

**Not verified:** A product followed on `dev`: it changes what testers see, so it waits for the founder.

**Decisions and questions:** Counts the API doesn't give yet are left out, never shown as zero. A merge's search doesn't look in a pack's size until the api lane adds it. No question.

**Next:** `ci` and `web` green, the PR; `web/st3-public-prices` (PR #338) merged first and `main` taken in; the coordinator's go (until 17:25 UTC the founder's message of 09:25 UTC approves the merges this lane recommends); then `web/st3-price-checks` (2, below).
