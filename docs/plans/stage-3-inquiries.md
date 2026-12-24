# Stage 3, api slice 5: Demander le prix

`api/st3-inquiries`, under `docs/plans/stage-3-api.md` section 8 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md` section 2. Its sources: spec §6, §26, §28; ux §08, §19 (B08, B11, B12, M04, M09); ai §8.2; cat §8.1; T1, T2, T7, T8, T10, T11, T17, T20, T24, T46, T54, T64, T65, T72, T73; FQ25, FQ35, FQ48, FQ110; ADR-045, ADR-071; A07.

It builds the contract's seven operations: `countPriceInquiryShops`, `createPriceInquiry`, `listMyPriceInquiries` and `getPriceInquiry` for the buyer (`services/api/src/price-inquiries.ts`); `listBranchPriceInquiries`, `answerPriceInquiry` and `withdrawPriceAnswer` for a shop (`services/api/src/branch-inquiries.ts`). Two counts come with them: `price_inquiries` on a shop's dashboard, and on Studio's page of a followed pack.

## 1. What each side sees

- **The buyer** asks for one followed pack's price in the zones they name, for 24 hours. They read the answers given to them alone, cheapest first, and apart from these the lowest public price there now (T11).
- **A shop** reads one row for each pack, however many ask (A07): when each asked, and nothing of who, where, or how many shops were asked (T8, T10; FQ48). It answers one buyer at a time, or takes its answer back. Publishing the price for everyone stays `confirmBranchPrices`, another command.
- **Another shop, and any other buyer,** get what a missing question or answer gets (T7).

## 2. Who is asked: the one predicate, for a second feature

`app.eligible` and `app.matching_registrations` take the feature last, `requests` by default. For `daily_prices` they ask for that feature's switch and for `confirm_daily_prices` among the merchant's permitted activities; nothing else differs (T65). The API still running while `0051` applies calls them as before (T59). They're now written in plpgsql, which keeps a plan between calls (section 6).

It's asked when a buyer counts or asks, at each read of a shop's, and again under the locks of an answer. So a shop that pauses the product, or whose zone closes, stops seeing the question at once.

**An answer holds while its shop stands behind it,** as an offer does (cat §5.3): for 24 hours, and only while the predicate still admits the branch to a buyer asking there (`answerStands`). A pause, « indisponible », a suspension or a switch hides it from its buyer, and a resume within the day shows it again; `answered` stays true. A pack Studio stops following can't be asked for any more, but an answer given before still holds for its buyer (the contract's `PriceInquiryState`), though the shop's list no longer shows it.

## 3. The tables (`0051_price_inquiries.sql`)

| Table | Holds |
|---|---|
| `price_inquiry` | A question: its buyer, its pack, when it was asked and when it ends |
| `price_inquiry_zone` | The zones it names, with its end, so a shop's list reads open questions of its zone by one index |
| `price_answer` | What a branch says now to one question: `held` or `withdrawn`, its amount, its version |
| `price_answer_version` | Everything it said, for good, and who said it |
| `price_inquiry_notice` | When a branch was last told that a pack's price is asked |

- The database keeps a question's 24 hours, its terms unchanged once written, one answer per branch and question, each version one after the last, and the history append-only.
- **A pack Studio merged** reads as the one kept (`app.variant_now`), on both sides: its questions and answers stay, with the pack each answer was given for in its history (T64).

## 4. Choices made here

- **Asked again while it's open,** the same question answers, with the zones added and its end unchanged (T17). Only the last question about a pack is listed; an answer to an earlier one shows until its own end. Of a shop's answers for a pack, only its last word counts, so taking one back never uncovers an older one.
- **Refused** while a current public price counts in those zones (ai §8.2: `STATE_CONFLICT`), and when no shop would be asked (`NO_ELIGIBLE_BRANCH`), so the app never says « envoyée » to nobody.
- **Counting and asking share one limit,** 60 in 10 minutes for an account, since both say how many shops there are. A key already answered passes.
- **Telling shops** (spec §6): `price_inquiry.opened` names the branches to tell, each once in 24 hours for a pack, in ids alone. Nothing is sent before Stage 5; a shop that becomes eligible later sees the question in its list, and isn't told.
- **A question that ended stays in the shop's list while the shop's answer to it holds,** so the shop reads what it said and can take it back. It isn't `waiting`, and can't be answered again.
- **A retry of the asking key reads the question as it is now.** The buyer's receipt keeps the question's id alone, so an answer taken back since isn't read again. T54 now names this one exception to "the original answer"; it goes to the founder with the PR.
- **A shop's request with a key used already, or none,** on a question or an answer it may not see gets NOT_FOUND, as with a fresh key (T7).
- **The shop isn't told that two requests are one buyer's** (T8). When it answered both, the buyer reads its last word for the pack, and the earlier answer still reads held for the shop; the contract says so.
- **A merchant with two branches** reads the same request id at each: its staff may know one buyer asked both. A competitor never can.
- **`waiting` counts questions,** not people: a shop's answer to a buyer's earlier question doesn't answer the new one.
- **`reservable` is false** on every answer until slice 6 builds the reservation (the contract's own words).
- **Left for the pilot's readiness:** the count, asked slowly for days, could still say how many shops hold each pack in each zone, never which. A daily ceiling on it is the founder's call, as for `countCatalogRegistrations`.

## 5. Locks (ADR-071)

- **Asking:** the account, which puts one buyer's asks in a line; the geography, shared, so a zone can't close in between; the clock; then the notices, each its branch's and its pack's, in code-point order. T24's list now names them, before the answer. They come after the clock because they depend on what it admits; one told at a later time by another ask is left as it is, so no time goes back.
- **Answering:** the branch's answer; the pack shared; the followed pack shared; the branch's registration, whole, where a colleague's first answer to the same question waits; then the clock. T24's list now names the answer.
- **Taking back:** the answer alone, so a shop that paused the product still can.

## 6. Speed

300 shops in 40 zones, 200 packs, 25 600 questions of which 5 600 are open, 42 000 answers, through the API on this session's Postgres, 40 reads each, at p95 (other suites running beside it): a shop's list 70 ms, its dashboard 45, a buyer's list of 15 packs over 40 zones 54, one question 28, the count of shops 19. The target is 600 (`docs/TECH-DESIGN.md` section 12). The first measure of the shop's list was 8.6 s, for three reasons, each fixed: the predicate was planned again at each call (11 ms, for half a millisecond of work); the planner asked it of every question instead of once a pack; and the plan Postgres keeps read every question ever asked. The first gain is every read's that asks the predicate, Stage 2's too.

## 7. Tests first

- `tests/src/requests/price-inquiries.test.ts`, the buyer's side on a fake clock: the count and the ask agreeing; asked twice, by one key and by two, and by two at once; zones added; each refusal, a price confirmed again as it's asked included; a private answer beside a public price; an answer at its last instant; one taken back over an older one, and one whose shop paused, marked it unavailable or was stopped; a retry after an answer was taken back; a merged pack; one stopped; the list's pages; a question asked of a shop told already.
- `tests/src/pro/branch-inquiries.test.ts`, the shop's: A07 to the letter; the order and the fiftieth asker; each reason the predicate stops admitting, goods registered used alone included; a question that ended while its answer holds; a colleague's answer, before, at once, and as the list is read; an answer at the question's last instant, and after; taken back, then given again; a key used already, or none, on what the shop may not see; a merge racing an answer; Ben and a second shop naming Debby's answer.
- `tests/src/db/price-inquiries.test.ts`: what the tables refuse. `tests/src/authz/eligibility.test.ts`: the second feature's switch and activity.
- **The privacy matrix:** the seven operations for every role. Planted: two buyers' questions, one of them ended, one naming a zone only its buyer chose, one of a pack the shop never registered; answers held, ended, taken back, and from a shop that may no longer show prices; who gave each. Each catalog seller role, one term short of the predicate and otherwise like the shop that answers, lists nothing and answers NOT_FOUND. An amount is allowed only in the shop's three operations and the buyer's two; the part's run checks that the buyer and the shop do read it, and that neither reads the rival's.
