# Stage 6: what served a moment goes once it has passed

Cross-lane thread, repairs to what's built. Sources: spec §32 ("limit retention by purpose"), T1, T13, T21, T54, T55, T68;
FQ151. One migration, `0102_records_sweep.sql` (an index and a job's kind); no route, no screen; the contract only says how
long an answer is kept.

## What it does

A new worker job, `records.sweep`, runs each hour and deletes what nothing needs any more:

| What | When it goes | Why it was kept | What it holds |
|---|---|---|---|
| A code sent by SMS, a sign-in's or a payout account's | At its expiry, 10 minutes after it was sent | To check what the person types | The number, or who asked |
| The counters of those codes | An hour after the window's first code, and after the last one | To limit how many are asked for and tried | The number, or the installation |
| The answer kept with a command's key | 30 days after the command (FQ151) | So that a phone that never read it asks again and has the same one (T54) | What its person reads: a request with its budget, for one |
| The same, for a guided session's commands | A day after the command, as long as the session itself (FQ98, T68) | The same | What the session says back |
| The number an invitation to a shop's staff names | 30 days after it was revoked or ended | So that its invitee reads that it's over | The number of somebody who may have no account |

- **Who reads something else once they're gone.** An expired code and one that isn't there are both « CODE_EXPIRED », to
  whoever asked for it; tried by somebody else, a payout account's was « CODE_INVALID », with one wrong try counted, and
  becomes « CODE_EXPIRED ». A window that has passed counts nothing. An invitation that's been over for 30 days answers its
  invitee as it answers anyone else, NOT_FOUND. The job decides nothing (T55).
- **What somebody holds is left** (`SKIP LOCKED`) for the next run, so a sign-in never waits for more than one deletion.
- **A counter is made and locked in one statement** (`code-limits.ts` `lockCounters`), so a run can't delete it between
  the two and leave a code uncounted. The staff script takes the same one.
- **500 of each at most in a run,** listed first (`AS MATERIALIZED`), which is due again at once while there's more. The
  log line is a word, never a number.

## A phone that asks again after the thirty days

A phone that hasn't been used for 30 days has to sign in again, and starts with nothing left to send; Studio's sessions last
12 hours. But a phone in regular use stays signed in, and some of its notes keep the key of a send whose answer was lost, for as
long as nobody opens that page. Sent again after the 30 days, it's a new command. Each has its own guard:

| The note | What stops it from counting twice |
|---|---|
| A request to publish, a product suggested by a buyer (`src/requests/draft.ts`) | The note itself is let go of once it's 7 days old (`KEPT_DAYS`) |
| A Plan d'offre to publish (`src/pro/planDrafts.ts`) | It closes 28 days after it's published at most (`campaign-terms.ts`), so its dates are past and it's refused |
| Products to add (`src/pro/selection.ts`) | A branch has one registration of a product in a condition: the second is « unchanged ». One the shop removed since is registered again, as the page it presses on says |
| A message in a conversation (`src/requests/keptWords.ts`, in memory, as long as the app stays open) | The message keeps its key for good: the same words answer the message already sent, others are refused (`services/api/src/threads.ts` `sendThreadMessage`), even once the conversation is over |
| A shop's creation (`src/pro/kept.ts`) | Espace Pro reads the account's shops first, and opens the one that's there |

A new note that keeps a key on the phone needs a guard of its own, or an age under 30 days. Every other send, a payment, a
place, a reservation, a pickup, a movement of stock, keeps its key in the open page's memory alone. A product proposal whose
answer was lost keeps its own in the app's memory until the app is closed (`src/pro/ProposalsFlow.tsx`): sent again after
30 days in an app never closed, it would be a second proposal, which Studio reads like any other.

**The 30 days must stay longer than a plan may run.** Kept for a week, the answer to a « Publier » that was lost would be
gone while the plan still runs: sent again, it would publish the same plan twice, its stock set aside twice.

## What it leaves

- A session's tokens and Studio's second-factor ones name an account and an installation, no number, with their own hash and
  times. A pickup code stays sealed after it was used or replaced, and nothing reads it.
- An invitation nobody answered, with no end, stays open with its number until its shop revokes it (FQ43).
- `app.read_limit` keeps a line per account and per kind of read, with no trace of what was read. `ai/purge.ts` deletes its
  own in the older way, whose batch can be larger than asked, with nothing taken that wasn't due.
- What an account's deletion takes with it, and the whole inventory of what's kept, are Stage 8's (`docs/MILESTONES.md`).

## Tests

`tests/src/identity/records-sweep.test.ts`, against Postgres with the fake clock: each limit to the microsecond, the same
answer before and after, a real command answered again until its last microsecond, a limit that holds until its hour has
passed, what's held left alone, whoever waits behind a run counted, batches oldest first, one job at a time and one again
after it died. Each rule was broken on purpose, and a test fails each time. The batch is tried on
a table the database believes small, where the first version took more than it was asked.

The privacy matrix's own request ids are now written with letters no planted value has (`tests/src/random.ts`
`otherLetters`): by chance, one of them could hold a planted name, which reads as a leak.

## The review

A fresh reader of the first version, corrected: a batch could take more than it was asked; a phone in regular use can ask
after 30 days, so each note has its guard above; an invitation's number was kept for ever; a guided session's answers
outlived the session; what the tokens hold was described wrongly.

Another one, who read the rulebook's sentence against the code, corrected: a message sent again after its receipt had gone
answered an error, because the message keeps its key for good; it's now that message's answer, even in a conversation that's
over, and Studio's hiding leaves no copy of it (`tests/src/requests/threads.test.ts`). And a key looked for at the very moment
its old answer goes is reserved on a second try (`command.ts` `reserve`).
