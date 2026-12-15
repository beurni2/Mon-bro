# Stage 2, slice 4 part 2: threads (`api/st2-threads`)

The api lane's slice 4, part 2 (`docs/plans/stage-2-api.md` section 7; `docs/plans/stage-2-offers.md` section 1). Sources: spec §5 ("A conversation attaches to an offer or request with one responding merchant. Only that buyer and authorized staff for that branch can participate. Each message has an author, timestamp and durable delivery ID. Reopen the same thread on retries."), §18, §19 (reported messages, Studio's queue), §21, §26, §32; ux §06 ("Threads name the branch and request"), B09 (ask privately; an unanswered thread), M06, M10; A03, UX02; the contract's six thread operations (`packages/contracts/src/operations/intents.ts` `listIntentThreads` to `reportThreadMessage`; `schemas/intents.ts` `ThreadState` to `LeadThreadOpen`; `schemas/support.ts` `StudioMessageReport`, slice 8's); `docs/TECH-DESIGN.md` sections 6 and 9 (rate limits on thread messages; `seller.offer_holder_lost_eligibility` keeps its thread); T1, T6, T7, T8, T10, T13, T20, T24, T46, T54, T59, T65; FQ48, FQ69, FQ74.

## 1. What this part builds

- Migration 0026: `thread`, `thread_message`, `thread_message_report` (the plan's `message` and `message_report`, named for their thread so Stage 2A's AI messages can't be mistaken for them), and the read limit's third scope.
- The six operations, the projections of `Thread`, `ThreadList`, `ThreadMessage` and `ThreadMessagePage` for the buyer (`self`) and the branch (`lead`), and `thread_id` where the contract already names it: `Lead`, `BranchOffer` and `BuyerOffer` (so every match card).
- Descriptions only in the contract (section 3); no shape changes, so no other lane's typed fixture moves.
- The privacy matrix's six rows, first split into files that run side by side (section 6).

## 2. Migration 0026 (`db/migrations/0026_threads.sql`)

- `app.thread` (`id`, `intent_id`, `branch_id`, `opened_by` `buyer` or `branch`, `created_at`): one per request and branch (unique `intent_id`, `branch_id`; spec §5: the same thread on retries), never changed (a trigger, as `app.keep_offer`). No state is stored: open or read-only is read at each read (T1; section 4).
- `app.thread_message` (`id`, `thread_id`, `author` `buyer` or `branch`, `sent_by` the account, `delivery_id` the command's `Idempotency-Key`, `body` 1 to 1 000 characters, `sent_at` by the server's clock, `hidden_at` for slice 8): unique (`sent_by`, `delivery_id`), the durable delivery id beside the command's receipt (spec §5; T10); an index on (`thread_id`, `sent_at` descending, `id`) for the page. Only `hidden_at` may change, once (slice 8's decision); the rest never (a trigger). `sent_by` is never projected: a message names its side, never a person (FQ48).
- `app.thread_message_report` (`id`, `message_id`, `thread_id`, `reported_by` `buyer` or `branch`, `user_id` the reporting account, `reason` (the contract's `ReportReason`), `note`, `body` the message as reported, `created_at`): the snapshot Studio's S04 reads in slice 8 (`StudioMessageReport`), never the rest of the thread. Never changed.
- `app.read_limit.scope` gains `thread_messages`.
- `app.outbox_event` types gain `thread.opened`, `thread.message_sent` (with the author's side, so Stage 5's push knows whom to tell) and `thread.message_reported`, each with ids only (T46): a body never leaves the tables (T13).
- RLS on each table, as every `app` table (T15). Expansion only (T59).

## 3. The contract (descriptions only)

- `sendThreadMessage`: the limit (section 4) and its order: RATE_LIMITED before anything is looked up, nothing kept, the same key sent again; a key already answered is never limited.
- `listThreadMessages`: staff of the branch without `answer_requests` read it as missing (the contract lists no FORBIDDEN); a cursor that names none of the thread's messages answers INVALID_REQUEST naming `cursor`.
- `openOfferThread`: a request still open that no longer admits the offer's branch also answers STATE_CONFLICT, as the thread would be read-only.
- `reportThreadMessage`: a message of the caller's own side answers FORBIDDEN (it can see it, it can't report it, T7).

## 4. The rules, tested first

- **Who reads a thread (spec §5; T7, T10, T20, T65).** The request's buyer (`intent.own`). A branch's staff holding `answer_requests` there (`branch.capability`), through where the branch stands on the request (`services/api/src/offers.ts` `standing`, moved where both modules share it): an open lead the predicate admits it to now, or a request it offered on (FQ69: `seller.offer_holder_lost_eligibility` keeps its thread). Anyone else NOT_FOUND exactly as a missing thread: a competing branch, another branch of the same merchant, a branch the predicate no longer admits that never offered, and, on the reads that don't name a branch, the branch's staff without `answer_requests`. Asked at every read and write.
- **Open or read-only (`ThreadState`; T1).** Open while the request is active and the predicate admits the branch now; read-only otherwise: the request closed, expired, fulfilled or removed by Studio (FQ74), or no longer admitting the branch (a revision, a paused or unavailable registration, a zone or switch closed). The same for both sides, read at each read, so a branch admitted again finds it open again. Slice 5 decides a reserved request's threads (the reserved offer's branch, the others paused).
- **Opening (`openLeadThread`, `openOfferThread`; T54).** A key; the policy; the request `FOR SHARE`, then the clock (T1), the policy and the predicate again. The lead's: staff naming the branch, the lead open (else STATE_CONFLICT for a branch that offered, NOT_FOUND for one that didn't). The offer's: its request's buyer; an offer above the budget now, or anyone else's, NOT_FOUND (T7, T8), asked before the key and on a replay as `declineOffer` does; the request not open, or no longer admitting the offer's branch, STATE_CONFLICT. Both answer the thread the request and branch have, or open it (`thread.opened`), 201 either way.
- **Sending (`sendThreadMessage`; spec §5; T20, T54).** The account's turn at the `thread_messages` limit first: 60 in ten minutes from the first, in a short transaction of its own before anything is looked up, a key already answered passing (`./read-limits.ts`; the rule promised to the app lane, 14 December). Then one command, the key being the message's delivery id: the buyer leaves `branch_id` out; staff name the thread's branch (another branch NOT_FOUND; the branch's other staff FORBIDDEN). The request `FOR SHARE`, the clock, the policy and where the branch stands again; a read-only thread STATE_CONFLICT; the message, `thread.message_sent`, the receipt. A retried send answers the same message, once. The body isn't refused for what looks like contact details (as a request's text isn't, T14): the other side reports it (`contact_details`), and the app may warn.
- **Reading (`listThreadMessages`, `listIntentThreads`).** The page: the thread with its state, then its messages newest first, then id, `limit` 20 by default, the cursor the last message shown; a message Studio hid reads `hidden` with an empty body (slice 8 hides; this part reads `hidden_at`). The buyer's list: every thread of the request, the newest message first (a thread with none by when it opened), each with its state. No name, phone or account on either side (FQ48).
- **Reporting (`reportThreadMessage`; spec §19).** The thread's other side: the buyer reports a branch's message, the branch's staff (naming it, `answer_requests`) a buyer's; one's own side's FORBIDDEN; a read-only thread can be reported. One command: the snapshot row, `thread.message_reported`, ids only; the same receipt whatever Studio decides; each new key a new report; the author is never told who.
- **`thread_id`.** A lead, a branch's offer and a buyer's offer name the request's thread with that branch once it exists.
- **The locks (T24).** No new row is locked: the request `FOR SHARE` first, as `createOffer` takes it, so a close or an edit and a send are judged one after the other; the thread's unique key and the messages' foreign keys take no lock a command waits on in another order. T24's order is unchanged (ADR-042).

