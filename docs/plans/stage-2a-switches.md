# Stage 2A, api slice 2 part 1: the AI switches (`api/st2a-ai-switches`)

Written on 18 December 2026 by the api thread, after the contract merged (PR #211, `6bef086`). Slice 2 of `docs/plans/stage-2a-api.md` (section 4) is split in two, so the web lane's S14 can switch the four AI workflows on `dev` before the AI module exists: this part widens the switches; part 2, `api/st2a-ai-module`, builds the module on migration 0037. Its sources: ai §16, §17; T6, T7, T9, T44, T54, T59, T69; FQ59; ADR-047; the web lane's `stage-2a-web.md` section 7 and its PR #210 (Studio's words for the four switches and the platform's scope).

## 1. What it builds

- **Migration 0036** (`db/migrations/0036_ai_switches.sql`): 0013's three tables, `feature_switch`, `feature_switch_preview` and `feature_switch_change`, widened. Each check it drops by Postgres's generated name is first checked to be the one 0013 made (0027's pattern), so a name that meant another check stops the migration. The key and scope lists come back under their names, as 0009 did for 0006's; `feature_switch`'s two checks that named a market's columns come back as `feature_switch_one_place` and `feature_switch_scope_id`.
    - The key lists gain `ai_request_guidance`, `ai_merchant_guidance`, `ai_voice` and `ai_embeddings`; the scope lists gain `platform`.
    - A check on each table pairs them: an `ai_` key takes the `platform` scope and no other, and no commerce key takes it (`*_ai_platform`), because ai §17 and T69 switch off an inference workflow, not a market.
    - A platform row names no locality, zone, merchant or branch, and its `scope_id` is `platform`; a platform preview, and the change that outlives it, count no branch, buyer or open request.
    - `app.ai_available(key)`: true only when the platform's row for an AI key is on, so off where no row exists, and false (never NULL) for no key. Part 2 adds the month's budget stop to it. `app.feature_available` and `app.branch_suspended` keep their five commerce keys unchanged.
- **`services/api/src/studio-switches.ts`:** `FEATURE_KEYS` gains `AI_FEATURE_KEYS`, `FEATURE_SCOPES` gains `platform`, named "Mon Bro" in Studio with no zone and an impact of zero.
    - A key at the wrong scope answers 422 `INVALID_REQUEST` (param `scope`); a platform scope with another id answers 404 `NOT_FOUND` (param `scope_id`), as an unknown locality does (T7).
    - Turning an AI workflow on outside `dev` answers 409 `AI_LOCKED` at the preview, at the apply and at the replay of a stored "on" answer, as `PAID_JOINS_LOCKED` does for paid joins (T44); turning one off is never refused (FQ59: Workers AI on `dev` only, with synthetic data).
- **The contract:** `FeatureKey` and `FeatureScope` widened, `AI_LOCKED` with its French message, and examples `listFeatureSwitches.ai`, `previewFeatureSwitch.ai_voice_off` and `applyFeatureSwitch.ai_voice_off`; the existing examples are unchanged.

## 2. Tests first

- `tests/src/db/switches.test.ts`, "an AI workflow's switch (0036; ai §17; T69)": an AI key at a market's scope, a commerce key at the platform, a platform row, preview or change under another id, a platform preview or change counting anyone, and an AI change at a market's scope, each refused by its own check by name (the change's with the trigger that first holds it to its preview off for the while, rolled back); each AI key made and flipped at the platform with its history; `app.ai_available` off without a row and following the row, never reading a branch.
- `tests/src/studio/switches.test.ts`, "the AI workflows' switches (ai §17; T69; FQ59)": on and off at the platform on `dev`, as Mon Bro, counting nobody, versioned, audited and listed; the wrong pairings and ids refused, writing nothing, the platform under another id answering exactly as a locality that doesn't exist; `AI_LOCKED` outside `dev` at the preview, the apply and a replay, with off going through.
- `tests/src/privacy/matrix.ts`, `previewFeatureSwitch`: three more states, each Studio's admin's alone (support and finance FORBIDDEN, every other role refused before any scope is read): an AI workflow at the platform, the platform under another id, an AI workflow at a zone.
- `packages/contracts/src/contract.test.ts`: `AI_LOCKED` is a 409 on the preview and the apply alone; every switch example is an AI key if and only if it is at the platform, as Mon Bro, counting nobody.

No upgrade test: the migration only widens checks, and no row before it has an AI key or the platform scope, so every existing row passes the new pairing.

## 3. What waits for part 2

Everything else in `stage-2a-api.md` section 4: the AI tables (now migration 0037), the orchestrator, the fake adapter, the budget and its stop, the limits, the purge, `getStudioAiModels` and `getStudioAiBudget`, and what each switch halts once the module reads `app.ai_available`. Until then a switch on `dev` is recorded and shown, and nothing reads it. Later migrations move on by one: retrieval 0038, voice 0039, Studio's AI operations 0040.

## 4. Needs from the other lanes

- **web:** its PR #210 (Studio's strings for the four keys and the platform's scope) on `main` before this PR's root typecheck, since Studio's switch names are keyed by `FeatureKey`.
