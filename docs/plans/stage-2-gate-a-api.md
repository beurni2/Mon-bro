# Gate A: the api lane's part

Every Stage 2 api slice has merged (`docs/plans/stage-2-api.md` section 2): slice 8 closed with PR #190 (`9d6cf54`), and the app lane's ask, PR #184 (`2c6c5d8`), merged after it. Both are on `dev` (`deploy-dev` run 50179597034 on `2c6c5d8`: the probe's 113 checks passed). Gate A, "a shop answers, and a buyer collects", needs all three lanes (`docs/MILESTONES.md`, "Joint gates"): the lanes that finish first write their parts and wait, and the lane that finishes last puts every part in one PDF on `evidence` under `gates/`. This branch (`api/st2-gate-a`) writes the api lane's part, as `docs/plans/stage-2.md` section 4 lists it, and records it.

## 1. What the part holds

1. **The privacy matrix and the leak scanner on every Stage 2 route.**
    - `ci`'s privacy step on `main` at this branch's base, its log kept, and the privacy suite run in the session on a fresh database at the same commit.
    - Every Stage 2 operation of the contract, by id, against the matrix's rows (`tests/src/privacy/matrix.ts`), listed by a script from the contract and the matrix, so that a missing route shows. Each row's roles and states, and its sentinels.
    - The catalog roles denied. The two allowed in part (`seller.stock_unknown`, `seller.offer_holder_lost_eligibility`), only as far as `docs/TECH-DESIGN.md` section 9 says. `seller.plan_participants_ineligible` waits for Stage 7.
2. **The acceptance tests, by name,** run in the session on a fresh database, with their log. Each test is listed under its key, as the audit map's rows name it (`docs/journal/api.md` section 2).
    - CAT-01 to CAT-07, CAT-10, CAT-11's deterministic part, and ai §18.2's first (Trouve-moi ça's part), second, third and sixth items (`docs/plans/stage-2-api.md` section 12).
    - A02 (a zone expansion reaches only newly eligible branches), A04 (a revision suspends an old offer), A05 (the expired request's release and renewal; its seven days shown by fake clocks, not on `dev`, whose clock moves only with the founder's yes) and A14 (a suspended branch and a deactivated zone).
3. **On `dev`,** at `main`'s head:
    - the deploy's Supabase probe;
    - a read-only sweep from the session: each Stage 2 route asked without a session answers 401 `UNAUTHENTICATED` (or its public answer, for the public reads), never 404 or a 5xx. Nothing is written, since no request carries a session.
4. **What the part doesn't show,** said plainly:
    - CAT-01 to CAT-04 played by people on `dev` need the founder's five test numbers (`DEV_TEST_CODES`: Ben, a second buyer, two shop owners and a cashier). Those are the founder's checks in Expo Go, Espace Pro and Studio, with the steps given in the part.
    - A01 completes in Stage 3, with the reservable retail quote (`docs/plans/stage-2.md` section 4).

## 2. Where it goes

- On `evidence`, under `gates/gate-a/api/`: `api-part.md` (the part, readable on a phone) and `logs/` (what it quotes).
- On `evidence` at `e035e3a`, after one fresh review (its findings fixed). This branch records the evidence commit in the api lane's journal (section 4's row; `docs/journal/shared.md`'s gate line stays the assembling lane's) and opens a documents-only PR for the founder's card.
