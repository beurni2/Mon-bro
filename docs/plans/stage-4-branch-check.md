# Studio's check of a shop address by address (`api/st4-branch-check`)

Written on 27 December 2026 by the api thread. The founder's answer to FQ146: an address a shop adds once its file has been sent meets no buyer until Studio has checked that address itself. The founder asked for it before Stage 6, whose plans are published by an address.

## 1. The rule

Sources: spec §2, §18, §19 and §26 (Studio verifies a shop with its addresses, and only a verified one meets buyers); cat §8.1; T6, T55, T65; FQ88, FQ146.

- **A shop's file judges the addresses that were there when it was first sent.** `app.verification.branches_until` keeps that instant, written by the database and never changed. An address made after it has its own check. While the file is still a draft, whatever is added goes with it.
- **An address may meet buyers** (`app.branch_published`) when its shop's file is approved or restricted and the address was judged with it or approved by its own check. This one function decides the public page, and the eligibility predicate asks it (`app.matching_registrations`, T65). So the address gets no request and no question about a price, sends no offer, and no price of it is shown, whichever way it's asked.
- **What its owner may do meanwhile:** products, stock, hours, photos and staff, as before.
- **A reservation already made there** is still collected, refused or cancelled: a sale's own acts never ask the predicate (T65, cat §8.3).

| `check_state` | Meaning | Who moves it |
|---|---|---|
| none | Judged with its shop's file, which isn't sent or says where it stands | nobody |
| `to_send` | Added since, not sent | the owner sends it, complete |
| `submitted` | Waits for Studio | Studio's admin answers |
| `needs_information` | Studio asks for something, and says why | the owner sends it again |
| `approved` | Meets buyers, as its shop's file allows | final |
| `rejected` | Never meets buyers | final |

**Defaults of FQ146, each changed by one line if the founder says otherwise:**
- A refusal is final for that address. The owner may add the address afresh, which starts another check.
- An approval isn't taken back here: S14's suspension of a branch is the remedy, as for a shop's first addresses.
- The zone may be corrected while nobody has judged the address: with a draft file, and from `to_send` or `needs_information`. It answers STATE_CONFLICT otherwise, and once the address has made an offer, an answer or a reservation, since each names its zone to a buyer (T59, T18). Text edited after an approval keeps FQ88's default.
- An answer may be given whatever the shop's file says. Approving an address of a shop Studio has since refused opens nothing, since the file is asked too.

## 2. Migration 0077

- `branches_until`, for the files already sent: the decision that approved or restricted them, as `app.branch_published` read it until now; for a file never approved, its first sending. So the addresses that meet buyers today go on doing so, and the others now wait for a check.
- `app.branch_check` (where each check stands), `app.branch_check_step` (its history, append-only) and `app.branch_check_document` (what was sent with it), each with its own rules in the database: one version at a time, no way back from an answer, nothing deleted.
- `app.branch_check_state`, the rule of section 1 in one place; `app.branch_published` and `app.matching_registrations` ask it.
- The audit's three actions, their target and the event that will tell the shop (`branch_check.decided`).
- It takes the shops' files first and the audit's and the events' tables last, as most commands do. One that writes an event before it reads a file could still wait across it; `migrate` then stops with nothing applied, and is run again.

## 3. The contract

| Operation | Who | What |
|---|---|---|
| `submitBranchCheck` (`POST /v1/branches/{branch_id}/check-submissions`) | The shop's owner | Sends the address with a note and up to ten documents, as the shop's file is sent. It answers VERIFICATION_INCOMPLETE with the items missing, in the names `requested_items` uses |
| `listStudioBranchChecks` (`GET /v1/studio/branch-checks`) | Studio's admin and support | Those waiting, the oldest first; `state` asks for others |
| `getStudioBranchCheck` (`GET /v1/studio/branch-checks/{branch_id}`) | Studio's admin and support | The address with its photos, its shop, the documents' facts, the note, what Studio asked for and the history |
| `decideBranchCheck` (`POST /v1/studio/branch-checks/{branch_id}/decisions`) | Studio's admin | `approve`, `request_information` with its items and a reason, or `reject` with a reason; If-Match, Idempotency-Key; audited. Nothing more is asked of a shop whose own file is refused: STATE_CONFLICT |

Changed: `Branch.check_state` for the shop's people, and beside each address in the list Espace Pro opens with (`getMyPro`), where a refused address and the same one added again have the same name; `Merchant.branch_checks`, the owner's own view of each check, with what Studio asks and why; `updateBranch` takes `zone_id`; `createDocumentReadUrl` opens an address's document, with a reason, as a file's. New answer fields are optional in the contract until the apps read them, and always sent.

**What each reader sees (T9).** The shop's people read `check_state` alone. What Studio asks and why goes to the owner. The note and the documents go to Studio. A buyer, a guest and another shop read none of it: an address that waits looks like any address that doesn't sell the product.

## 4. The locks

The shop, its file, the address, then its check, for the owner's sending, the address's edit and Studio's answer alike; the clock is read after them (T1). Studio's answer holds the address shared before the check: an approval tells the address of the open requests, which names it, and would otherwise wait for an edit that waits for the check. The rest of T24's order is as it was.

## 5. Tests

- `tests/src/pro/branch-checks.test.ts`: each state from the shop's side: what's missing, a sending, a second one refused, one asked again, its documents, the zone, who may send, what each role there reads, the same key twice.
- `tests/src/pro/studio-branch-checks.test.ts`: the queue, the page, each answer, its audit and its event, the versions, two answers at once; the overview's count beside the list, one address approved, one asked again, one refused, one not sent.
- `tests/src/db/branch-check.test.ts`: the database's own rules; `tests/src/db/upgrade.test.ts`: the files sent before, with an address added between the sending and Studio's decision.
- `tests/src/requests/leads.test.ts`: before the approval, the request missing from the list and answered by its id, to a report, a question and an offer exactly as one that isn't there; after it, told once; and an approval and the owner's edit at the same time.
- `tests/src/counter/price-reservations.test.ts`: the zone kept once an answer, an offer or a reservation names it.
- `tests/src/authz/eligibility.test.ts`, `authz/prices.test.ts`, `requests/price-inquiries.test.ts`, `requests/daily-prices.test.ts`, `requests/favourites.test.ts`, `counter/storefront.test.ts`: the same address before and after its approval, at each surface.
- `tests/src/counter/purchases.test.ts`: what was reserved at an address that now needs its own check is still handed over.
- The privacy matrix: the four operations for every role, and an address's document.

## 6. For the other lanes

- **App:** the zone's choice in the address's page when Studio asks for `branch_zone`, sent with `updateBranch`; then a page for the owner by `check_state` and `branch_checks`, which sends with `submitBranchCheck`. Until then an address added later shows in Espace Pro as before, and waits.
- **Web:** Studio's queue and its page on the three operations of section 3. The overview's count of addresses waiting (`StudioQueue`) came after it: its closed list of queues is typed in Studio, so Studio learned the word `branch_checks` first (PR #449), then the contract's next change added it (`api/st6-overview-checks`). What's left to Studio: the word it added to its own type (`apps/studio/src/work.ts` `QueueName`) isn't needed any more, and its test pages' overview has six queues of seven (`apps/studio/e2e/fixtures.ts`).
- **Stage 6:** a Plan d'offre is published by an address that `app.branch_published` accepts.
