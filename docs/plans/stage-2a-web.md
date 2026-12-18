# Stage 2A (web): Studio's AI operations

Branch `web/st2a-plan`, from `main` at `77d7fa8` (the api lane's PR #203). Lane: web. Written on 18 December 2026 by the web thread, once the founder passed Gate A ("gate A passed", 16:29 UTC in the web thread) and every Stage 2 web slice had merged (the last, PR #199, as `2b10dc0`, and the follow-up PR #201 as `7017ac6`). Stage 2A's index is `docs/plans/stage-2a.md`, the api lane's, written now that Gate A has passed (`docs/plans/stage-2.md` section 7); the api lane's plan is `docs/plans/stage-2a-api.md` and the app lane's `docs/plans/stage-2a-app.md`. This plan is checked against the index once it's on `main`, and the coordinator relays any order between the lanes. Like those plans, it's a plan only until the founder approves the plan PRs and says to start Stage 2A.

## 1. Goal

`docs/MILESTONES.md`, Stage 2A, web: "S13's AI usage, cost, latency and errors by mode, and searches without results; S14's model and prompt versions, kill switches and budgets; S02's vocabulary and the index's status."

Stage 2A has no gate of its own (ADR-050): the founder tries each flow on `dev` as it lands, on the fake adapter, then with synthetic text and recordings only (FQ59, FQ22), and Gate B's report carries Stage 2A's evaluation. Studio's part is what the founder needs to run AI safely on `dev` from its first live call: see which model and prompt answer, switch a workflow off, watch the budget, see what it costs and where searches find nothing, and keep the catalog's words and index healthy.

Sources:

- the AI spec: ai §2.2 (one model per role), §12 (prompt and schema versions), §15 (cost, the budget's alerts at 50, 80 and 100 %, manual paths on outage), §16.2 (audit of policy rejects and administrative changes; no prompt editor or staff bypasses a hard rule), §17 (Studio's AI overview, model and prompt management, vocabulary, indexing operations, unmet catalog demand, cost and feature controls), §19 (Studio's states);
- the catalog spec: cat §3.1 (Indexation / Historique, Recherches sans résultat), §11.2 (versions and the index), §13.3 (the operational measures);
- ux §01 (Studio's seven destinations), §19 (queues, the consequential-action review), §27 (S02, S13, S14);
- `docs/plans/ai-catalog-r1.md` section 7, and `docs/plans/stage-2-web.md` section 8, this plan's sketch.

Invariants: T1, T6, T7, T9, T13, T47, T48, T49, T50, T54, T64, T67, T68, T69. Founder questions: FQ59 (the provider, approved for `dev` with synthetic data; "Founder Studio shows the model in use"), FQ62 (the evaluation harness, the api lane's), FQ63 (US$25 a month across `dev` and the pilot; alerts at 50, 80 and 100 %; at 100 % inference stops and the manual paths stay), FQ65 (Studio's new states stay in S02, S13 and S14: no new screen id).

## 2. Where it starts

- **Studio on `main`** (`apps/studio`), deployed to https://monbro-studio-dev.fly.dev: every Stage 1 and Stage 2 page. S14's switches (`/parametres/interrupteurs`) preview a change with its impact, ask a reason, apply it under `If-Match` with one key per body and version, and keep the history (T54); the overview counts six queues; S02 holds the catalog's editor, schemas, shop types, photo library and submissions.
- **The rail** follows ux §01's seven destinations: Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres. S13 has none of its own. This plan puts S13's AI pages under Marchés (beside the overview and Géographie: the market's measures), S14's under Paramètres (beside Interrupteurs and Accès de l’équipe) and S02's under Catalogue (FQ65). Stage 2A's frames confirm or move them (section 6).
- **The contract** holds none of Stage 2A's operations yet. The api lane's Stage 2A contract slice adds them with the mock's examples; each web slice is built on the mock first and checked on `dev` once its routes deploy. The names below are working names (section 7); each slice uses the contract's.
- **What doesn't change:** no Studio page sends anything to a model, and none can make a model do anything (T67): Studio reads usage, versions and aggregates, and its commands are the ordinary ones (a switch, a word of the vocabulary, a retried job), each a command under T54. Every manual path in the app works with every AI switch off (T69).

## 3. The slices, in order

Each slice is one branch and one PR from `main`, through the web lane's loop (`CLAUDE.md`, "How you work"): tests first, smoke tests and snapshots on the mock, a fresh review, `ci` and `web` green, the founder's approval by card. Until its routes are on `dev`, a slice merges labelled "on the mock", and its `dev` check follows (Stage 1's rule: reads freely; a write only after claiming `dev` through the coordinator, and only where it can be undone). One web PR is open at a time. A slice too large for one review splits into lettered parts.

| # | Branch | What | Needs (api) |
| --- | --- | --- | --- |
| 1 | `web/st2a-plan` | This plan, with the states for Stage 2A's handoff (section 6), each a `new` row in `design/reference/INVENTORY.md` under S02, S13 and S14; no code | None |
| 2 | `web/st2a-studio-ai-controls` | **S14's AI controls** (ai §15.3, §17; T69; FQ59, FQ63). **Interrupteurs:** each inference workflow's kill switch in the switches' list, under its own words, through S14's existing preview, reason, history and doubt (T54); the preview says what stays without it (the manual form, catalog keyword search: T69) and that no transaction stops. **Modèles et consignes:** the one active model per role (language, embedding, cloud speech) with its provider and since when; each mode's prompt and schema versions in use; "Adaptateur de test" while the fake adapter answers (FQ59: the founder sees which model answers); read only (switching and rollback after evaluation come with ai §19.1's step 8, Stage 8). **Budget:** the month's budget in US$, what is spent, each threshold crossed with its time (50, 80, 100 %), and at 100 % "inference stopped, manual paths on" with the workflows it stopped; read only unless the contract offers a change (section 9) | The kill switches' feature keys; the models, versions and budget reads |
| 3 | `web/st2a-studio-ai-usage` | **S13's AI overview and unmet demand** (ai §15, §17; cat §3.1, §13.3; T68). **Usage:** by mode (Trouve-moi ça's guidance, cloud transcription, Mes produits' search, the private offer's guidance) and by model, over a period chosen among the API's (today, 7 days, the month): requests, tokens in and out, transcription minutes, cache hits, latency (median and P95), errors and policy rejects, cost; aggregates only, never a search, a transcript, a budget or a person (T68). **Recherches sans résultat:** unmet searches by category and normalized product, with their counts and last date, never their text or who searched; a link to the catalog's editor to add an entry (the founder decides; nothing is created from a search). **Catalogue et demande:** cat §13.3's measures beside them: catalog coverage, the submissions' backlog and its oldest age, duplicates merged, shops' irrelevant-request reports and denied eligibility attempts, as counts | The usage and unmet-demand reads |
| 4 | `web/st2a-studio-vocabulary` | **S02's vocabulary** (ai §17: "ventilo", "frigo", "portable must be clarified"; ADR-048): the approved local terms, each a synonym of a catalog term (a category, a family or an attribute's value) or a phrase to clarify with the choices the buyer is asked between; search and a filter by kind; add, change and retire a term with a reason, each a command (T54: `If-Match`, one key per body and version, doubt kept), refused at its field when it clashes with another term or names an archived entry; the history of each term (who, when, why: ai §16.2's audit) | The vocabulary's operations |
| 5 | `web/st2a-studio-indexing` | **S02's index** (cat §3.1, §11.2; ADR-048): the indexing jobs by state (pending, running, failed, stale), the oldest pending one's age, a reindex's progress; one failed job with its reason and "Relancer" (a command under T54); an entry's index status on its page ("Recherche sémantique : à jour", "en attente", "en échec"), saying that exact and keyword search work while it's pending (cat §3.2) | The indexing reads and the retry |
| 6 | `web/st2a-frames` | **Stage 2A's states from their frames,** for those a slice built from components before the frames came back; a slice that starts after the frames builds from them | None |

Slice 2 comes first: the founder needs the kill switches, the model in use and the budget before the api lane's first live call on `dev` (T69). Slice 3 follows the usage events; slices 4 and 5 follow the api lane's retrieval and indexing slices, in its order. The index (`docs/plans/stage-2a.md`) sets the order between the lanes; this table follows it once it's on `main`.

What each slice shares:

- **Reading:** every page reads through Studio's server (`src/api.ts` `call`), picks the answer field by field for the browser (T9; `src/<module>.ts` pickers, as `src/intents.ts`), and keeps operators by name only (PR #134). Aggregates come as the API counts them; Studio computes no measure (T67: counts are computed, by the server).
- **Roles:** each page and action asks `src/roles.ts` `allows` with the contract's `studioRoles` for its operation (T6); a role without it gets the page's refusal, never an empty table. The plan's expectation, for the contract to decide: admin for everything; finance for cost and the budget; support for unmet searches.
- **Commands:** a switch, a vocabulary term and a retried job go through `src/command.ts` (`keyFor`, `unansweredAfter`, `answerOf`, `settlesDoubt`): `If-Match` the version read, one key per body and version, an attempt with no answer kept in doubt, never "Rien n’a été modifié" while one is (PR #143).
- **Time:** periods, thresholds' times and job ages are the API's, against its `server_time` (T1); "Dernière actualisation" on every page.
- **Money:** costs are the provider's, in US dollars (FQ63's budget is in US$), shown only in Studio, never beside a buyer's or a shop's F CFA amount, in a French format from a shared formatter (section 7). Whole F CFA stays the rule everywhere else (T32).
- **Copy:** Studio's words in `strings/studio.json`, vous or neutral, the copy lint on every string (T47); words with no frame are FQ34's default, built from components (T50).

## 4. States snapshotted

Each at 1280 and 390 points, and the main view of each page at 320 points and at 200 % text, as Stage 2 shot them, with axe on each:

- **S14 / IA:** the AI workflows among the switches (all on; one off; one off by the budget); a kill switch's preview (manual paths kept), applied, in doubt; Modèles et consignes (live provider; the fake adapter); Budget (under 50 %, past 80 %, reached: inference stopped); each page loading, unavailable, refused for the role.
- **S13 / IA:** the overview by mode and model for each period; empty (no use yet); the fake adapter's (no cost); Recherches sans résultat (some; none); Catalogue et demande; each loading, unavailable, refused.
- **S02 / Vocabulaire:** the list; empty; a search with no result; a new synonym; a new phrase to clarify; a change; a term retired; a clash refused at its field; a version conflict; a send in doubt; refused for the role.
- **S02 / Indexation:** the jobs by state; nothing pending; a failed job and its retry; a retry in doubt; a stale job; an entry's status line (up to date, pending, failed).

This plan adds section 6's eighteen states to `design/reference/INVENTORY.md` as `new` rows. Each slice turns its rows to "built from components" (or "built" once its frame is back), with its files and snapshot names, and adds a row for any state it finds on the way.

## 5. Tests

Tests first, from the specs, for each slice:

- **Unit (Vitest):** each picker keeps only its fields (a planted raw query, transcript, budget, phone and buyer reference in the mock's answer never pass, T68, T9, T13); each step's answers (refused, conflict, in doubt, unreachable); the thresholds' and periods' words from the API's values; the US$ formatting through the shared formatter.
- **Smoke (Playwright, against the mock, after a production build):** every state of section 4, with its words, its links and its refusals by role; the kill switch's preview, reason and history end to end; the vocabulary's and the retry's commands with their keys and `If-Match` read from the requests the mock saw; the AI pages' answers checked in Studio's server for the planted sentinels, as `e2e/operator-ids.ts` does for operator ids (T68: no individual search, transcript, budget or buyer reaches a page); axe on each page.
- **On `dev`:** reads by this session where it can (the session can't sign in to Studio, so the founder's signed-in checks, with steps per slice); a kill switch or a vocabulary change only with the founder's own yes and a `dev` claim, since another lane's flows read them.

## 6. States without a final frame, for Stage 2A's handoff

No Stage 2A state has a frame. The app lane writes Stage 2A's handoff for all three lanes (`docs/DESIGN-HANDOFF.md`, "When to write a handoff"); these are the web lane's states for it, at Studio's desktop size, 1280×800, with 390-point frames where marked. Until they're back, each slice builds from handoff 1 to 3's Studio components and marks its states "built from components" (T50).

```
Founder Studio, Stage 2A: AI operations (the web lane's states)

Studio's existing frames are the model: handoff 3's S14 switches (F36 to F41), S02's catalog (F17 to F27) and S01's overview (F47). Desktop frames 1280×800; the ones marked "and 390" also at 390×844. Vous or neutral wording. Content: dev's fixtures; amounts of AI cost in US dollars, French format ("0,47 $ US"), never beside an F CFA amount. No individual search, transcript, budget or person on any of these pages: aggregates only.

Where they sit: S13's pages under Marchés (beside Vue d'ensemble and Géographie), S14's under Paramètres (beside Interrupteurs and Accès de l'équipe), S02's under Catalogue. Say if another place reads better.

- S14 / Interrupteurs / IA (and 390): the switches' list with the AI workflows (Trouve-moi ça guidance, voice transcription, Mes produits search, private offer guidance) beside the existing features; one workflow off; one stopped by the budget, which is not a switch.
- S14 / Interrupteurs / IA / Aperçu: turning a workflow off: what stays (the manual form, catalog keyword search, every transaction), the reason, the confirmation.
- S14 / IA / Modèles et consignes (and 390): one active model per role (language, embedding, cloud speech), its provider and since when; each mode's prompt and schema versions; read only.
- S14 / IA / Modèles et consignes / Adaptateur de test: the same while dev's fake adapter answers: no provider, no cost.
- S14 / IA / Budget (and 390): the month's budget (25 $ US), spent so far, the share used, the 50, 80 and 100 % thresholds with the time each was crossed.
- S14 / IA / Budget atteint: at 100 %: inference stopped, the workflows it stopped, the manual paths still on, until the next month or a change.
- S13 / IA / Vue d'ensemble (and 390): a period chooser (today, 7 days, this month); by mode and by model: requests, tokens, transcription minutes, cache hits, latency (median, P95), errors and policy rejects, cost.
- S13 / IA / Vue d'ensemble / Vide: no AI use yet, or the fake adapter's (no cost).
- S13 / Recherches sans résultat (and 390): unmet searches by category and normalized product, with a count and the last date; a way to the catalog editor to add an entry; no search text, no person.
- S13 / Recherches sans résultat / Vide.
- S13 / Catalogue et demande: catalog coverage, the submissions' backlog and its oldest, duplicates merged, shops' irrelevant-request reports, denied eligibility attempts, as counts.
- S02 / Vocabulaire (and 390): approved local terms ("ventilo" for ventilateur, "frigo" for réfrigérateur), each a synonym of a catalog term, or a phrase to clarify ("portable": téléphone or ordinateur) with its choices; search; filter by kind.
- S02 / Vocabulaire / Nouveau terme: the term, its kind, what it means or the choices to clarify between, the reason.
- S02 / Vocabulaire / Conflit: a term that clashes with another, refused at its field.
- S02 / Vocabulaire / Terme: one term with its history (who, when, why) and "Retirer".
- S02 / Indexation (and 390): jobs by state (pending, running, failed, stale), the oldest pending one's age, a reindex's progress.
- S02 / Indexation / Échec: one failed job, its reason, "Relancer".
- S02 / Entrée / Indexation: an entry's page with its index status line (up to date, pending, failed) and that exact and keyword search work meanwhile.
```

## 7. Needs from the other lanes

- **api (Stage 2A's contract slice), with working names:**
    - each inference workflow's kill switch as a `FeatureKey` (S14's preview, reason and history reused), its scope (the whole environment, or the existing scopes), and the budget's stop as its own state, not a switch;
    - `getStudioAiModels`: the active model per role, its provider and since when, each mode's prompt and schema versions, whether the fake adapter answers;
    - `getStudioAiBudget`: the month, the amount and its currency, what is spent, each threshold with when it was crossed, the stop at 100 % and what it stopped; and whether a Studio command changes the amount (FQ63 sets it; a change is the founder's);
    - `getStudioAiUsage(period)`: by mode and model, requests, tokens, transcription minutes, cache hits, latency median and P95, errors, policy rejects, cost; costs as whole numbers of a small unit (micro-dollars, say) so that no float reaches Studio, and the periods the API offers;
    - `listStudioUnmetSearches` and cat §13.3's measures: aggregates by category and normalized product, with the smallest count the API will show (so that a rare search can't single out a person: the api lane's call), never text;
    - the vocabulary's list, read, create, change and retire with versions and their history; the indexing jobs' list, one job, `retryStudioIndexingJob`, and an entry's index status in `getStudioCatalogEntry`;
    - a French US$ formatter in `packages/domain`, beside the F CFA one, for Studio's cost lines.
- **app:** Stage 2A's handoff carries section 6's block, and its export comes back to the app lane's thread as before; the frames go into `design/reference/` through the app lane's design PR.

## 8. Needs from the founder

- Nothing to set up for the web lane: the Cloudflare account and its Workers-AI-only token are the api lane's ask (`docs/MILESTONES.md`, Stage 2A).
- Each slice's signed-in check on `dev`, with steps in its PR; a kill switch, a vocabulary change or a retry on `dev` only with your own yes and a `dev` claim.
- Stage 2A's handoff, pasted into Claude Design when the app lane gives it.

## 9. Risks and open points

- **The contract's shapes aren't known yet.** The slices follow the api lane's contract; a shape that leaves a section 3 item out leaves it out of Studio, listed in the PR and the inventory.
- **The budget's amount:** FQ63 fixes US$25 a month. If the contract offers no change of the amount, Studio shows it read only, and a change goes through the founder's decision and the api lane's configuration.
- **Costs in US dollars:** the provider bills in dollars and FQ63's budget is in dollars, so Studio shows dollars, in French format, and nowhere near an F CFA amount. No conversion is shown: a rate would be a guess.
- **S13 and the rail:** ux §01 gives S13 no destination of its own; section 2's placement is a proposal for the frames to confirm.
- **Unmet searches and privacy:** an aggregate of one can still point at a person. The API sets the smallest count it shows (section 7); Studio shows only what the API aggregates, and its smoke tests plant raw text to prove none reaches a page (T68).
- **Out of Stage 2A:** switching a model or a prompt and rollback after evaluation (ai §19.1's step 8, Stage 8); the quality pages (corrections, unresolved categories, policy rejects, regression samples: de-identified, admin only, T68), Stage 8; bulk import (FQ57), Stage 8; Le Prix du Jour's, Plans d'offre's and Plans d'achat's AI workflows, in their stages.
