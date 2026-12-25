# Stage 4, api slice 8a: the account a shop is paid on

Branch `api/st4-payout-account`, migration 0065. It builds M18's « Compte de versement »: an owner gives the account, the partner checks whose it is, and payouts wait until then and 72 hours at least (FQ129). No money moves: payouts are slice 8b.

Sources: spec §12, §16, §18, §19, §32; ux M18, S03; T1, T6, T7, T9, T13, T20, T21, T24, T42, T44, T54, T56; ADR-008, ADR-009, ADR-076, ADR-077; FQ129; `stage-4-api.md` section 9; `stage-4-contract.md` section 1; the app's pages, `stage-4-app-payout-account.md`.

## 1. What it gives

| Piece | File |
|---|---|
| Verified names, accounts, the code that changes one | `db/migrations/0065_payout_account.sql` |
| `getPayoutAccount`, `requestPayoutAccountCode`, `changePayoutAccount` | `services/api/src/payout-account.ts` |
| The question to the partner, asked by the worker | `services/api/src/money/account-check.ts` |
| What the partner is asked and answers | `services/api/src/money/partner.ts`, `simulated-partner.ts`, `simulated-adapter.ts` |
| Counting codes and wrong tries, for sign-in and for this | `services/api/src/auth/code-limits.ts` |
| The names Mon Bro verified (S03) | `services/api/src/studio-verification.ts` |
| What holds every sale of a shop | `services/api/src/money/shares.ts` |

## 2. Whose account it is

**Nobody types a name in Espace Pro.** The owner says « Le propriétaire » or « La boutique », and the server gives the partner the name Mon Bro verified. A stolen phone can then only name an account that already belongs to the shop or its owner.

- **The shop's name** is kept when Studio approves or restricts the shop (`app.verified_name`), since the shop may change its business name after. Shops already decided get today's name, at the migration.
- **The owner's name** is typed by an administrator, from the identity document they read: with the approval (`owner_name`), or later (`recordVerifiedOwnerName`), which also corrects one, with its reason. Until then the app offers the shop's name alone.
- **A name is never changed, only followed by another.** An account keeps the one it was given under.
- **A corrected name ends the account that was in the former one.** FQ129 pays an account in the verified name alone, and the partner's yes was about another name. So the account reads `refused` from the correction on, payouts wait, and the owner gives it again, whether or not it's the same number: the whole number is gone once the partner has answered (T13), so nobody can ask again for them. One not asked about yet is never asked about. The rule is one condition on the row (`inVerifiedName`), read wherever the account is; what the partner said stays as it was. The other reading, that a correction counts only for later accounts, would go on paying somebody Mon Bro no longer knows.
- **Who reads them:** Studio's S03. The owner's is a private person's name, so administration alone reads it there; support's answer leaves it out (T9). The history says that a name was recorded, by its step, without the name; one given with the approval has the approval's step and its line of the audit alone. A correction's reason is kept in the audit in the operator's words, which the contract asks them to write without the name.

## 3. The change

1. **`requestPayoutAccountCode`:** six digits to the owner's own sign-in number, once a partner is there to pay the shop. The message is told what the code is for (`CodePurpose`): the provider chosen for FQ11 must say it in the text, so that nobody reads out a code that moves their shop's money, thinking it signs them in. The limits are sign-in's (T21), counted apart: a stolen session can't lock its owner out of signing in, and the reverse.
2. **`changePayoutAccount`:** the network, the number, whose it is, and the code.

**The refusals keep the contract's order:** another role, FORBIDDEN; a shop not verified, STATE_CONFLICT; a network or a holder not offered, INVALID_REQUEST; then the code. So a mistake elsewhere never uses up a try.

**A wrong code counts even though its command is refused.** A refusal rolls its transaction back, and the count with it. So the code is tried first in a short transaction of its own, which commits the count, as the handover's is (`attemptTurn`); then the command checks it again under its own locks and uses it up. A key that already has its answer skips the first one, looked for under the counters' lock: a retry never needs another code, even one sent before the first answer came.

