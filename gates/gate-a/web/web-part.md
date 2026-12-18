# Gate A: the web lane's part

`main` at `8ef9130` (PR #194), 18 December 2026 at 02:40 UTC; `main` has since moved only for the app lane (`67dc866`, PR #193). Written by the web lane (thread "Run Stage 2 web lane"). It covers `docs/MILESTONES.md`'s Stage 2 web lines: "Studio's buyer support (S04) and request moderation (S05); the public storefront (W03)" and "S02's catalog editor, photo library with rights, proposals queue with "needs information" and consent, and the mobile card preview (cat §3)". Every one of those slices has merged, the last as PR #194 (`8ef9130`). One last web slice, Stage 1's states redrawn in handoff 3, merged after this part was written, as PR #199 (`2b10dc0`, section 7).

## In short

- **Built and merged:** Founder Studio's catalog v2 (S02), its photo library with rights, the shops' proposals and buyers' suggestions with consent and "needs information", buyer support (S04: accounts, cases, reported reviews, reported messages), request moderation (S05), and the public storefront W03 on the site. 27 pull requests, each approved by you at its head (section 1).
- **Nothing private reaches the browser.** Studio picks every answer field by field before a page gets it; no Studio type has a budget field; a number's digits travel only in form bodies; private photos open only through short-lived links signed for the operator; operators appear by name alone. The browser tests fail if a planted id or buyer detail reaches a page, its data or a form's answer (section 2).
- **Each Studio write happens once.** One key per body, kept while a send got no answer, and never "nothing was changed" after a send that may have gone through (section 3).
- **The tests pass** on `main` at `8ef9130`: Studio's 970 unit tests and 369 browser tests, the site's 58 and 16; `ci` green. One new S05 browser test flaked on CI's runners; its one-file fix is PR #197 (section 4).
- **On `dev`,** at `8ef9130`: each of Studio's 41 pages, asked without signing in, sends the visitor to sign-in; W03's three sample storefronts answer with no internal id in their page; an unknown or malformed storefront address answers the site's one "Page introuvable", the same bytes whatever was typed (section 5).
- **Not shown here (section 7):** Studio's Stage 2 pages signed in on `dev`. This session can't sign in to Studio, so those are your checks, with steps in section 6. A decision on `dev` that can't be undone waits for your yes.

## Words used here

- **Studio's server and the browser.** Studio is a Next.js app: its server calls the API with the operator's session, then sends the browser a page and the data React needs to draw it (its "payload"). Forms post to the server ("server actions"), which answers the browser. What matters for privacy is what crosses to the browser: the page, its payload and each form's answer.
- **Picking.** For each answer, a function on Studio's server copies the fields the page shows, checks each one, and refuses an answer it can't read rather than show part of it. Anything else stays on the server (T9).
- **The mock.** The contract's examples, served by Prism, so every state can be shown without `dev`. Studio's browser tests run against it; the fixtures are checked against the contract (`apps/studio/e2e/geography.spec.ts`).
- **In doubt.** A write sent with no answer back (a timeout, a cut connection). It may or may not have happened; the same key sent again tells.

## 1. What was built, and where to see it

Each row: the screen family, what an operator or visitor can do, the PRs (merge commit), and the handoff 3 frames it follows. Every PR has its screenshots on `evidence` under `web/<branch>/<sha>/web/`.

| Screen | What it does | PRs | Frames |
|---|---|---|---|
| S02 / Catalogue | The catalog's list and an entry; the checks before publishing; the mobile card preview; publishing a version; discarding a draft; a family's and a variant's editors; a new entry; archiving with what it stops and keeps | #93 `fee1899`, #97 `e15aab7`, #99 `655721a`, #127 `81aee07` | F16 to F22 |
| S02 / Schémas, Types de boutique | Category schemas in versions; shop types, for navigation only (T65) | #102 `5688907`, #114 `6f6557d` | F23, F24 |
| S02 / Photothèque | An upload to the signed URL the API issues (Studio's only Supabase call, T15); approval with rights, source, alt text and what it shows, or refusal; revocation with a replacement or the placeholder | #123 `c3c7022`, #131 `4f26e5f` | F25 to F27 |
| S02 / Propositions et suggestions | Shops' proposals and buyers' suggestions in one queue; a proposal with its consent and reference photos (never the official image, T71); approve, match, ask for information or reject; the variant prepared in the editor; a buyer's suggestion resolved, asked or rejected, the buyer never named | #136 `b44ffc8`, #138 `912eb75`, #140 `6ff8589`, #142 `e821080` | F28 to F33 |
| S04 / Comptes acheteurs | A search by a number's last digits or a reference, masked; an account opened only through a case, with a reason; recovery and deletion requests; one's own account refused | #109 `71b3d09`, #186 `be13c08`, #189 `c8bf3b6` | F01 to F06 |
| S04 / Dossiers | Support cases by state and kind; one case, its history, the internal note apart from the buyer's message; take, note, message, resolve | #117 `5a340bb`, #181 `71c323d` | built from components |
| S04 / Avis signalés, Messages signalés | A reported review or message as reported, never the conversation; kept or hidden by an admin with a reason | #120 `b40c393`, #192 `dc655b3` | F07, F08 |
| S05 / Demandes signalées | Reported requests by state and zone; one request without budget or phone, its offers and reports; an admin removes it after a preview of what that ends, or dismisses the reports | #194 `8ef9130` | F09 to F11 |
| S01 / Bureau | The overview's six queues, each linking to its page for the roles that may use it | #179 `d461fb1` | F47 |
| W03 / Boutique (site) | The public storefront: the verified branch, hours, address, photos, reviews from completed purchases (never a buyer's name, FQ44), restricted or closed; any missing one the site's one missing page | #106 `0292352` | F12 to F15 |
| Across Studio | Every form posts before scripts run (#112 `df404b6`); operators by name alone (#134 `65a19e6`); "Rien n'a été modifié" only with nothing in doubt (#143 `f5a5b76`); a throttle adds no doubt (#146 `9e631ac`) | | |

The plan, PR #87 (`8be0e66`), is `docs/plans/stage-2-web.md`. The states no frame draws are built from handoff 3's components, each marked "built from components" in `design/reference/INVENTORY.md`, with handoff blocks in that plan for the next design handoff.

**Screenshots:** the `web` workflow's contact sheets of Studio at [`main/dc655b3/web/`](https://github.com/beurni2/Mon-bro/tree/evidence/main/dc655b3/web) (249 states, 715 screenshots: everything up to PR #192, the last `main` run that published them); S05's at [`web/st2-studio-moderation/a75d8da/web/studio/`](https://github.com/beurni2/Mon-bro/tree/evidence/web/st2-studio-moderation/a75d8da/web/studio), its branch's run, since `8ef9130`'s `web` run failed on the flaky test (section 4); and the site's at [`main/0292352/web/`](https://github.com/beurni2/Mon-bro/tree/evidence/main/0292352/web) (`contact-site-*.jpg`, the site's last change). Each state at 1280, 390 and 320 points, and 390 with 200 % text.

## 2. Nothing private reaches the browser

| Rule | How Studio or the site keeps it | What proves it |
|---|---|---|
| T8, the budget stays with the buyer | No Studio type for a request, offer, case or subject has a budget field; S05's picking stops a budget or phone planted anywhere in an answer | `src/intents.test.ts` "no budget and no phone, anywhere (T8)"; `e2e/moderation.spec.ts` (a planted budget never in the page) |
| T9, projections are whitelists | Each answer picked on Studio's server: `src/intents.ts` (S05), `src/message-reports.ts`, `src/cases.ts`, `src/proposal-pick.ts`, `src/suggestion-pick.ts`, `src/support.ts`, `src/revocation.ts`, and the site's `src/storefront.ts`. S05 sends branches by name only; no branch, offer, upload, decision, zone, merchant or catalog id reaches the browser | Each module's unit tests refuse unknown fields; the browser tests' `nothingUnshown` (S05, messages) and `noBuyer` (proposals, suggestions) read the page, its payload and each form's answer after a full reload |
| T9, operators | `call()` keeps each operator (`assignee`, `by`, `decided_by`, `opened_by`, `published_by`, `saved_by`, `uploaded_by`) by name alone (`src/operators.ts`) | `src/operators.test.ts`; every browser test's run ends with `e2e/operator-ids-check.ts`, which fails on any answer holding an operator's account id |
| T13, phone numbers and the one message | A number's digits go only in a form's body, never the address; accounts show the last two digits the API answers; a reported message shows alone, never its conversation | `src/support.test.ts` "shows the last two digits the API answers and nothing more (T13)"; `src/support-steps.test.ts` "answers the accounts found, masked, and never what was typed (T13)"; `e2e/messages.spec.ts` |
| T14, private photos | A proposal's, a case's or a request's photos open only through the short-lived link the API signs for the operator, in a new tab, never cached; Studio's CSP allows images only from the project's Storage | `src/intents.test.ts` "keeps the buyer's reference photos as https links signed for this operator, and nothing else (T9, T14)"; the CSP read in section 5 |
| T7, T16, the public storefront | The site reads the API from its server with nothing but `Accept`; an unknown, unpublished or malformed id answers the site's one missing page with 404 | `apps/site/e2e/storefront.spec.ts` "W03 / Introuvable: an unknown, an unpublished and a malformed id answer the site's one missing page"; on `dev`, section 5 |
| T65, shop types | Shop types are navigation only; nothing in Studio grants a shop a request | S02 / Types de boutique's words and tests (#114) |

## 3. Each write happens once (T54)

Every Studio write sends an `Idempotency-Key`: one per body (and per version where the API takes `If-Match`), made at the first send and kept while that send has no answer, so the same words sent again can't act twice. Edited words take a new key. A refusal after a send in doubt says the change may have been made, never "Rien n'a été modifié" (#143). A throttle answer (429) comes before the API's transaction, so it adds no doubt (#146). S05's removal goes through a preview whose countdown runs from the API's `expires_at` less its `server_time` (T1); a preview out of date is refused by the API (PREVIEW_STALE) and Studio asks for a new one with the reason kept.

Where it's proven: `src/command.ts` (`keyFor`, `unansweredAfter`, `answerOf`) and each slice's `*-steps.test.ts` ("the key kept and changed, the doubt kept"); in the browser, `e2e/helpers.ts` `refusedInDoubt` and each slice's "no answer, then the same key" test (for S05, `e2e/moderation.spec.ts` "S05 / Demande / retrait peut-être fait: the same words keep their key until the API answers").

## 4. Tests on `main` at `8ef9130`

- **Studio:** 970 unit tests (Vitest) and 369 browser tests (Playwright, against the mock, after a production build), all passed in this session at 02:30 UTC, with PR #197's test fix. The browser tests check their pages with axe (WCAG 2.2 A and AA) in 257 places.
- **One flaky test, fixed in PR #197.** On `main` at `8ef9130`, the `web` workflow ([50202174375](https://github.com/beurni2/Mon-bro/actions/runs/50202174375)) failed twice and `ci` once in S05's new browser tests (`apps/studio/e2e/moderation.spec.ts`): the test read a form's answer from the browser after the page had moved on, and CI's browser had dropped it. Nothing in Studio was wrong. PR #197 reads the answer the way the other specs already do; its `ci` ([50206168292](https://github.com/beurni2/Mon-bro/actions/runs/50206168292)) and `web` ([50206168047](https://github.com/beurni2/Mon-bro/actions/runs/50206168047)) are green. It waits for your card.
- **The site:** 58 unit tests and 16 browser tests, all passed in this session; the site's pages haven't changed since PR #106 (PR #189 touched one of its tests).
- **`ci`** ([50202174399](https://github.com/beurni2/Mon-bro/actions/runs/50202174399)): typecheck, lint, the copy lint, the journal checks and every app's tests, green on its re-run (02:08 UTC).
- **`deploy-dev`** ([50202174400](https://github.com/beurni2/Mon-bro/actions/runs/50202174400)): skipped while `ci` was red, then re-run and green at 02:19 UTC, so `dev` runs this commit.

## 5. On `dev`

Checked from this session at 02:19 UTC on 18 December 2026, once `8ef9130` was on `dev`, with [`scripts/dev-probe.sh`](scripts/dev-probe.sh); its output is [`logs/dev-probe.txt`](logs/dev-probe.txt). It writes nothing and signs in to nothing.

- **Studio, without a session:** each of its 41 page routes (Stage 1's and Stage 2's, ids replaced by a made-up one) answers 303 to `/connexion`; `/connexion` answers 200. None answered otherwise.
- **Studio's headers:** a CSP with a per-request nonce and `strict-dynamic`, images only from the project's Storage (public and signed reads), uploads only to its signed upload path, `frame-ancestors 'none'`; `Cache-Control: private, no-store`; `X-Robots-Tag: noindex, nofollow`; HSTS.
- **W03:** Maison Awa, Boutique Awa and Boutique Fanta (the api lane's sample shops) answer 200, and their pages hold no zone, locality, category, merchant, account or other branch's id. An unknown id, a second unknown id and a malformed one answer 404 with the same body once the nonce and the typed address are set aside. Its CSP allows images only from Storage's object path.

## 6. Your checks on `dev`

Open https://monbro-studio-dev.fly.dev on your phone or computer and sign in as usual. Reading changes nothing; each step marked **final** can't be undone on `dev`, so tell me first and I'll ask the coordinator for the `dev` claim.

1. **S02, Catalogue.** "Catalogue" in the menu, then "Produits": the list of published entries (the Kivora televisions among them). Open one: its versions, its checks and "Aperçu mobile" show the card as the app shows it.
2. **S02, Photothèque.** "Catalogue", then "Photothèque": the photographs by state, each with its rights and source.
3. **S02, Propositions et suggestions (CAT-04's Studio step).** "Catalogue": the queue. Open a shop's proposal: its consent, its reference photos (they open in a new tab), and "Poursuivre la revue". **Final:** approving or matching it, as in the api lane's step 11 (`gates/gate-a/api/api-part.md`, section 5).
4. **S04, Litiges.** "Litiges": "Comptes acheteurs" (search a number's last four digits: only masked accounts), "Dossiers", "Avis signalés", "Messages signalés". **Final:** a decision on a reported review or message.
5. **S05, Demandes et offres.** "Demandes et offres": the reported requests. On `dev` it reads "Aucun dossier à traiter" for now: the API can take a request's report (`reportIntent`), but the app doesn't offer it yet. Once one exists, open it: no budget, the buyer as a masked reference, its offers and reports. **Final:** "Retirer la demande" or "Classer les signalements".
6. **W03, the public storefront.** https://monbro-site-dev.fly.dev/boutique/bq_seed_bQj8SXu-uMWF1zq7uLxaiA on your phone: Maison Awa's page, "Boutique vérifiée", its hours, and the missing-photo state.

Tell me in the web thread what you saw, or "fine".

## 7. What this part doesn't show

- **Studio signed in on `dev`.** This session can't sign in (Studio's sign-in needs your phone and second factor), so section 6's reads are yours. The Stage 1 pages were checked by you on 10 December (S01, S03, S02); no Stage 2 Studio page has been checked signed in on `dev` yet.
- **A real reported request, message or review on `dev`.** None exists yet (the app doesn't report a request yet); the pages are proven against the contract's examples.
- **Photos on a real storefront.** No sample shop on `dev` has one yet; the site allows them only from Storage's object path, tested on the mock.
- **Stage 1's states redrawn in handoff 3** (the web plan's slice 8: S02 / Aperçu périmé, S03 / File, six of S14's), after the tests above. Added at 05:56 UTC on 18 December 2026: merged as [PR #199](https://github.com/beurni2/Mon-bro/pull/199) at 05:31 UTC (`2b10dc0`, at the head you approved, `2056bac`), after PR #197 (`41a4607`, the flaky test's fix). On `main` at `2b10dc0`, `ci` ([50232917095](https://github.com/beurni2/Mon-bro/actions/runs/50232917095)), `web` ([50232917189](https://github.com/beurni2/Mon-bro/actions/runs/50232917189)) and `deploy-dev` ([50232917077](https://github.com/beurni2/Mon-bro/actions/runs/50232917077), done at 05:52 UTC) are green, so `dev` runs it. Its branch's whole Studio suite passed here (370 browser tests, 970 unit). They change how those pages look and read, not what Studio sends the API. `main`'s screenshots: [`main/2b10dc0/web/`](https://github.com/beurni2/Mon-bro/tree/evidence/main/2b10dc0/web).
- **Stage 2A's Studio pages** (AI usage, models, prompts, kill switches): after Gate A, in their own plan.

## Files

- `web-part.md`: this part.
- `scripts/dev-probe.sh`: the probe of section 5, run as `bash dev-probe.sh <repository>/apps/studio`.
- `logs/dev-probe.txt`: its output at 02:19 UTC on 18 December 2026.
