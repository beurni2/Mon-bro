# Stage 2, slice 8: support cases, Studio's S04 and S05 (`api/st2-support`)

The api lane's slice 8 (`docs/plans/stage-2-api.md` section 11). Sources: spec §14 (a pickup problem holds the purchase), §17 (disputes, the case reference, the appeal route), §19 (Studio's support and moderation queues; "support may open and annotate cases"), §20 (reviews kept when hidden), §24 (references), §32 (least privilege, the restricted evidence download, recovery); ux §19, B30, S04, S05; T1, T6, T7, T8, T9, T13, T14, T24, T46, T54; FQ44, FQ47, FQ69, FQ71 to FQ75. Its 25 operations were declared in the contract's part 4 (PR #96, `docs/plans/stage-2-contract.md`, "Part 4's operations") and planned in `services/api/src/routes.ts` (`SLICE_8`). B30 is the app lane's; S04 and S05 are the web lane's (`docs/plans/stage-2-web.md`; S04 Dossiers and the account search built on the mock).

What earlier slices left for this one: the reservation's `on_hold` flag, which holds the lapse (`services/api/src/reservation-lapse.ts`), M16's `on_hold` view (`purchases.ts`) and PURCHASE_ON_HOLD at the counter (`purchases.ts` `redemptionRefusal`); the `case_evidence` upload purpose (migration 0023, `authz/decide.ts` `BUYER_UPLOADS`); the reservation's `resolved` state (0027); a shop's report of a request (0024, `leads.ts` `reportIntent`), of a thread message as a snapshot (0026, `threads.ts` `reportThreadMessage`) and of a review (0030).

## 1. Three PRs

