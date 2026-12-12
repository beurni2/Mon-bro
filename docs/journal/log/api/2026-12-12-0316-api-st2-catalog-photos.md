#### 2026-12-12 03:16 UTC · api · api/st2-catalog-photos · PR none
**Did:** Wrote slice 2p's detailed plan, `docs/plans/stage-2-catalog-photos.md`, from `docs/plans/stage-2-api.md` section 4.2, ADR-046, cat §4 and the contract's six photograph operations: an image as a Stage 1 upload plus `app.catalog_image`, its `CatalogImageState` read from both; approval queuing the worker's four square derivatives (contained, padded, JPEG, no metadata) at versioned paths in `monbro-public`; a revocation resolved at read time to the replacement or the placeholder, then its derivatives withdrawn; migration 0017; tests first; the order of commits.
**Why:** The slice is planned before it's built (`CLAUDE.md`, "How you work").
**Verified:** `journal_check.py`, prettier. Nothing built.
**Not verified:** `ci` on this commit (documents only).
**Decisions and questions:** Built only once the founder answers ADR-046 (asked 2026-12-12). A catalog image under 320 px on its shorter side is refused as `dimensions` (the contract's refusal; cat §4.2 targets 1200 px or more), recorded in the plan for the review.
**Next:** On ADR-046's answer, migration 0017 with its tests.
