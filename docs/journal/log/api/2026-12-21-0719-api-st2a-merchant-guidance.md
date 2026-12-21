#### 2026-12-21 07:19 UTC · api · api/st2a-merchant-guidance · PR none

**Did:** Started Stage 2A's slice 5, the shops' guidance, from `main` at `80ea046`. Wrote its plan, `docs/plans/stage-2a-merchant.md`: two PRs, part 1 here (migration 0042: `app.ai_session`'s columns and checks for both of the shops' modes; the authorization module's `guidance.branch`; Mes produits' search, its seven operations with voice; the buyer's message pipeline shared by every mode), part 2 `api/st2a-offer-guidance` (the private offer on a lead, no migration). `docs/plans/stage-2a-api.md` gains its update: slice 6 moves to 0043, and the private offer's draft is the contract's, never the fees or the note. Recorded PR #242's and PR #245's merges and `main`'s runs in section 1; marked ADR-064 approved in `docs/DECISIONS.md` (PR #242's card); `docs/progress/api.md` rewritten.

**Why:** The coordinator's order (06:5x UTC): slice 5 now, then slice 6. The plan comes first (`CLAUDE.md`, "How you work", step 2), and the next branch's first commit records the last merges.

**Verified:** PR #245 merged as `4506157` at 06:18 UTC; on `main` there, `ci` 50741813866 green, `deploy-dev` 50741813892 applied 0041 (its probe failing only on `monbro-private`'s types, as planned), `ops storage` 50745554000 and `ops supabase-probe` 50746250655 (124 of 124) green, read with `gh api`. `main` at `80ea046` (the app lane's PR #243): `ci` 50746864230 green. `format:check`, `journal_check.py --branch` and `--all`, guards 1 and 3.

**Not verified:** Nothing is built yet: the plan is this commit's alone.

**Decisions and questions:** A shop's session is its maker's alone, at the branch it was made at, on its mode's route; a colleague's NOT_FOUND (the safest reading of the contract's "for its staff holding a catalog task", flagged in the PR). Mes produits' candidates are published variants alone (FQ53), in French title order, at most 20; a discriminating attribute is asked while more than five match, a choice of this plan, reversible. The shop's words are embedded for meaning as the buyer's are (ADR-063's step). No new ADR: ADR-061 already orders a shop's session before the request it reads.

**Next:** The tests first, then migration 0042 and part 1's build (`docs/plans/stage-2a-merchant.md` sections 1 to 3, 5 and 6).
