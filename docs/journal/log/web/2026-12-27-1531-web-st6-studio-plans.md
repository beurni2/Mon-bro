#### 2026-12-27 15:31 UTC · web · web/st6-studio-plans · PR none

**Did:** Studio's page for Plans d'offre, to read (S06), in Assistance, « Activité du marché ».
- The list: the plans still to end, the next to close first, and those that ended; a result awaited too long is said above it, with the way to it.
- One plan: where it stands, its places, its prices, its pieces, its close, its pickups, and what goes back to buyers when it ends without a sale. Counts alone: no buyer, no payment's reference.
- `apps/studio/src/plans.ts` takes each field by name and refuses an answer that contradicts itself.
- `design/reference/INVENTORY.md`, `docs/plans/studio-redesign-map.md`: S06's pages.
- `e2e/operator-ids.ts`: the scan for operators' ids leaves out the random name Next gives each page's payload. It held `usr_` by chance once, in the app lane's `ci` (job 161157984875).
- Records PR #468 (`997a15d43`) and PR #466 (`0d62b86ad`), merged on 2026-12-27.

**Why:** Slice 5 of `docs/plans/stage-6-web.md`; spec §19 and ux §20 ask Studio to follow every plan.

**Verified:** 1,627 unit tests; `tsc`, ESLint, Prettier, the copy lint; the browser specs of these pages, of every page's four sizes and weight, and of the lists that share a component with them (172 tests). Two fresh reviews of S06, reading and acting together, whose points are all fixed; one of the scan, which found no way past it and asked for it to be narrower: it is.

**Not verified:** The server's own answers: the api lane's slice 9 brings them, and slice 8 reads them on `dev`. `ci` on this commit.

**Decisions and questions:** None new: FQ142 and FQ143's defaults stand.

**Next:** `ci` green, the PR, its approval; then slice 6.
