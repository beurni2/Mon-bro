# Stage 2A (web): Studio's AI operations

Branch `web/st2a-plan`, from `main` at `77d7fa8` (the api lane's PR #203). Lane: web. Written on 18 December 2026 by the web thread, once the founder passed Gate A ("gate A passed", 16:29 UTC in the web thread) and every Stage 2 web slice had merged (the last, PR #199, as `2b10dc0`, and the follow-up PR #201 as `7017ac6`). Stage 2A's index, `docs/plans/stage-2a.md`, the api lane's (`docs/plans/stage-2.md` section 7), is on `main` since PR #204 (`cf057e3`), and this plan follows its order (section 3); the api lane's plan (`docs/plans/stage-2a-api.md`) and the app lane's (`docs/plans/stage-2a-app.md`) come next, and the coordinator relays any order between the lanes. Like those plans, it's a plan only until the founder approves the plan PRs and says to start Stage 2A.

## 1. Goal

`docs/MILESTONES.md`, Stage 2A, web: "S13's AI usage, cost, latency and errors by mode, and searches without results; S14's model and prompt versions, kill switches and budgets; S02's vocabulary and the index's status."

Stage 2A has no gate of its own (ADR-050): the founder tries each flow on `dev` as it lands, on the fake adapter, then with synthetic text and recordings only (FQ59, FQ22), and Gate B's report carries Stage 2A's evaluation. Studio's part is what the founder needs to run AI safely on `dev` from its first live call: see which model and prompt answer, switch a workflow off or on, know when the budget's thresholds are crossed, see what AI costs and where searches find nothing, and keep the catalog's local words and its index healthy.

Sources:

- the AI spec: ai §2.2 (one model per role, and its candidates), §3 (the modes), §12 (prompt and schema versions), §15.3 (alerts at 50, 80 and 100 % of the budget; on outage or budget protection, the manual paths stay), §16.2 (audit of policy rejects and administrative changes; no prompt editor or staff bypasses a hard rule), §17 (Studio's modules: AI overview, model and prompt management, vocabulary, indexing operations, unmet catalog demand, cost and feature controls), §17.1 (indexing within 60 s at P95), §19 (Studio's state coverage);
- the catalog spec: cat §3.1 (Indexation / Historique, Recherches sans résultat), §3.2 (an entry's search before and after indexing), §11.2 (versions and the index), §13.2 (one embedding per searchable version), §13.3 (the operational measures and the budget's thresholds);
- ux §01 (Studio's seven destinations), §19 (queues and the consequential-action review), §27 (S01, S02, S13, S14);
- `docs/plans/ai-catalog-r1.md` section 7, and `docs/plans/stage-2-web.md` section 8, this plan's sketch.

Invariants: T1, T6, T7, T9, T13, T38, T47, T48, T49, T50, T51, T54, T57, T64, T67, T68, T69. Decisions: ADR-041 (the catalog's search; aliases are the catalog's synonyms), ADR-047 (the AI module), ADR-048 (embeddings and indexing), ADR-049 (voice in two steps), ADR-050 (the stages). Founder questions: FQ34 (words with no frame), FQ59 (the provider, approved for `dev` with synthetic data; "Founder Studio shows the model in use"; `prod` needs its own yes), FQ62 (the evaluation harness, the api lane's), FQ63 (US$25 a month across `dev` and the pilot; alerts at 50, 80 and 100 %; at 100 % inference switches off and the manual path stays), FQ65 (Studio's new states stay in S02, S13 and S14: no new screen id; this plan adds one line to S01's existing overview, for the budget's alert), and this plan's FQ94 (unmet searches in Studio) and FQ95 (AI costs in Studio).

## 2. Where it starts

- **Studio on `main`** (`apps/studio`), deployed to https://monbro-studio-dev.fly.dev: every Stage 1 and Stage 2 page. S14's switches (`/parametres/interrupteurs`) preview a change with its impact, ask a reason and apply that preview with one Idempotency-Key per preview, a stale preview read again on `PREVIEW_STALE`, a send with no answer kept in doubt, and the history kept (T54; `interrupteurs/steps.ts`). A feature there is closed until a locality's switch opens it (`src/switches.ts`), and paid joins can't be opened outside `dev` (F38, T44). The overview (S01, F47 of handoff 1) counts six queues; S02 holds the catalog's editor, schemas, shop types, photo library and submissions.
- **The rail** follows ux §01's seven destinations: Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres. S13 has none of its own. This plan puts S13's AI pages under Marchés (beside the overview and Géographie: the market's measures), S14's under Paramètres (beside Interrupteurs and Accès de l’équipe) and S02's under Catalogue (FQ65). Stage 2A's frames confirm or move them (section 6).
- **The contract** holds none of Stage 2A's operations yet. The api lane's Stage 2A contract slice adds them with the mock's examples; each web slice is built on the mock first and checked on `dev` once its routes deploy. The names below are working names (section 7); each slice uses the contract's.
- **What doesn't change:** no Studio page calls a model or sends anything to one. Studio reads usage, versions and aggregates, and its commands are the ordinary ones (a switch, a term of the vocabulary, a retried job), each a command under T54. A vocabulary term is data the interpreter reads (T68's untrusted input), never an instruction: a phrase to clarify offers catalog terms by their ids, which the server renders through its templates (T64, T67), never free text. No Studio role bypasses a feature, eligibility or payment rule (T67; ai §16.2). Every manual path in the app works with every AI workflow off (T69).

## 3. The slices, in order

Each slice is one branch and one PR from `main`, through the web lane's loop (`CLAUDE.md`, "How you work"): tests first, smoke tests and snapshots on the mock, a fresh review, `ci` and `web` green, the founder's approval by card. Until its routes are on `dev`, a slice merges labelled "on the mock", and its `dev` check follows (Stage 1's rule: reads freely; a write only after claiming `dev` through the coordinator, and only where it can be undone). One web PR is open at a time. A slice too large for one review splits into lettered parts.

| # | Branch | What | Needs (api) |
| --- | --- | --- | --- |
| 1 | `web/st2a-plan` | This plan, with the states for Stage 2A's handoff (section 6), each a `new` row in `design/reference/INVENTORY.md` under S01, S02, S13 and S14; FQ94 and FQ95 with their defaults; no code | None |
| 2 | `web/st2a-studio-ai-controls` | **S14's AI controls, and the budget's alert on S01** (ai §15.3, §17; T69; FQ59, FQ63). **Interrupteurs:** each inference workflow's switch among the switches, under its own words, through S14's existing preview, reason, history and doubt (T54), to turn it off or on; the preview says what stays without it (the manual form, catalog keyword search, every transaction: T69) and what it stops (a catalog version's indexing too, where the workflow embeds); turning one on outside `dev` refused as F38 refuses paid joins, if the contract locks it (FQ59: `prod` needs its own yes). **Modèles et consignes:** the one active model per role (language, embedding, cloud speech) with its provider and since when; each mode's prompt and schema versions in use; "Adaptateur de test" while the fake adapter answers (FQ59: the founder sees which model answers); read only, never an account id, token or endpoint (T57). **Budget:** the month's budget in US$, what is spent and the share used as the API counts them, each threshold crossed (50, 80, 100 %) with its time, and at 100 % "inference stopped, manual paths on" with the workflows it stopped and when the API says inference resumes; read only unless the contract offers a change (section 9). **S01:** a line on the overview once a threshold is crossed in the month, leading to Budget, for admin and finance | The workflows' switches and their lock; the models, versions and budget reads; how alerts reach the founder |
| 3 | `web/st2a-studio-ai-usage` | **S13's AI overview and unmet demand** (ai §17; cat §3.1, §13.3; T68). **Usage:** by mode (Stage 2A's: Trouve-moi ça's `individual_search`, Mes produits' `merchant_product_selection`, the private offer's `merchant_private_offer`; ai §3) and by model (language, embedding, cloud speech), over a period chosen among the API's: requests, tokens in and out, transcription minutes, cache hits, latency (median and P95), errors, policy rejects as counts (their de-identified records are the quality pages', Stage 8: T68), cost; the fake adapter's use labelled, at no cost; aggregates only, never a search, a transcript, a budget or a person (T68). **Recherches sans résultat:** unmet searches by category and normalized product term, with a count and the last date, as FQ94 lets the API show them; a link to the catalog's editor to add an entry (the founder decides; nothing is created from a search). **Catalogue et demande:** cat §13.3's measures beside them, as the API counts them: catalog coverage, selection completion, the submissions' backlog and its oldest, duplicates merged, shops' irrelevant-request reports, denied eligibility attempts | The usage and unmet-demand reads |
| 4 | `web/st2a-studio-vocabulary` | **S02's vocabulary** (ai §17: "Approve local terms, synonyms and ambiguous phrases. E.g., ventilo/frigo; portable must be clarified"): the approved local terms, each standing for a catalog term (a category or an attribute's value, for example) or a phrase to clarify with the catalog terms the buyer chooses between, as the contract shapes them (the index keeps local terms as the catalog's aliases, approved per version, ADR-041; section 7); search and a filter by kind; add, change and retire a term with a reason, each a command (T54: `If-Match` the version read, one key per body and version, doubt kept), refused at its field when it clashes with another term or names an archived entry; each term's history (who, when, why: ai §16.2's audit) | The vocabulary's shape and operations |
| 5 | `web/st2a-studio-indexing` | **S02's index** (ai §17; cat §3.1, §11.2; ADR-048): the indexing jobs by state (pending, running, failed, stale), the oldest pending one's age, indexing's latency (P95, beside ai §17.1's 60 s target), a reindex's progress, superseded versions taken out of retrieval; one failed job with its reason, from the contract's list of reasons in Studio's words (never the provider's own text: T13, T57), and "Relancer" (a command under T54); indexing suspended while inference is stopped (by the budget or a switch), jobs kept; an entry's index status on its page ("Recherche sémantique : à jour", "à indexer", "en échec", "suspendue"), saying that exact and keyword search work meanwhile (cat §3.2) | The indexing reads and the retry |
| 6 | `web/st2a-frames` | **Stage 2A's states from their frames,** for those a slice built from components before the frames came back; a slice that starts after the frames builds from them | None |

Slice 2 comes first: the founder needs the switches, the model in use and the budget before the api lane's first live call on `dev` (T69), and the index holds that call (its slice 7c) until S14's slice is on `dev`. Every web slice is built on the mock from the api lane's contract (its slice 1); on `dev`, each follows the api slice that serves it (`docs/plans/stage-2a.md` section 2): S14's switches and models the api lane's slice 2 (the AI module, its kill switches, the budget and its cut-off); S02's index (slice 5 here) its slice 3 (hybrid retrieval); S13 (slice 3), the budget's alert on S01 and S02's vocabulary (slice 4) its slice 6 (Studio's AI operations). So slice 5 may go before slices 3 and 4 when the api lane's slice 3 lands first.

What each slice shares:

- **Reading:** every page reads through Studio's server (`src/api.ts` `call`), picks the answer field by field for the browser (T9; `src/<module>.ts` pickers, as `src/intents.ts`), and keeps operators by name only (PR #134). Measures come as the API counts them: Studio adds, divides or infers none (T67: counts are computed by the server).
- **Roles:** the API's authorization module is the guard (T6): a refusal from the API is the page's refusal, never an empty table. Studio's `src/roles.ts` `allows`, from the contract's `studioRoles`, only hides what a role can't do. The plan's expectation, for the contract to decide: admin for everything; finance for cost and the budget; support for unmet searches.
- **Commands:** a switch through S14's existing preview and its key; a vocabulary term and a retried job through `src/command.ts` (`keyFor`, `unansweredAfter`, `answerOf`, `settlesDoubt`): `If-Match` the version read where the contract versions it, one key per body and version, an attempt with no answer kept in doubt, never "Rien n’a été modifié" while one is (PR #143).
- **Time:** periods, thresholds' times, job ages and when inference resumes are the API's, against its `server_time` (T1); "Dernière actualisation" on every page.
- **Money:** AI costs are the provider's, in US dollars, shown as FQ95 says (from whole micro-dollars, never a float; only in Studio; never converted to F CFA nor beside an F CFA amount). Whole F CFA, in the format T48 gives, stays the rule for every amount of the marketplace (T38).
- **Copy:** Studio's words in `strings/studio.json`, vous or neutral, the copy lint on every string (T47); words with no frame are FQ34's default, built from components (T50), and a status's words only in that status (T47: the index's "à indexer", not "En attente", which FQ34 gives another status).

## 4. States snapshotted

Each at 1280 and 390 points, and the main view of each page at 320 points and at 200 % text, as Stage 2 shot them, with axe on each and a keyboard-only pass through each page's actions (T51). Every page also has its loading, unavailable (the API unreachable) and refused-for-the-role states.

- **S01:** the overview with the budget's line (a threshold crossed this month).
- **S14 / IA:** the AI workflows among the switches (all on; one off; all stopped by the budget, which is not a switch); a workflow's preview, off and on, applied, in doubt, stale; turning one on outside `dev` refused, if the contract locks it; Modèles et consignes (live provider; the fake adapter); Budget (under 50 %, past 80 %, reached: inference stopped).
- **S13 / IA:** the overview by mode and model for each period; with only the fake adapter's use (no cost); empty (no use in the period); Recherches sans résultat (some; none); Catalogue et demande.
- **S02 / Vocabulaire:** the list; empty; a search with no result; a new synonym; a new phrase to clarify; a change; a term retired; a clash or an archived entry refused at its field; a version conflict; a send in doubt.
- **S02 / Indexation:** the jobs by state; nothing pending; a failed job and its retry; a retry in doubt; a stale job; suspended while inference is stopped; an entry's status line (up to date, to index, failed, suspended).

This plan adds section 6's twenty states to `design/reference/INVENTORY.md` as `new` rows. Each slice turns its rows to "built from components" (or "built" once its frame is back), with its files and snapshot names, and adds a row for any state it finds on the way.

## 5. Tests

Tests first, from the specs, for each slice:

- **Unit (Vitest):** each picker keeps only its fields (a planted raw query, transcript, budget, phone, buyer reference, provider account id, token and endpoint in the mock's answer never pass: T9, T13, T57, T68); each step's answers (refused, conflict, in doubt, unreachable, stale); the thresholds' and periods' words from the API's values; FQ95's US$ formatting, from micro-dollars, at its edges (0, under a cent, a cent, the budget).
- **Smoke (Playwright, against the mock, after a production build):** every state of section 4, with its words, its links and its refusals by role; a switch's preview, reason and history end to end, off and on; the vocabulary's and the retry's commands with their keys and `If-Match` read from the requests the mock saw; the AI pages' answers checked in Studio's server for the planted sentinels, as `e2e/operator-ids.ts` does for operator ids (no individual search, transcript, budget, buyer or provider secret reaches a page); axe and the keyboard on each page. Times (thresholds crossed, job ages, a period's bounds, when inference resumes) come from the mock's fixed `server_time`, never the machine's clock.
- **On `dev`:** reads by this session where it can (the session can't sign in to Studio, so the founder's signed-in checks, with steps per slice); a switch, a vocabulary change or a retry only with the founder's own yes and a `dev` claim, since the other lanes' flows read them.

## 6. States without a final frame, for Stage 2A's handoff

No Stage 2A state has a frame. The app lane writes Stage 2A's handoff for all three lanes (`docs/DESIGN-HANDOFF.md`, "When to write a handoff"); these are the web lane's states for it, at Studio's desktop size, 1280×800, with 390-point frames where marked. Until they're back, each slice builds from Studio's existing frames and components and marks its states "built from components" (T50).

```
Founder Studio, Stage 2A: AI operations (the web lane's states)

The model is Studio's existing frames: handoff 1's S01 overview (F47); handoff 3's part 3: S14's switches (F36 to F41, with F38's refused activation) and S02's catalog (F16 to F27). Desktop frames 1280×800; the ones marked "and 390" also at 390×844. Vous or neutral wording; the operator's name, never an id.

Content, all synthetic: the models Granite 4.0 H Micro (language), EmbeddingGemma 2 (embedding) and Whisper Large V3 Turbo (cloud speech), on Cloudflare Workers AI; prompt versions such as "individual_search v3"; a month with 1 240 requests, 248 000 tokens in and 49 600 out, 41 transcription minutes, 31 % cache hits, a median of 0,9 s and a P95 of 2,4 s, 6 errors and 2 policy rejects; costs in US dollars, French format ("0,47 $ US"; "moins de 0,01 $ US" for a smaller cost), never converted to F CFA and never beside an F CFA amount; a budget of 25 $ US. Unmet searches by category: Électroménager / "ventilateur sur pied" (7, 16 décembre), Téléphonie / "chargeur rapide" (4, 15 décembre). No individual search, transcript, budget or person on any of these pages: aggregates only.

Where they sit: S13's pages under Marchés (beside Vue d'ensemble and Géographie), S14's under Paramètres (beside Interrupteurs and Accès de l'équipe), S02's under Catalogue. Say if another place reads better.

- S01 / Bureau / budget IA: the overview with one line once the month's AI spending has crossed a threshold (50, 80 or 100 %), leading to the budget.
- S14 / Interrupteurs / IA (and 390): the switches' list with the AI workflows (Trouve-moi ça's guidance, voice transcription, Mes produits' search, the private offer's guidance, catalog indexing) beside the existing features; one workflow off; all stopped by the budget, which is not a switch.
- S14 / Interrupteurs / IA / Aperçu: turning a workflow off: what stays (the manual form, catalog keyword search, every transaction) and what stops, the reason, the confirmation; and turning it back on.
- S14 / IA / Modèles et consignes (and 390): one active model per role (language, embedding, cloud speech), its provider and since when; each mode's prompt and schema versions; read only.
- S14 / IA / Modèles et consignes / Adaptateur de test: the same while dev's test adapter answers: no provider, no cost.
- S14 / IA / Budget (and 390): the month's budget (25 $ US), spent so far, the share used, the 50, 80 and 100 % thresholds with the time each was crossed.
- S14 / IA / Budget atteint: at 100 %: inference stopped, the workflows it stopped, the manual paths still on, and when inference resumes.
- S13 / IA / Vue d'ensemble (and 390): a period chooser (today, 7 days, this month); by mode and by model: requests, tokens, transcription minutes, cache hits, latency (median, P95), errors and policy rejects, cost; the test adapter's use labelled, at no cost.
- S13 / IA / Vue d'ensemble / Vide: no AI use in the period.
- S13 / Recherches sans résultat (and 390): unmet searches by category and normalized product term, with a count and the last date; a way to the catalog editor to add an entry; no search text, no person.
- S13 / Recherches sans résultat / Vide.
- S13 / Catalogue et demande: catalog coverage, selection completion, the submissions' backlog and its oldest, duplicates merged, shops' irrelevant-request reports, denied eligibility attempts, as counts.
- S02 / Vocabulaire (and 390): approved local terms ("ventilo" for ventilateur, "frigo" for réfrigérateur), each standing for a catalog term, or a phrase to clarify ("portable": téléphone or ordinateur) with its choices; search; filter by kind.
- S02 / Vocabulaire / Nouveau terme: the term, its kind, what it stands for or the choices to clarify between, the reason.
- S02 / Vocabulaire / Conflit: a term that clashes with another, or names an archived entry, refused at its field.
- S02 / Vocabulaire / Terme: one term with its history (who, when, why) and "Retirer".
- S02 / Indexation (and 390): jobs by state (pending, running, failed, stale), the oldest pending one's age, indexing's latency, a reindex's progress.
- S02 / Indexation / Échec: one failed job, its reason in plain words, "Relancer".
- S02 / Indexation / Suspendue: indexing stopped while inference is stopped (budget or switch): jobs kept, exact and keyword search unaffected.
- S02 / Entrée / Indexation: an entry's page with its index status line (up to date, to index, failed, suspended) and that exact and keyword search work meanwhile.
```

## 7. Needs from the other lanes

- **api (Stage 2A's contract slice), with working names:**
    - each inference workflow's switch as a `FeatureKey` (MILESTONES: "kill switches as feature switches"), with its default where none is set (the existing features stay closed until opened), its scopes, whether turning it on is refused outside `dev` (FQ59: `prod` needs its own yes) as `PAID_JOINS_LOCKED` is, and the budget's stop as its own state, not a switch; and which workflows the stop and each switch halt (catalog indexing's embeddings included, cat §13.2);
    - `getStudioAiModels`: the active model per role, its provider and since when, each mode's prompt and schema versions, whether the fake adapter answers; no account id, token or endpoint URL (T57);
    - `getStudioAiBudget`: the month, the amount and its currency, what is spent and the share used, each threshold with when it was crossed, the stop at 100 %, what it stopped and when inference resumes; whether a Studio command changes the amount (FQ63 sets it; a change is the founder's); and how the alerts reach the founder (ai §15.3), with the overview's count or flag for S01's line;
    - `getStudioAiUsage(period)`: by mode and model, requests, tokens, transcription minutes, cache hits, latency median and P95, errors, policy rejects, cost; costs as whole micro-dollars so that no float reaches Studio (FQ95), and the periods the API offers;
    - `listStudioUnmetSearches` as FQ94 says (category, a normalized product term with digits and contact patterns removed, a count, the last date; a row only from FQ94's smallest count), and cat §13.3's measures as counts;
    - the vocabulary's shape (what a term may stand for, kept as the catalog's aliases as the index says, ADR-041, and whether a change makes a new catalog version), its list, read, create, change and retire with versions and their history; the indexing jobs' list with latency, one job with a reason from a closed list, `retryStudioIndexingJob`, and an entry's index status in `getStudioCatalogEntry`.
- **app:** Stage 2A's handoff carries section 6's block, and its export comes back to the app lane's thread as before; the frames go into `design/reference/` through the app lane's design PR.

## 8. Needs from the founder

- Nothing to set up for the web lane: the Cloudflare account and its Workers-AI-only token are the api lane's ask (`docs/MILESTONES.md`, Stage 2A).
- FQ94 and FQ95: their defaults stand until you answer.
- Each slice's signed-in check on `dev`, with steps in its PR; a switch, a vocabulary change or a retry on `dev` only with your own yes and a `dev` claim.
- Stage 2A's handoff, pasted into Claude Design when the app lane gives it.

## 9. Risks and open points

- **The contract's shapes aren't known yet.** The slices follow the api lane's contract; a shape that leaves a section 3 item out leaves it out of Studio, listed in the PR and the inventory.
- **The switches' model:** today a feature is closed until a locality's switch opens it. An AI workflow may instead be on unless switched off; slice 2 shows whichever the contract gives, and the preview says plainly what each change stops or restores.
- **The budget's amount:** FQ63 fixes US$25 a month. If the contract offers no change of the amount, Studio shows it read only, and a change goes through the founder's decision and the api lane's configuration.
- **Costs in US dollars:** the provider bills in dollars and FQ63's budget is in dollars, so Studio shows dollars, as FQ95 says, and nowhere near an F CFA amount. No conversion is shown: a rate would be a guess.
- **S13 and the rail:** ux §01 gives S13 no destination of its own; section 2's placement is a proposal for the frames to confirm.
- **Unmet searches and privacy:** a product term comes from a buyer's words, and a count of one can point at a person. FQ94 sets what the API shows and from which count; Studio shows only what the API aggregates, and its smoke tests plant raw text to prove none reaches a page (T68).
- **Out of Stage 2A:** switching a model or a prompt, its evaluation and rollback (ai §17, §19.1's step 8, Stage 8; Gate B's report carries Stage 2A's evaluation, FQ62); the quality pages and the policy events' records (corrections, unresolved categories, policy rejects, regression samples: de-identified, admin only, T68), Stage 8; native recognition's success (ai §17, cat §13.3), with on-device recognition from Stage 5 (ADR-049); bulk import (FQ57), Stage 8; Le Prix du Jour's, Plans d'offre's and Plans d'achat's AI workflows, in their stages.
