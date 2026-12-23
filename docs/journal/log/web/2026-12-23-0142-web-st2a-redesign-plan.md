#### 2026-12-23 01:42 UTC · web · web/st2a-redesign-plan · PR none

**Did:** Founder Studio's redesign, slice 0, documents only:
- The founder's "Founder Studio redesign specification" V1.0 (22 December 2026) as delivered in `docs/reference/studio-redesign-v1/`, with its manifest, and as the working edition `docs/mon-bro-studio-redesign-spec-v1.md`, the same bytes.
- ADR-066: it governs how Studio is laid out, named and navigated, and nothing else; Studio alone is built from it without a handoff; the brand's type stays; no switch between two menus.
- FQ105, open: the buyer rule its section 1 mentions, which no other source has.
- The lines it changes in `CLAUDE.md`, `INVARIANTS` (sources, T50), `TECH-DESIGN`, `DESIGN-HANDOFF`, `GITHUB` and `MILESTONES`; an update line on ADR-006, ADR-017 and ADR-043; FQ8 replaced.
- `docs/plans/studio-redesign.md`: what confuses today, the new Studio, eight slices, what's missing and who would build it; `docs/plans/studio-redesign-map.md`: every page and the inventory's 228 Studio and storefront states, each with its new place, roles, slice and test.

**Why:** The founder, 01:25 UTC on 2026-12-23: "i think the founder studio web app is overly designed and very confusing. this is a new redesign to it"; and at 01:27 UTC, on the decision card, "Build from the specification". The specification asks for the map before anything moves (studio §13, §19).

**Verified:** `cmp` of the two copies and the manifest's hash; the map made by a script that stops on an operation without a page, and handoff 4 part 8's 49 states found in it; an independent review by a fresh subagent (3 must-fix, 11 should-fix, 10 nits), all fixed or answered here: scenario 1 needs the api lane to stop sending counts, the two short lists are built in slice 1 so support and finance lose no page, `TECH-DESIGN`'s layout line. `log_numbers.py`, `ci_config_guard.py`, `journal_check.py --branch` and `--all`.

**Not verified:** Nothing is built yet.

**Decisions and questions:** ADR-066 (proposed; the PR's approval approves it). FQ105, open; the coordinator asked the founder in the project's chat.

**Next:** PR #289 on the coordinator's go; then `main` merged in here, this PR and its card. Slice 1 is built meanwhile.
