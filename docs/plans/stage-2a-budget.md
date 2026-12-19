# Stage 2A, api slice 2 part 2: the AI budget and Studio's AI reads (`api/st2a-ai-budget`)

Written on 19 December 2026 by the api thread, after part 1, the AI switches, merged (PR #212, `66d0b1f`, migration 0036 on `dev`). Slice 2 of `docs/plans/stage-2a-api.md` (section 4) is now three PRs: part 1 the switches, this part the month's spending and its stop with Studio's two reads, and part 3, `api/st2a-ai-module`, the buyer's session on the fake adapter, which charges what this part counts. The web lane's S14 needs both reads first (its PR #205, section 7). Its sources: ai §2.2, §12.1, §15.3, §17; T1, T7, T9, T24, T57, T68, T69; FQ59, FQ63, FQ95, FQ98; ADR-047, ADR-061.

## 1. What it builds

- **Migration 0037** (`db/migrations/0037_ai_budget.sql`):
    - `app.ai_usage`: one row per model call or cache answer, as ai §17 counts them: the mode (none for the catalog's indexing), the role, the provider and model, the prompt and response versions, tokens in and out, audio seconds, the latency, the outcome (`ok`, `error`, `timeout`, `policy_reject`, `cache_hit`) and the cost in whole micro-dollars (FQ95), with its time. Never the input, the output, an account or a session (T68). Append-only.
    - `app.ai_budget_month`: one row per month in UTC (FQ98: Africa/Ouagadougou's time is UTC), with the limit it was counted against, the spend, each threshold's first crossing time (50, 80, 100 %) and the stop. A crossing's time is set once and never moves; the spend only grows.
    - `app.ai_available(key, at)` replaces part 1's `app.ai_available(key)`, which nothing called: the platform's switch on, and the month of `at` not stopped. The caller passes the server's time read after its locks (T1).
- **`services/api/src/ai/`:**
    - `models.ts`: the active model per role and each mode's prompt and response versions, as code a PR changes (ADR-047), all `fake` until slice 7c's adapter. A model's prices in micro-dollars per thousand tokens and per audio second, zero for the fake.
    - `budget.ts`: the month's limit, US$25 (FQ63), a server setting; `recordUsage` writes a usage row and charges its cost to the month under the month row's lock, recording each crossing once and the stop at 100 %; `spendingAt` reads the month as Studio shows it, the next month's start as `resumes_at`.
- **`getStudioAiModels`** (`/v1/studio/ai/models`, admin): the three roles and three modes from `models.ts`; no account id, token or endpoint (T57).
- **`getStudioAiBudget`** (`/v1/studio/ai/budget`, admin and finance): the month's limit, spend, share in basis points, the three thresholds with their crossing times, the stop and `resumes_at`. A month with no row reads as nothing spent.
- **`getStudioOverview`'s `ai_spending`** (S01's line; FQ98): once the month crossed 50 %, the highest threshold crossed and whether it stopped, for an operator holding admin or finance; support's overview leaves it out.
- **Projections and the leak scanner:** `StudioAiModels`, `StudioAiSpending` and `StudioAiSpendingLine` in Studio's whitelist (T9) and the scanner's.

## 2. Tests first

- `tests/src/db/ai-budget.test.ts`: usage rows append-only and their outcomes, roles and costs checked; a month's crossings set once, in order, never after its last change and never moved, the spend never falling, the stop only with the 100 % crossing.
- `tests/src/db/switches.test.ts`: `app.ai_available` off once the month stopped and on again at the next month's start, never for a key off or no time.
- `tests/src/studio/ai-budget.test.ts`, under the fake clock: charges crossing 50, 80 and 100 % each recorded once with its time, a charge past the stop still counted, two charges at once both counted (the month row's lock), the next month starting from nothing, a month that turns between a charge's first reading of the clock and its reading after the lock; `getStudioAiBudget` for admin and finance, FORBIDDEN for support, and its values at each step; `getStudioAiModels` for admin alone; S01's line from 50 % for admin and finance, never for support, and gone the next month.
- `services/api/src/ai/budget.test.ts`: a cost in whole micro-dollars rounded up, months in UTC, the share in basis points rounded down, every role on the free test adapter.
- The privacy matrix: both reads by every role (admin; admin and finance), and the overview's line under each Studio role, the world planting the server's month past 80 % (`tests/src/privacy/world.ts`), so the scanner reads both crossing times and S01's line.

## 3. Decisions

- **ADR-061 (proposed):** the month's AI spending row is locked last of all, after every other row a transaction locks; part 3's guidance session comes after the account's app sessions in T24's order. A charge makes the month's row if it has none, locks it, reads the clock, then records the crossings; a cost of zero takes no lock; a month that turns while a charge waits is charged in the month it turned to; asking `app.ai_available` takes no lock, so a call under way at the stop is still counted.
- The models and prompt versions are code, not a table as `stage-2a-api.md` section 4 named (`app.ai_prompt_version`): a change of either is a PR the founder approves after its evaluation (ADR-047), and the usage rows keep the versions each call used.
- Each environment counts its own spending in its own database. FQ63's US$25 "across `dev` and the pilot" is one limit while only `dev` runs; when `prod` runs, the split between them is the founder's to set, raised then as a question of its own (the journal's Next).
- Known limit: a month's last change never runs back (`app.check_budget_month`), so if the database host's clock ever stepped back, charges would fail until it caught up, as the other tables whose times never run back would.
- No audit or outbox event for a crossing in this part: the alerts reach the founder in Studio alone (FQ98), read from the month's row.

## 4. Needs from the other lanes

- **web:** none; its S14 slice reads both operations as the contract (PR #211) declares them.
