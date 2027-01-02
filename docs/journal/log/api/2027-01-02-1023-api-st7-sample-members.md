#### 2027-01-02 10:23 UTC · api · api/st7-sample-members · PR none

**Did:** three acts of the script `money` for the tries of Plans d'achat on `dev` (Stage 7, slice 8): `interest` and `lose-interest` have its sample buyers join a plan, each for one of its zones, and leave it; `demand` says where it stands (`services/api/src/ops/sample-buyers.ts`, `services/api/src/ops/money.ts`; `docs/plans/stage-7-sample-members.md`). `SuggestionFeature` gains `buying_plans`, with migration `0125` and an example in the mock. Also recorded: PR #639's merge (`6b2a365`, 10:23 UTC).

**Why:** `docs/plans/stage-7-api.md` section 9, slice 8: `dev` has a few test accounts, and a plan's page says how many want the product; ADR-076. The app lane asked for the suggestion's value: B32 begins with the product, which the catalog may lack (cat §6.3).

**Verified:** `tests/src/requests/sample-members.test.ts` (5); `tests/src/pro/sample-buyers.test.ts`, whose acts do as before; `tests/src/catalog/suggestions.test.ts` (25) and `tests/src/db/catalog-suggestions.test.ts` (11); contract (2,925), types, lint and the copy lint.

**Not verified:** nothing was run on `dev`. The app and Studio don't show the new value yet.

**Decisions and questions:** each run needs the founder's own yes, and « Plans d'achat » on.

**Next:** `ci`, the PR, the founder's card; then the founder's tries on `dev`.