| Part | Branch | What | Migration |
|---|---|---|---|
| 1 | `api/st2-support` (this one) | **The buyer's cases and Studio's case queue:** `createSupportCase`, `listMySupportCases`, `getSupportCase`, `addSupportCaseMessage`, `appealSupportCase`, `listStudioSupportCases`, `getStudioSupportCase`, `updateStudioSupportCase`, `resolveStudioSupportCase`; the hold and its lift (FQ73); `StudioOverview`'s four new queues; ADR-057 | 0032 |
| 2 | `api/st2-accounts` | **S04's accounts:** `searchStudioAccounts`, `createStudioSupportCase`, `openStudioAccount`, `getStudioAccount`, `revokeStudioAccountSessions`, `recordStudioAccountRequest` | 0033 |
| 3 | `api/st2-moderation` | **S05 and the reports:** `listStudioIntentReports`, `getStudioIntent`, `previewStudioIntentRemoval`, `dismissStudioIntentReports`, `removeStudioIntent` (FQ69, FQ74; A14's rest), `listStudioReviewReports`, `getStudioReviewReport`, `decideStudioReviewReport`, `listStudioMessageReports`, `decideStudioMessageReport`; the journal's follow-ups for them (a limit on reports, a hidden message's text purged from its send's receipt, a hidden review's text in the branch's read) | 0034 |

Part 1 comes first because B30 and S04's Dossiers need it and both lanes built on the mock; part 2 needs part 1's cases (an account opens only through one); part 3 is apart, and may split in two (requests; reviews and messages) if its review asks. Each part goes through `CLAUDE.md`'s loop on its own.

## 2. Part 1: the cases (`api/st2-support`)

### 2.1 Migration 0032

- **The account's reference** (`app.app_user.reference`): random, in the purchase's alphabet (no 0, O, 1 or I), unique, drawn for every existing account by the migration and for every new one at sign-in; it names nothing else and is never a secret (the contract's `StudioCaseAccount.reference`; build spec §24). Part 2 searches by it.
- **`app.support_case`:** its id and reference (random, unique, as the purchase's), its account, who opened it (`buyer`, or `studio` with the operator, for part 2's `createStudioSupportCase`), its kind (the contract's five; `account_recovery` only when Studio opened it), its subject (a reservation, a purchase or a request, by id, of the account's own), the statement, its state (`open`, `in_review`, `resolved`, `appealed`), its assignee, the reservation it holds and the time that was left on that reservation when the hold began (FQ73), its resolution (outcome, the buyer's words, the internal reason, who, when, the new deadline) and its appeal (the buyer's words and time; the answer, its internal reason, who, when), a version, opened and updated times. Checks: a subject that goes with the kind (the contract's `SupportCaseCreate`); a resolution exactly when resolved or appealed; an appeal only after a resolution; at most one case not resolved (open, in review or appealed) per subject, a reservation's pickup problem apart: one holds it at a time, beside a case of another kind or a pickup problem under appeal (FQ90; partial unique indexes, the command's lock deciding first); `hold_lifted` and `reservation_cancelled` only for a case that held a reservation, `closed` only for one that didn't. No delete, no truncate; a trigger keeps its account, kind, subject, statement and reference.
- **`app.support_case_event`:** the case's history, one row per step (the contract's `StudioSupportEventKind`), with its time, its text, how many photos it added and the operator who acted (none for the buyer's own). Kept: no update, no delete. The buyer's projection reads only the buyer's eight kinds, never the operator (T9).
- **`app.support_case_photo`:** a step's evidence, each the buyer's own ready `case_evidence` upload, attached to one case once (unique upload), in order; `app.upload_in_use` counts it, so FQ40's retention never discards one.
- **The reservation's hold:** `app.check_reservation_whole` replaced, so a reservation reads `resolved` only released once with its code voided and its request no longer reserved, `on_hold` only while `reserved`, and `on_hold` exactly while a case not resolved holds it.
- **Outbox events,** ids only (T46): `support_case.opened`, `.updated` (a step the buyer reads), `.resolved`, `.appealed`; `reservation.held`, `reservation.hold_lifted`, and `reservation.resolved` for `reservation_cancelled` (its release, as a cancellation's).

### 2.2 The rules, tested first

- **A case names a subject of its buyer's own, or none** (T7): another's reservation, purchase, request or upload answers NOT_FOUND naming it, exactly as a missing one, before anything else; then INVALID_REQUEST for a kind and subject that don't go together; then MEDIA_NOT_READY; then STATE_CONFLICT (a pickup problem on a reservation not reserved now, by the server's clock after the locks, T1; a purchase problem on a purchase not handed over; a subject with a case not resolved).
- **A pickup problem holds the purchase** (spec §14, §17): in the same command, the reservation reads `on_hold`, its request stays reserved with no end (`reserved_until` infinity), the lapse waits (the job finds it held), the counter answers PURCHASE_ON_HOLD, and M16 shows it under `on_hold` without the case's content. The time left (`deadline − now`) is kept for the lift.
- **The buyer cancels a held reservation:** the hold ends with it (released once, as any cancellation), the case goes on and resolves `closed` (the contract's reading).
- **Resolving a held case** (admin's, FQ71), under its lock and the reservation's: `hold_lifted` gives the deadline `now + max(time left, FQ47's window)` (FQ73's default) and queues the lapse again for it; `reservation_cancelled` releases the units once through the ledger (T22), voids the code, ends the request's reserved state as a cancellation does, and the reservation reads `resolved` and its purchase `cancelled`; `closed` only for a case that holds nothing (INVALID_REQUEST naming `outcome` otherwise). The money reads 0 online and 0 to refund, and the counter's payment as it was (T44).
- **Steps by state** (the contract's readings): take on `open` (then `in_review`) or `appealed` (stays, assigned); a note in any state; a message to the buyer while not resolved; a resolution on `open` or `in_review`; an appeal's answer on `appealed` (the resolution stands, FQ72). Anything else STATE_CONFLICT; a stale `If-Match` VERSION_CONFLICT.
- **The buyer adds** a text, photos or both while not resolved; **appeals** once, on a resolved case, which reads `appealed` until an admin answers, then `resolved` again with the answer.
- **What each reads** (T9, T13, T14): the buyer, their own cases, never one Studio opened (NOT_FOUND, T7), with the eight buyer steps and no operator, no internal note or reason; Studio's support and admin, every case, the account masked (its reference and the number's last two digits), the subject's states and amounts but never the code or a budget (T8, T13), every step with its operator, evidence through URLs signed for that operator after the check, each read audited (spec §32); finance FORBIDDEN before any lookup (spec §32's least privilege; the contract names no finance role here).
- **Studio's queue** (S04): holds first, then the oldest open, then id; filters by state and kind; empty with no filter "Aucun dossier à traiter".
- **`StudioOverview`** gains `support_cases` (cases not resolved), `intent_reports`, `review_reports` and `message_reports` (reports not decided; none is decided before part 3). The contract's `StudioQueue.queue` enum gains the four in this PR's first commit, the web lane's ask.

### 2.3 Locks (ADR-057, proposed)

After the receipt, the shared advisory locks and the grants, a command that locks a case takes it first, before T24's campaign; then, as ADR-042 orders them, the request, the stock line, the reservation, the purchase and the credential. `resolveStudioSupportCase` with `reservation_cancelled` takes all of them; `hold_lifted` the case, the request and the reservation; `createSupportCase` with a pickup problem the request and the reservation (the case is new), and the reservation's lock serializes two cases on one subject before the unique index has to. No command takes a case after a reservation: a cancellation, the counter and the lapse read the hold on the reservation, never the case. Races tested on real connections: two pickup problems on one reservation; a hold racing the lapse at the deadline; a hold racing the handover; a resolution racing the buyer's cancellation; a take racing a resolution.

### 2.4 Privacy matrix and scanner

Every new route as `guest`, `buyer.owner`, `buyer.other`, a branch's staff, `studio.support`, `studio.finance`, `studio.admin`; a case open, in review, resolved, appealed, held and not, and one Studio opened (planted). Sentinels: an internal note and an internal reason never in a buyer's answer or an outbox event; a budget, a pickup code and a whole number never in a Studio answer; another buyer's case id answers like a missing one.

### 2.5 Not in part 1

The account search and access (part 2): until then a Studio-opened case exists only as planted in tests. A merchant's view of a case: none in Stage 2 (the contract gives the branch only `on_hold`). A limit on how many cases a buyer opens: none, as the spec names none; noted for before `prod` with the other per-caller limits.

## 3. Part 2: S04's accounts (`api/st2-accounts`)

Part 1 merged as PR #180 (`220eeab`). Part 2 builds the contract's six account operations (`packages/contracts/src/operations/support.ts`), for Studio's support and admin, finance FORBIDDEN before anything is looked up (spec §32's least privilege); S04 / Recherche masquée, Motif d'accès, Compte and Récupération ou suppression are the web lane's, built on the mock.

### 3.1 Migration 0033

- **`app.account_access`:** an access to an account (T13: "open more only through a case with a recorded reason"): its id, the account, the case it's for, the operator, the reason, opened at, and `expires_at`, exactly an hour later. Checks: the case is the account's and isn't resolved when it's opened (a trigger, beside the command's check under the case's lock). Kept: no update, no delete.
- **`app.account_action`:** what was done through an access, one row per action, numbered per account (`position`): revoke_sessions (with `sessions_ended`), record_recovery, record_deletion; the reason, the operator, the time, the account's state before and after and its active sessions after. Checks, by trigger: the access is the operator's own, of that account, live at that instant (its hour, its case not resolved); `position` and `state_before` follow the account's last action. A revocation leaves the state; a record changes it to its own, never to the one it has. Kept: no update, no delete.
- **The account's state** (the contract's StudioAccountState) is its last action's `state_after`, or `active` (`app.account_state`): nothing is written to `app.app_user`, so a buyer's own `If-Match` never goes stale on Studio's account.
- **A session revoked by support:** `app.session.revoked_because` gains `support_revocation`.
- **The audit trail** gains `support_case.open`, `account.search` (who and when, with no target: never what, T13), `account.open`, `account.revoke_sessions`, `account.record_recovery`, `account.record_deletion`, and the target `account`.

### 3.2 The rules, tested first

- **The search** (searchStudioAccounts; FQ75's default): four to eight digits match the end of an account's number; a reference matches an account's, or its account's for a case or a purchase (a reservation's is its purchase's). At most 20 accounts, by reference, `more` when there are others; each masked (its reference, the number's last two digits, its cases not resolved, newest first). The digits travel in the POST body only; the API never logs a body, keeps no receipt of a search (it takes no key) and answers `no-store`; the audit row says who and when.
- **A Studio case** (createStudioSupportCase): for an account that exists (a guessed one NOT_FOUND, naming nothing), opened `open` by the operator (`opened_by` studio, the `opened` step with the operator), Studio's alone: no event, nothing in the buyer's list or reads (part 1's rules), counted in the overview.
- **Opening an account** (openStudioAccount): a guessed account NOT_FOUND; a case missing or another account's INVALID_REQUEST naming `case_id`; a resolved case STATE_CONFLICT; else the access for an hour from the server's clock (T1), the `account_action` step on the case with the reason and the operator, and the audit row, in the transaction that answers.
- **An access ends** at its hour, or as soon as its case is resolved (ADR-058): then reading it, or acting through it, answers STATE_CONFLICT; another operator's access answers NOT_FOUND, exactly as a guessed one (T7).
- **The account view** (getStudioAccount, and each command's answer): the reference, the last two digits, the state, Mes zones (open ones, as Me lists them), its active app sessions, when it was made, its cases newest first; and `allowed_actions`: revoke_sessions always, record_recovery unless recovery is recorded, record_deletion unless deletion is. Never the whole number, a name, a budget, a code (T8, T13).
- **Revoking** (revokeStudioAccountSessions; spec §32): every app session of the account not revoked ends at once (`support_revocation`); `sessions_ended` counts those that could still be used (a refresh token unspent and unexpired); a Studio session stays `ops`'s (ADR-058). A session opened after it is the number's holder signing in again: the contract's known limit until Stage 8.
- **Recording** (recordStudioAccountRequest): recovery or deletion, STATE_CONFLICT when the account already has that state; nothing else changes in Stage 2.
- Each action: the `account_action` step on the access's case, one version up, and its audit row with the reason. Replays answer the stored answer (T54), to the same operator while they hold a role.

### 3.3 Locks (ADR-058, proposed)

After the receipt: the access's support case `FOR UPDATE` (ADR-057: first), then the account `FOR NO KEY UPDATE` (as the counter's turn takes it before the purchase), then its app sessions `FOR UPDATE` in code-point order; the clock after them (T1). Opening an access takes the case alone; a Studio case is new and takes nothing. Nothing takes a case after an account, nor an account after a session (`refreshSession` and `signOut` take only the session and its tokens). Races tested: a revocation and a refresh on one session; two records on one account through two cases; an action and the case's resolution.

### 3.4 Privacy matrix and scanner

The six routes as every role; the owning buyer's account opened through the `studio` case by support and by admin, each access its operator's own (the other's NOT_FOUND, as a guessed one); an ended access (its hour past); a resolved case (STATE_CONFLICT). Sentinels: the owning buyer's account reference, for Studio's support and admin in the case and account reads; the other buyer's, for nobody; the searched digits, in no answer and no log; the whole number, in nothing.

## 4. Part 3

Its own plan comes in its branch's first commit, after part 2's reviews: the removal preview and PREVIEW_STALE, `ended` for the branches and `removed`/`suspended` for the buyer (FQ69, FQ74), hidden reviews leaving W03, B31 and the averages, hidden messages with an empty body for both sides.