**What's kept of the number (T13):** its last two digits; and the whole of it sealed, until the partner has answered or another account takes its place, then erased. The seal's key and the digests' in the request's record are subkeys of `PICKUP_KEY`, each for one use, as the pickup codes' are: a new sign-in key then voids no account being checked, and no secret has to be added. Nothing else holds the number or the code: no log, event, audit line or answer.

**Each change is a new row;** the one before is marked replaced and kept, without its number. It's audited, and has its event for the notifications to come (Stage 5).

**Locks** (ADR-077): the shop's row `FOR KEY SHARE`, its verification `FOR SHARE`, the counters, the code, then the account; the clock after them. A shop has one owner; from two phones at once, their changes take turns on the counters, and one code makes one change. Studio's two commands on a verification take the shop's row first too: a rename holds it while it waits for the verification, and the names they write refer to it.

## 4. The partner's check

- The worker asks (`payout_account.check`), with no transaction open (T24). The question has a reference of ours, drawn before the call, and moves no money: with no answer, the same one is asked again, sooner then later, until there is one (`partner-talk.ts`'s waits).
- `verified` and `refused` are the partner's last word on that account. `pending`, or a code nobody mapped, leaves it `checking`, and it's asked again.
- **Its text isn't kept,** unlike every other answer of the partner's (T56): it may repeat the name or the number. Its reference and its code are.
- An answer about an account replaced meanwhile changes nothing.
- An account checked by one partner counts for that partner alone: the simulated one's never does for a real one (T44).

**The simulated partner** has one network, « Réseau A », and holds nothing of an account. It answers by the number's last two digits, so any other number is accepted:

| Ends in | Answer |
|---|---|
| 99 | Refused: the account isn't in that name |
| 98 | Still being checked, for good |
| 97 | None: the worker asks again |
| 96 | A code nobody mapped |
| Anything else | Verified |

## 5. What waits for it

`account_not_verified` holds each sale whose own time has come unless the shop's account is verified by the payment's partner and its 72 hours are over. Those run from the change, by the server's clock (T1), whatever the partner answered and when. A sale held by nothing then reads `payable`, in Studio's page of its payment.

## 6. Tests

`tests/src/money/payout-account.test.ts`, over the API's routes, the worker and the simulated partner: the change from end to end; each role; a shop not verified, restricted, refused; both holders; a name corrected before the partner is asked, while it is, and after its yes; each refusal in its order; five wrong codes, then another code; a code from another owner, shop or installation, expired, replaced, used; a sign-in code in its place and the reverse; a retry with its key, after the code was used and before the first answer; the same code from two phones at once; a name corrected while a change waits; the shop's row before its verification; the number and the code looked for in every table, event, audit line, answer and log; no answer, a late answer after another change or from a worker whose turn is over; another partner's word, which counts for nothing; 72 hours to the millisecond. `tests/src/db/payout-account.test.ts`: what the tables refuse. The partner's suite, for each adapter. S03's commands beside the other verification tests. The privacy matrix and the leak scanner, with the four routes.

## 7. Limits

- The payouts themselves, « Versements » and Studio's S11, with the account's date: slice 8b.
- No push tells the owner of a change they didn't make, nor of an account a corrected name ended: they read it in the app, by its date and its state. Push is Stage 5's.
- **Nobody looks at an account the partner never settles** (`pending` for good, a code nobody mapped): it's asked again for as long as it stands. Slice 8b lists those in Studio's S11, with what holds each payout.
- The shop's verified name can't be corrected: it's the one Studio read when it decided. A mistake there is Studio's to notice before the decision; the owner's name serves meanwhile.
- Expired codes and counters nobody uses stay until the worker's sweep, which comes before `prod` for sign-in's too (`stage-0-identity.md`).
- What a real partner's check says, how long it takes and whether it charges are for its contract (T44): the questions given to the founder ask it.