## 5. Tests first (`tests/src/requests/threads.test.ts`)

- Each operation as the buyer, the branch's clerk, manager and owner, a cashier and finance (FORBIDDEN where the branch is named, NOT_FOUND where it isn't), another branch's staff, the other buyer and a guest.
- Open, read-only by close, expiry, a revision that no longer admits the branch (the holder reads it, a branch without an offer doesn't), a registration paused and resumed; Studio's removal (the state set directly, as slice 8 will).
- Opening twice answers one thread; two opens at once make one (real connections). A send replayed with its key answers the same message; the same key with another body 409; a key from another account is its own.
- The limit: the 61st send in ten minutes RATE_LIMITED with `retry_after_seconds`, nothing written; a replay of an answered key passes; the window passes with the fake clock.
- The page's order and cursor; a hidden message's empty body; `thread_id` on the lead and both offers.
- The race: a close waiting on a send's request lock, and a send waiting on a close's, each judged after the other (`pg_blocking_pids`).
- DB: `tests/src/db/threads.test.ts` for the checks and the triggers; `upload_in_use` is untouched.

## 6. The privacy matrix

- **The split first.** The suite ran 650 s locally (442 s in `ci`) against its one test's 15-minute limit, and each slice adds rows. Its rows run in files side by side, each planting its own world, in contiguous groups where each group's rows plant their own objects, every file checking coverage against the whole matrix and scanning its own logs. Each world draws its sign-in numbers from its own part of the synthetic range, so two worlds never take the same number. No row, state, role or check is dropped (T58): the files together run every cell the single file ran.
- **The world.** Threads with messages on `read` (the place's branch, and `seller.stock_unknown`'s), on `other` (the rival's), on `revised` (the holder's, read-only), and one on a closed request, which the place's branch opened from its lead; a hidden message. Each body is a sentinel for the request's buyer and that branch's role alone; the hidden one's for no one. As built, the second thread on `read` is `seller.stock_unknown`'s, not the rival's, as first planned: the rival's only offer there is above the budget, and whether such a shop's thread reaches the buyer was an open question (FQ84, raised at the fresh review). FQ84's default (listed and read like any other, the offer never named) is proven by the route test "lets a shop whose only offer is above the budget open its lead's thread, which the buyer reads, never the offer".
- **The rows.** The six operations, each state with every role: the buyer's own thread, a competitor's, the holder's read-only one, a closed request's, above budget (the offer's thread), a message of each side to report.

## 7. For the other lanes

- **App** (B09, M06, M10): the six operations on `dev` once this merges; `thread_id` on leads and offers; a send's RATE_LIMITED reused with the same key; a read-only thread's STATE_CONFLICT; a hidden message's empty body.
- **Web** (slice 8's S04 / Messages signalés): the snapshot table this part writes.

## 8. Order of commits

1. This plan, the journal recording PR #156's merge and runs, and the privacy suite's split.
2. Migration 0026, the contract's descriptions, the six operations and `thread_id`, their tests, the matrix's rows, the journal.
3. The reviews' fixes; the PR's number.
