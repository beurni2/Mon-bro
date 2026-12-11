<!-- The founder's Markdown edition of the build specification V1, copied from docs/reference/v1-handoff/specifications/Mon_Bro_Marketplace_Build_Specification_V1.md (SHA-256 971df10a590b6d2549598ec91d4bec01774f0569527226790932932c7212efd0). The only change: the wordmark's image path. Cite it as "spec §12". -->

# Mon Bro

![Mon Bro wordmark](../design/reference/brand/logos/Mon_Bro_Wordmark_Forest.svg)

## Marketplace build specification V1

Burkina Faso · 5 December 2026 · Android, iOS and web

Cherche mieux. Compare les prix. Paie moins, ensemble.

## Contents

- [01 · The release contract](#section-01)
- [02 · Identity, geography and access](#section-02)
- [03 · Buyer navigation and first use](#section-03)
- [04 · Trouve-moi ça and request routing](#section-04)
- [05 · Offers, conversations and matching](#section-05)
- [06 · Le Prix du Jour](#section-06)
- [07 · Buyer-created Plans d’achat](#section-07)
- [08 · Pickup eligibility by participant](#section-08)
- [09 · Shared catalog and stock](#section-09)
- [10 · Designing a campaign](#section-10)
- [11 · Joining, holding a place and paying](#section-11)
- [12 · Closing without repricing](#section-12)
- [13 · Amounts, refunds and buyer outcomes](#section-13)
- [14 · Reservation, payment at pickup and handover](#section-14)
- [15 · Provider integration and evidence](#section-15)
- [16 · Journal, reconciliation and settlement](#section-16)
- [17 · Refunds, disputes and service recovery](#section-17)
- [18 · Espace Pro on the merchant’s phone](#section-18)
- [19 · Founder Studio and operator workflows](#section-19)
- [20 · Alerts, favorites, receipts and savings](#section-20)
- [21 · Sharing, notifications and public web](#section-21)
- [22 · French interface and accessible states](#section-22)
- [23 · Buyer screen and state inventory](#section-23)
- [24 · Merchant, Studio and web inventory](#section-24)
- [25 · System architecture and ownership](#section-25)
- [26 · Data model for commerce](#section-26)
- [27 · Data model for campaign money](#section-27)
- [28 · API contracts for everyday shopping](#section-28)
- [29 · Buying plan data and service contracts](#section-29)
- [30 · API contracts for paid campaigns](#section-30)
- [31 · Asynchronous jobs and consistency](#section-31)
- [32 · Access control, privacy and account recovery](#section-32)
- [33 · Performance, reliability and field operations](#section-33)
- [34 · Build order and pilot rollout](#section-34)
- [35 · Measurement and commercial viability](#section-35)
- [36 · Acceptance tests for local shopping](#section-36)
- [37 · Acceptance tests for buying plans](#section-37)
- [38 · Acceptance tests for money and timing](#section-38)
- [39 · Release evidence and runbook](#section-39)
- [40 · Decisions and coverage review](#section-40)
- [41 · Source notes and handoff index](#section-41)

<a id="section-01"></a>

## 01 · The release contract

**Product**

Mon Bro helps shoppers in Burkina Faso find a product, compare current branch prices and buy together. A buyer can organize demand before any merchant has offered the product. Every priced purchase identifies its physical pickup branch.

### Three reasons to open Mon Bro


| Buyer’s question | Entry point | Successful outcome |
| --- | --- | --- |
| Who has what I need? | Trouve-moi ça | A relevant, private merchant offer leads to a reservation or purchase. |
| What does it cost near me? | Le Prix du Jour | The buyer sees a comparable pack, branch, current price and confirmation time. |
| Can we pay less together? | Les bons plans | Buyers gather around a desired product. Merchants publish tiered Plans d’offre. Each buyer chooses whether to commit through mobile money. |

### What ships together

Build Android and iOS buyer apps with Espace Pro, Founder Studio and public pages for the two plan types and branches. Buyers shop free. Merchants hold inventory and hand goods to buyers. The authorized partner handles customer funds.

### Three kinds of decision

**Product rule** means a behavior specified for the V1 product. **Build default** means a concrete, changeable choice made here so the team can implement and test. **Launch dependency** means named external evidence or a commercial decision is still required. Numeric engineering targets and sample prices are illustrative or proposed unless explicitly identified as rules.

**Product roles.** Trouve-moi ça makes a specific shopping trip easier. Le Prix du Jour gives shoppers a reason to return for fresh local prices. Merchants can recruit buyers for a Plan d’offre. Shoppers can bring others with the same need into a Plan d’achat and attract proposals.

**Brand promise.** Cherche mieux. Compare les prix. Paie moins, ensemble. Trouve ce que tu veux, compare les prix des boutiques et unis ton pouvoir d’achat à celui des autres.

**Official positioning.** Je cherche. — Trouve-moi ça. Je compare. — Le Prix du Jour. J’achète ensemble. — Les bons plans. Merchants can offer excess stock through a tiered Plan d’offre. Standalone Déstockage, Bons plans du jour and La Force du Nombre are outside V1.


<a id="section-02"></a>

## 02 · Identity, geography and access

**Product**

A zone describes where someone is willing to shop. A merchant’s branch determines where an offer can be collected. These two facts drive discovery across the product.

### Guest to account

Guests browse and choose temporary zones. Phone verification → name → city → Mes zones → optional interests. Preserve guest selections and destination on sign-in. Creating or joining a buying plan, publishing an individual request, saving an alert or reserving an item requires a verified account. Partner financial eligibility is checked when entering a paid offering plan.

### Geographic contract


| Action | Zones used | Persistence and exposure |
| --- | --- | --- |
| Create a request | Copy current defaults and add request-specific zones. | Save distinct zone IDs against the request. Merchant sees its eligible branch context. |
| Change Mes zones | Apply to future requests and default browsing. | Existing requests and saved reservation locations keep their snapshots. |
| Expand a published search | Add active zones for this request. | Notify only newly eligible branches. Do not resend to a previously notified branch. |
| Compare prices | Start with defaults. Allow an explicit temporary expansion. | Restore defaults after the browsing session unless the buyer edits Mes zones. |
| Follow a shared campaign | Show actual pickup branch and city, including out-of-zone branches. | Record explicit pickup acceptance for that campaign only. |
| Create or join a Plan d’achat | Creator sets plan coverage. Every member confirms at least one pickup zone within it. | Store acceptance per member and plan. Changing Mes zones affects future defaults. See §8 for branch demand. |

### Operational rules

Model country → locality → zone → physical branch. Smaller towns can use one zone. Enforce one active zone per branch at a time. Keep historical labels and address snapshots on transactions if a boundary changes. Archive a zone for new activity and offer affected users replacement choices. Preserve existing pickup arrangements or open a support case if the branch cannot fulfill them.

Ben uses Gounghin and Pissy. He adds Ouaga 2000 to a television request only. Tomorrow he replaces Pissy in his defaults. The television search still reaches all three original zones. His next search uses the revised defaults. National availability is controlled by explicit locality and feature flags.


<a id="section-03"></a>

## 03 · Buyer navigation and first use

**Product**

The home screen should let a first-time shopper say what they need in one tap. A returning shopper awaiting a refund or collection needs their existing transaction within the same distance.


| Tab | First content and actions | Return behavior |
| --- | --- | --- |
| Accueil | Greeting, Mes zones, search, Trouve-moi ça, Le Prix du Jour and Les bons plans. Follow with Plans d’offre, Plans d’achat and local daily prices. | Route each “Voir tout” to the matching list. Preserve filters and scroll. Surface a pending payment or pickup when actionable. |
| Recherches | Active requests, unread offers, status, alerts and history. | Resume a draft, compare offers or reopen a valid search after a reservation lapses. |
| Bons plans | Two discovery tabs, Plans d’offre and Plans d’achat. Expose Créer un plan d’achat and Mes plans. | Mes plans groups plans the buyer created, joined for interest, or backed financially. Keep paid records accessible through close, refund and pickup. |
| Moi | Reservations, purchases, favorites, savings, receipts, zones, notification settings and support. | One purchase detail links payment, pickup, refund and dispute references. |

### Reference figures for discovery

In Plans d’offre, the fan is 12 000 F at 24/30 confirmed deposits, with 10 000 F at 30. Rice is 12 500 F at 62/75 confirmed payments, targeting 12 000 F. The solar kit is 75 000 F at 18/25, targeting 65 000 F. Daily-price examples compare a different retail channel. All figures are illustrative.

### Journeys used in acceptance

**Finding a television.** Ben’s TV request carries four zones and a private 150 000 F CFA ceiling. Two merchants respond. Ben compares condition, price and warranty, reserves one television, then inspects it before giving the cashier his pickup code. The request closes as fulfilled when the handover succeeds.

**Checking the price of rice.** Debby chooses the exact 25 kg pack. She sees fresh in-stock prices, the time each shop confirmed and the eligible branch. If none qualifies, the same screen offers Demander le prix. A merchant’s private answer can reach Debby even when the public comparison stays empty.

**Joining through WhatsApp.** A guest opens a fan campaign and sees its latest price, maximum, deposit, deadline and pickup zone. After sign-in they explicitly accept pickup and terms. Returning from the payment network opens the existing transaction. Only a server-confirmed place displays “Tu participes !”.

**Organizing demand.** Debby creates a buying plan and receives three merchant proposals. Ben joins without paying. Ben can later choose one proposal, review its maximum and authorize payment. If local supply is sparse, show an empty state or offer explicit zone expansion.


<a id="section-04"></a>

## 04 · Trouve-moi ça and request routing

**Marketplace**

Publishing an ordinary buying intent is free. The output is a structured demand record visible only to eligible merchants and the buyer, with a private budget used by the server.

### Composer and validation

Require category, description, positive total maximum budget in whole F CFA, quantity (default 1), applicable condition and at least one zone. Collect category-specific requirements, warranty and acceptable alternatives explicitly. The proposed label for the ceiling is “Budget total pour cette quantité” and show the computed total on every offer. Allow text, reference photo, screenshot or optional voice input. A buyer reviews extracted fields and can correct or enter them manually.

Save drafts locally, handle denied microphone/camera permissions with a text path, and retry media upload independently. Remove photo location metadata. Show a preview of the description and attachments the merchant will see. Keep the entered budget, phone and private notes outside the merchant projection. Warn before publishing visible text that appears to contain personal contact details.

### Lifecycle


| State or command | Transition and consequence |
| --- | --- |
| Publish | Draft → active. Snapshot requirements, zones and expiry. Seven days is the V1 default. Route once per eligible category/branch pair, deduplicated at branch level. |
| Receive offers | Active remains open. “Offres reçues” is derived from visible responses. Stale responses cannot reserve. |
| Edit or extend | A material product, quantity, condition or specification edit creates a new requirement version. Suspend old offers pending merchant reconfirmation. An extension renews the time window and rechecks eligibility. |
| Reserve / cancel | Active → reserved. Pause new solicitation. On cancellation or expiry, buyer may resume if request remains valid. |
| Fulfill / close / expire | Fulfillment closes acquisition for this request. Closing suppresses new leads. Expiry removes it from merchant queues. Reopen for another unit only on explicit buyer action with fresh dates and stock. |

For a multi-unit request, a campaign can fulfill one unit only. Show it as a partial alternative only when the buyer accepts that scope. A zone expansion adds recipients without invalidating otherwise compatible offers. Lowering the private budget recomputes the buyer’s matches without revealing the change to merchants. Existing reservations keep their agreed snapshot. Route edits through a version check so two devices cannot silently replace each other’s changes.


<a id="section-05"></a>

## 05 · Offers, conversations and matching

**Marketplace**

Each quote belongs to one branch and one request revision. Its price, actual product photos, available quantity, condition, specifications, warranty, branch and expiry form the buyer’s comparison.

### Merchant response

Eligible branch staff receive a category-matched lead in Demandes. Show requested quantity and attributes. Staff select available stock, enter unit price and any mandatory charges, add current photos and confirm validity. The buyer sees a comparable total for the requested quantity. Staff see their own offer status. An above-budget response can be acknowledged privately to the merchant in the same neutral wording as any submission. Suppress it from eligible results to protect the ceiling.

A conversation attaches to an offer or request with one responding merchant. Only that buyer and authorized staff for that branch can participate. Each message has an author, timestamp and durable delivery ID. Reopen the same thread on retries. Offer edits issue a new version and require fresh buyer acceptance before reservation.

### Deterministic eligibility


| Filter | Apply in this order before ranking |
| --- | --- |
| Access and supply | Check viewer access, active merchant and branch, allowed entity type, validity, applicable campaign privileges and usable inventory. |
| Geography and identity | Match the actual branch to the request snapshot. Match exact product or a buyer-authorized alternative clearly labeled “Alternative”. |
| Specifications and money | Match condition, quantity and hard attributes. Compare total fixed cost to private ceiling. Use a campaign’s maximum obligation for eligibility. Require explicit acceptance to view or proceed with a higher maximum as an exception. |
| Presentation | Separate private offers, current retail quotes and merchant offering plans. Show guaranteed fixed price or provisional + maximum + upfront amount. Never sort a hoped-for tier as a guaranteed price. |

Use recency and comparable total as transparent sort options, with a stable ID tie-break. Keep an opportunity identity across alert, request and Home matches to suppress duplicate push messages. Withdraw a match when stock, eligibility, revision or price expires. Recheck all predicates at checkout because search indexes can lag.


<a id="section-06"></a>

## 06 · Le Prix du Jour

**Marketplace**

A buyer selects an exact product and sees the retail prices that participating branches in the selected zones have recently confirmed.

### Catalog and price entry

For packaged goods, key by product, brand where applicable, pack count, net amount and unit. For commodities also require grade, quality and sale unit. Separate a 25 kg bag from five 5 kg bags even if their calculated unit price is identical. Unit-price context is optional and must use the correct unit and quantity. Start with a maintained assortment such as rice, flour, oil, soap and school supplies. Merchants propose missing catalog entries for review.

Espace Pro remembers each branch’s last price. Its checklist shows variant, current or previous amount and availability. “Confirmer mes prix” reconfirms the displayed selection, including unchanged rows, with a server timestamp. Edits, unavailability and corrections take effect immediately. Never silently refresh yesterday’s prices at midnight.

### Read contract


| Situation | Buyer-visible result |
| --- | --- |
| Same variant with fresh, available quotes | Show eligible branch count, comparable price range, branch, zone and confirmation time. Sort by price, then recency, then stable ID. |
| Quote exactly 24 hours old | Exclude it. Active interval is confirmed_at ≤ now < confirmed_at + 24 h. Enforce at read time even when cleanup jobs lag. |
| Quote current but stock unavailable | Exclude from active comparison. Keep the branch’s historical entry for reconfirmation. |
| No current result | “Aucun prix récent dans tes zones.” Offer Demander le prix or explicit zone expansion. |

### Demander le prix

Create a private inquiry subscription per buyer. Coalesce notifications by exact variant, branch and open inquiry window (proposed 24 h). Fan a retail response to eligible subscribers only when the merchant explicitly marks it generally available. A privately negotiated answer belongs solely to the intended buyer. Reuse public confirmation rules before a general response updates Le Prix du Jour. Show an eligible campaign alongside a retail price with separate labels and checkout.


<a id="section-07"></a>

## 07 · Buyer-created Plans d’achat

**Collective purchasing**

A Plan d’achat is a shared description of a product people want. Debby can publish “Smart TV 43 pouces”, a desired unit price of 110 000 F and her chosen shopping zones. A signed-in shopper joins by choosing where they can collect within that plan. Only a separate merchant Plan d’offre can create a financial commitment.

### Lifecycle and ownership


| Event | What happens |
| --- | --- |
| Create and publish | Require product, variant or minimum specifications, desired unit price in XOF, city and coverage snapshot. Show creator display name and what merchants and shoppers will see. Proposed default: the creator counts as the first interested buyer. |
| Join or leave | Save one active membership per buyer and plan with its own accepted pickup zones. Joining expresses interest only. Leaving removes the active membership and future proposal alerts. Neither action changes inventory, a payment attempt or an existing paid participation. |
| Receive proposals | Eligible branches in the plan’s zones can independently publish linked Plans d’offre. Count distinct live proposals. Each carries its own maximum, tiers, upfront model, verified branch, capacity, pickup terms and deadline. |
| Compare and accept | Each buyer chooses a proposal. Show the desired price, actual terms and pickup branch. If the branch is outside the member’s selections, ask them to add that zone for this plan before payment review. The creator cannot accept for the group. |
| Close or moderate | Proposed default: stop new joins and new linked proposals when the creator closes the buying plan. Preserve existing proposals, receipts and financial obligations under their own terms. Cases may restrict an abusive plan or proposal. |

**Worked example.** Forty-seven interested buyers and three merchant proposals yield 47 interests and three proposals. If eight buyers pay and receive places on one proposal, its paid count is eight. A rival proposal gets zero credit for those payments. The buying plan can still show 47 interested while all memberships remain active.

**Scope and privacy.** A posted desired unit price is visible on the buying plan. An individual’s maximum budget for Trouve-moi ça remains private. Proposed default: show the creator’s chosen display name and aggregate interest. Merchants see aggregate counts for each pickup zone. Member names, individual selections and phone numbers stay private. Section 8 shows the branch view and explicit expansion.


<a id="section-08"></a>

## 08 · Pickup eligibility by participant

**Collective purchasing**

In this example Ben creates a separate television plan. His permanent shopping zones are Gounghin, Pissy and Patte d’Oie. He adds Ouaga 2000 when creating his television Plan d’achat. Eligible merchants can respond from any of those four zones. Debby joins and confirms only Pissy and Gounghin. Her membership counts once in the plan and once in each of those two zones.

### Zones acceptées par les participants


| Pickup zone | Interested buyers who accept pickup here |
| --- | --- |
| Gounghin | 38 |
| Pissy | 32 |
| Patte d’Oie | 26 |
| Ouaga 2000 | 19 |

Illustrative snapshot of **47 acheteurs uniques**. A buyer can appear in several rows. An Ouaga 2000 merchant sees 19 prospective buyers for that pickup zone. A merchant with several branches must deduplicate buyers across selected zones before showing a combined total.

### Proposal discovery and expansion

Debby may inspect an attractive proposal in Ouaga 2000. Show its actual branch and ask “Ajouter Ouaga 2000 à ce plan ?”. Confirming adds Ouaga 2000 to this membership and makes that proposal geographically eligible. Backing out preserves both selections. Ben’s plan coverage, either person’s Mes zones, other plans and paid orders retain their own records.

### Service contract and acceptance checks


| Case | Expected result |
| --- | --- |
| Read branch demand | Return unique active members and a distinct buyer count for each plan zone from one consistent snapshot. Include zero for a covered zone with no acceptance. Authorize aggregate access by branch. Keep individual selections private. |
| Confirm or dismiss | Before expansion, Debby can view the Ouaga 2000 proposal. Dismiss leaves 19/47. A confirmed addition yields 20/47. Gounghin, Pissy and Patte d’Oie remain 38, 32 and 26. No stock hold, charge or paid seat is created. |
| Retry or leave | Replaying the same edit still gives 20/47. If Debby then leaves, totals become 46 unique, Gounghin 37, Pissy 31, Patte d’Oie 26 and Ouaga 2000 19. Paid participation follows its own terms. |
| Existing or stale records | Where an existing membership lacks confirmed zone choices, retain the interest and prompt for selection. Count it in zero zone rows until confirmed. Revalidate active zones and branch at checkout. |

<a id="section-09"></a>

## 09 · Shared catalog and stock

**Marketplace**

Stock belongs to a physical branch and variant. Selling the same item through three Mon Bro features must consume units from the same physical inventory.

### Stock ledger

Record on-hand, free stock, exclusive Plan d’offre pools and ordinary reservations drawn from free stock. Track each physical unit exactly once. A Plan d’achat has no inventory pool. A proposed quantity of interested buyers does not reduce the merchant’s stock.


| Operation | Atomic movement |
| --- | --- |
| Receive stock or count inventory | Append a reasoned stock movement and increase free/on-hand together. For shelf sales, decrement free and on-hand. |
| Publish Plan d’offre | Move units from free stock into an exclusive branch/variant pool. Reject insufficient stock. This applies to independent plans and responses to buying plans. |
| Ordinary reservation | Recheck the accepted private offer or reservable daily quote and move free stock to reserved for that branch and variant. |
| Campaign checkout and confirmation | Move one seat available → held → committed within its campaign. Neither step changes total on-hand. |
| Handover / release | Handover decrements on-hand and the appropriate bucket once. A release moves the unit to its active source pool or, if that pool is closed, to free. |

**Worked reconciliation.** With 50 televisions on hand, 30 allocated to a merchant offering plan and five ordinarily reserved, 15 remain free. Of the 30, 24 paid, three held and three available still total 30. A branch can allocate at most 15 additional units. Forty-seven people expressing interest in a buying plan change none of these counts.

### Physical exceptions

If a shop discovers breakage or has sold a protected unit in person, record a discrepancy. Pause affected new allocations, count remaining stock and involve operations for existing promises. Avoid negative available quantities or silent cancellation. Snapshot the affected customers, organize fulfillment or refund under the accepted terms, and retain the correction trail. For sale through another channel, release only unpromised pool stock before posting an external sale. Existing commitments and holds require explicit resolution. Use a consistent database lock order for all operations touching the same pools.


<a id="section-10"></a>

## 10 · Designing a campaign

**Collective purchasing**

A merchant commits stock and a price schedule before collecting money. The buyer must be able to explain the highest price they accepted and the amount they will pay today.

The user-facing name for a merchant campaign is **Plan d’offre**. A branch may originate one directly or attach it to a Plan d’achat as a proposal. Both go through identical controls. In technical contracts, “campaign” denotes a merchant offering plan.

### 10.1 Commercial terms

Capture branch, exact variant and condition, photo, allocated stock, maximum places, minimum for success, ordered tiers, maximum and lowest unit prices, payment model, upfront amount, start/close, cancellation cutoff, pickup window, all fees, refund terms and versioned policy text. Allow one active commitment and one unit per buyer in each offering plan. The merchant selects either deposit or full prepayment for everyone.


| Confirmed buyers | Unit price | Meaning in the fan example |
| --- | --- | --- |
| 1–9 | 15 000 F CFA | Maximum accepted. If minimum is 10, the campaign fails below 10 at close. |
| 10–19 | 13 500 F CFA | First successful band when minimum is 10. |
| 20–29 | 12 000 F CFA | Provisional until the closing decision. |
| 30 | 10 000 F CFA | Lowest possible price. Capacity is 30. |

### 10.2 Validate and publish

Thresholds are unique, positive, increasing and reachable within capacity. Prices are positive whole francs and strictly decrease as thresholds rise. Define a first band at one buyer, require minimum between one and capacity, and allocate at least the capacity. Deposit must be positive and no greater than the lowest tier price. Full prepayment collects the maximum product price. Any fee is a separate disclosed component.

Accept start < close, opening ≤ cancellation cutoff ≤ close, and a pickup period following finalization. Default cancellation cutoff is close, subject to approved terms. Proposed 20–30% deposits are an experiment subject to the hard cap, economics and partner review. Merchant previews the least profitable tier with fees and likely no-shows.

Publish a versioned set of terms. Before checkout activity, staff may replace it and archive the previous terms. After a hold or confirmed payment, material changes require the cancellation and refund workflow.

### 10.3 The campaign experience

Lead with the product photo, branch and condition. Show the provisional price, maximum, target, all tiers and confirmed count together. With 17 of 30 confirmed, the fan is 13 500 F. Three more unlock 12 000 F. “Je participe · 3 000 F” opens deposit review. “Partager pour payer moins” opens the share sheet. The merchant sets the payment model. Screen B16 in the UI/UX specification illustrates this layout.


<a id="section-11"></a>

## 11 · Joining, holding a place and paying

**Collective purchasing**

Campaign detail shows confirmed buyers, capacity, provisional price, next threshold, lowest attainable price, maximum price, upfront amount, pickup branch, deadline and cancellation rules. At zero buyers show the opening maximum and minimum needed. A provisional price can rise when eligible buyers leave.

### Checkout contract

1. Fetch a fresh server quote with edition, branch, terms hash, payment model, product amount, fees, amount due now, maximum later obligation, currency and expiry. For a member arriving through a Plan d’achat, verify that the pickup zone is in their accepted set. Offer an explicit membership edit if needed. A direct public offer outside the shopper’s usual zones requires pickup acceptance for that offer. Record buyer, time, edition and accepted fee/policy versions.

2. After the buyer taps “Payer”, lock campaign capacity, reserve one place for a short TTL and create one payment attempt with a unique provider reference. Enforce one active place per buyer/campaign. A repeated tap reuses the original attempt. Also look up an unresolved attempt for this buyer/campaign across devices before allowing another provider instruction. Start network authorization outside the database transaction with the same reference.

3. The partner obtains authorization. Show only networks with approved capability evidence in configuration. Credentials for the mobile-money account are entered only through the partner’s authorization flow. Returning to Mon Bro displays the attempt’s current server state.

4. Confirm the transaction using authenticated partner evidence. Validate amount, currency, account and reference. Only a valid payment with an eligible place increases the counter. A mismatch is a supportable debit exception even if the seat is released. Issue “Ton acompte est confirmé. Tu participes !” for a deposit, or the equivalent full-payment message.

### Capacity and recovery


| Condition | Screen and server action |
| --- | --- |
| Hold uses last available place | Disable new starts. Show “Toutes les places sont prises pour le moment” while displaying the actual confirmed count. Wait for the announced close. |
| Connection lost or result unknown | “Ton paiement est en cours de vérification. Ne paie pas une deuxième fois.” Reopen the same reference and poll with backoff. |
| Payment failed definitively | Release its hold. Show reason if available. A new attempt is explicit, under the current quote. |
| Expired hold and later success | While open, reassign only if a free eligible place remains, terms still match and the buyer has no other valid place. Otherwise create a full-return obligation. |

A hold TTL of five minutes is a test default. Tune it with observed network delays. A timed-out hold releases capacity but never proves a debit failed. Keep the payment visible until reconciliation determines its terminal outcome.


<a id="section-12"></a>

## 12 · Closing without repricing

**Collective purchasing**

Use database time and a serialized closing operation per campaign. “Full” is a capacity display state and can revert to open. Successful, unsuccessful and canceled are durable outcomes. Fulfillment and settlement continue on their own timelines.

### Proposed cutoff protocol

1. Server time defines the half-open participation window [open, close). At close, reject new attempts and reassignments. Enforce each cancellation cutoff on the server, including any earlier disclosed cutoff. Capture a durable cutoff roster of confirmed places and still-owned holds with an expiry strictly later than the closing instant. Compare times even if the close worker wakes up late. Persist acceptance order for commands at the boundary.

2. Freeze the roster. Show “Vérification des derniers paiements”. Query the partner for unresolved roster holds. Admit a frozen hold only for authenticated success effective before close with matching money and no timely cancellation, earlier reversal or duplicate seat. A payment from a released, unassigned hold cannot displace a roster member.

3. Use a bounded verification window agreed with the partner and disclosed to buyers. Use 10 minutes for the test fixture. At its end, exclude still-unverified attempts and retain a refund obligation if a debit is subsequently found. Provider-effective timestamps and the treatment of unconfirmed debits are launch dependencies.

4. In one transaction persist eligible participant IDs, count N, rules version, outcome, final price and unique close ID. For success set price to the price of the greatest tier threshold ≤ N. For N below minimum record failure and return confirmed upfront product payments. Emit durable work for orders/refunds and pool releases. Replays use the persisted close.

### Timing and exceptional events

A timely buyer cancellation invalidates eligibility immediately, even if refund delivery takes longer. A pre-close reversal known during verification removes the commitment. Evidence received after finalization opens a financial adjustment. A post-close reversal or no-show cannot raise anyone else’s final price. A pre-finalization merchant cancellation releases capacity and triggers full returns. After a successful close, record inability to supply as a fulfillment failure with the applicable return. Retain the successful price snapshot.

Suppose 19 buyers are confirmed and one eligible hold remains unresolved at close. If authenticated evidence proves on-time success during verification, 20 qualify and the price is 12 000 F. Otherwise 19 qualify at 13 500 F. A later debit is handled against its own reference. The pricing decision is immutable.


<a id="section-13"></a>

## 13 · Amounts, refunds and buyer outcomes

**Collective purchasing**

Use integer XOF for every product amount, fee and adjustment. Store product principal separately from buyer fees, merchant fees and any money paid at the counter. The final unit price applies equally to every eligible buyer in a successful campaign.


| Trigger | Product principal treatment | Buyer experience |
| --- | --- | --- |
| Successful deposit | Credit deposit D toward final price P. Balance at pickup = P − D. | Receipt shows P, the credited deposit and remaining amount. |
| Successful full prepayment | Paid maximum M. Return M − P automatically. Balance at pickup is zero. | Show refund due and refund delivery status independently of pickup. |
| Below minimum, merchant cancels, or cannot supply | Return full upfront principal. After a prior partial refund, return only the remaining principal. | Show reason, reference, expected timeline under the agreed policy and support. |
| Buyer cancels before cutoff | Release seat, recompute provisional tier, create full-return obligation. | Confirm cancellation and show refund as pending until provider evidence arrives. |
| No valid seat, late or excess charge | Link debit to its attempt. Return any unmatched confirmed principal. | Make duplicate debit visible even when another attempt obtained a valid place. |
| Mismatch, no-show or disputed handover | Open case, preserve terms, block disputed settlement and record adjudication. | Apply approved no-show and remedy terms. No automatic deposit forfeiture. |

### Worked amounts, excluding fees

At 30 buyers, P = 10 000 F. A 3 000 F deposit leaves 7 000 F at pickup. With full prepayment of 15 000 F, return 5 000 F and collect zero at pickup. If the prepaid merchant subsequently cannot supply, a further 10 000 F is due after the first 5 000 F has been returned. Total principal refunded is 15 000 F.

At 24 buyers, P = 12 000 F. The deposit balance is 9 000 F. The prepayment difference is 3 000 F. At seven buyers with a minimum of ten, return 3 000 F on a deposit or 15 000 F on full prepayment. No accepted purchase or collectible balance survives that failure.

**Fee policy.** Show the fee payer, amount due now, maximum remaining obligation and refund treatment before consent. For a required full return protect the full product principal. Assign processing-charge losses by contract and disclose any permitted fee treatment. Material fee or policy changes require new consent for future participation.


<a id="section-14"></a>

## 14 · Reservation, payment at pickup and handover

**Marketplace**

Private offers and eligible reservable daily prices share one reservation flow. Some daily-price branches may support only visiting the shop. Display “Voir la boutique” when no reservable stock is allocated.

### Buyer and cashier sequence

1. Buyer chooses quantity and variant. Server rechecks offer version, price, branch, zone rules, expiry and stock. Confirm pickup address, deadline and total before reserving. Ordinary reservations require no upfront payment.

2. Within one transaction allocate stock, snapshot disclosures, create reservation and generate one collection credential. Display date, branch opening hours, instructions and “À payer au retrait”. Notify the branch and buyer. If a deadline would fall outside opening hours, offer an eligible pickup window.

3. At the branch the buyer first checks condition and price. Cashier confirms the amount physically received or verifies the relevant electronic balance. Only then does the buyer present the code. The cashier submits it using an authenticated branch session.

4. Server validates the code, branch, expiry, dispute status and purchase state, then records redemption, fulfillment and sale atomically. A receipt distinguishes money collected at the shop from money collected through the partner. The buyer may review the purchase.

### Conflicts


| Situation | Resolution |
| --- | --- |
| Same item reserved concurrently | Transactional stock check admits only available quantity. Return current variant availability to the unsuccessful buyer. |
| Code reused, wrong branch or invalid | Do not complete a sale. Show a neutral error. Allow an authorized cashier to look up their branch’s order without exposing the secret. |
| Phone offline at counter | Keep purchase open. Recover by fetching its current state online. Escalate to staffed support before handing over on an unconfirmed code. |
| Ordinary cancellation or expiry | Release exactly once. A buyer can resume a still-valid request. Communications and receipt history stay linked. |
| Disputed balance or condition | Offer a support action before redemption. Freeze eligible partner settlement and collect evidence. |

The proposed ordinary hold lasts 24 hours. Let the branch configure a suitable pickup window and display it before reservation. Store a keyed digest for verification and a separately encrypted copy for authorized buyer display across devices. Throttle attempts, audit reissues and invalidate the previous code.


<a id="section-15"></a>

## 15 · Provider integration and evidence

**Money operations**

The integration must prove the full journey from debit to conditional merchant settlement. A checkout demo only demonstrates the first leg. Establish feasibility at the beginning of engineering.


| Capability to verify | Evidence to retain before live paid use |
| --- | --- |
| Authorized entity and contracting parties | Current scope in Burkina Faso, named legal parties, funds custodian, duties by event, approved operating and buyer terms. Use the BCEAO references in the source notes. |
| Collection and status | Authenticated confirmation and independent lookup, amount/currency/beneficiary validation, effective timestamp semantics and reference uniqueness. |
| Deposits and prepayments | Partner supports protected receipt and conditional release, campaign duration, collection window and supported payer networks for both models. |
| Refunds and reversals | Full and partial returns to source, duplicate-safe instructions, status query, time commitment, fee treatment, late reversals and escalation contacts. |
| Settlement and reporting | Per-merchant beneficiary verification, fulfillment-conditioned release, freeze for disputed orders, payout status and itemized statements for reconciliation. |
| Eligibility and incidents | Account and age requirements, verification route, outages, complaint ownership, customer contacts and escalation deadlines. |

### Adapter boundaries

Implement create collection, lookup collection, request refund, lookup refund, submit or instruct settlement, lookup settlement, import statement and ingest event. Persist provider, environment, operation key, original reference, provider reference and status mapping. An unknown provider status routes to investigation. Keep raw evidence access-restricted and retain a redacted operational view.

On callback, verify provider authentication per contract, persist a uniquely keyed inbox event and acknowledge only after durable receipt. A worker validates the expected amount/currency/merchant and applies a legal state transition. If events arrive out of order or conflict, query the partner’s authoritative record and preserve both observations. Client callbacks refresh the UI only.

**Decision.** No provider or network is selected here. Before a live campaign, obtain written terms, pass partner sandbox scenarios and verify an authorized, controlled live debit, full refund, partial refund and settlement through the intended route. Record the evidence per payment model and enabled network.


<a id="section-16"></a>

## 16 · Journal, reconciliation and settlement

**Money operations**

Mon Bro needs a money journal that explains what the partner owes buyers and merchants. This is an internal accounting mirror. The partner moves and holds the funds.

### Example journal, one fully prepaid fan


| Evidence or event | Debit | Credit |
| --- | --- | --- |
| Partner confirms 15 000 F | Partner clearing 15 000 | Customer funds pending allocation 15 000 |
| Successful close at 10 000 F | Customer funds pending allocation 15 000 | Buyer refund payable 5 000 + conditional merchant payable 10 000 |
| Partner confirms 5 000 F return | Buyer refund payable 5 000 | Partner clearing 5 000 |
| Handover and dispute conditions satisfied | Conditional merchant payable 10 000 | Merchant eligible for settlement 10 000 |
| Partner confirms settlement | Merchant eligible for settlement 10 000 | Partner clearing 10 000 |

For a deposit, mirror only the partner-held 3 000 F in this journal. Record the 7 000 F received by the branch in the commercial receipt. Keep those funds out of partner settlement. Post fees, reversals and compensating adjustments to separately agreed accounts. Require balanced lines by currency, unique source event and a purchase/attempt reference. If refund or payout evidence is missing, keep the liability open.

### Reconciliation workday

Import the partner statement with checksum and period. Match on provider reference, merchant, currency and amount. Compare collections, reversals, refunds, fees and settlements at line level. Detect internal-only items, provider-only debits, duplicates and mismatches. Reconcile opening balance + incoming − outgoing ± corrections = closing balance per clearing account. Preserve statement, run ID, unmatched items and owner.

Query unresolved attempts continuously with backoff and compare the full statement at least daily as a build default. A suspended merchant or disputed purchase cannot become payable merely because a batch is due. For each batch, calculate eligible partner-held proceeds less contractually agreed fees and holds. Reserve payout lines before submitting to prevent double settlement. Link acknowledgments and evidence to the batch.

A mismatch blocks the affected payout. Finance can attach provider evidence, replay an idempotent transition or post a reasoned adjustment with appropriate approval. Closed records remain immutable. Route gross vs. net settlement and provider-specific chart-of-accounts mapping to the operating accountant before activation.


<a id="section-17"></a>

## 17 · Refunds, disputes and service recovery

**Money operations**

A refund is an obligation before it is a completed transfer. A buyer must be able to see both facts, including when support is waiting on a partner response.

### Refund state and processing

Store requested principal and fees separately, original payment, reason, initiated time, completion evidence, amount confirmed and outstanding amount. Use due → submitted → pending → confirmed, or exception → verified retry/resolution. Compute outstanding from principal actually captured less confirmed returns, verified reversals that returned principal to the payer, and amounts reserved by outstanding refunds. Quarantine any reversal whose economic effect is unclear. Reserve available refundable principal atomically and block overlapping instructions.

If the provider times out, query the original instruction reference. Retry with the same operation key when provider semantics allow it. A failed payment with no debit creates no refund. An unverified debit creates an investigation. If a full-return decision follows a partial return in flight, wait for the first result or reserve only the unallocated remainder. Distinguish “Remboursement en cours” from “Remboursé”.

### Disputes and support


| Case | First action | What closes the case |
| --- | --- | --- |
| Merchant lacks goods or asks more | Freeze affected settlement. Archive accepted terms, product and receipt. Notify merchant and buyer separately. | Fulfilled at accepted terms or approved refund with evidence. Log outcome and merchant action. |
| Buyer reports missing refund | Locate original debit and all refund references. Check partner statement and promised deadline. | Verified receipt or documented partner resolution, buyer notified with a stable case reference. |
| Product defect or mismatch | Capture photos and buyer statement, compare the accepted disclosure, give merchant a reply window. | Reasoned remedy and financial adjustment, plus appeal route. |
| Post-settlement reversal or upheld dispute | Open a recovery case. Record merchant receivable or contracted loss allocation. | Signed adjustment or recovered funds reconciled. Preserve other participants’ final price. |

### Operational limits

Configure response and escalation windows in the signed terms. Surface the promised date to the buyer once available. A branch suspension blocks new sales while preserving receipt access and service for existing buyers. A missed pickup routes to the approved no-show process. Until a lawful policy is agreed, automatic retention of the deposit stays disabled.


<a id="section-18"></a>

## 18 · Espace Pro on the merchant’s phone

**Operations**

A merchant signs in with the same personal identity and switches to an explicitly labeled professional context. Every merchant action displays the active branch. Scope staff actions and metrics to that branch.

### Joining and verification

Collect business name, phone, categories sold, branch photos, city, zone, physical address and hours. Submit identity/branch documentation only as required. Review states are draft, submitted, needs information, approved, restricted and rejected. Publish the specific verification achieved. Campaign eligibility additionally requires partner-approved settlement identity, operational readiness and paid-feature activation. A merchant may run the other authorized activities while campaign checks are pending.


| Tab | Merchant tasks | Important distinction |
| --- | --- | --- |
| Accueil | Urgent pickups, relevant requests, price confirmations, live campaigns, refund exceptions. | Separate pending holds, confirmed buyers and available places. |
| Demandes | Read routed needs, propose private offers, compare own revisions, answer the buyer. | Expose only eligible branches and material product requirements. |
| Offres | Create a Plan d’offre independently or from a Plan d’achat, review stock and confirm retail prices. | For buyer demand, show how many unique members accept pickup in this branch’s zone. Both paths use the same stock and payment rules. |
| Ventes | Verify codes, record balances, view orders, refunds, disputes and settlements by permission. | “Fonds confirmés auprès du prestataire” and “Montant réglé” are distinct. |
| Boutique | Branch storefront, hours, staff, permissions, settlement profile, subscription and support. | A payout beneficiary change requires re-verification and an audit event. |

### Multi-branch operations

Owners invite staff with scoped roles. A sales clerk can quote only for an assigned branch. A cashier can confirm pickups and counter payments. Managers can adjust inventory or publish offers within scope. Finance staff can view authorized settlements. For each action the API resolves actual membership, capability and branch. A context switch on the phone grants no new rights.

The three commercial actions are **Répondre aux recherches**, **Créer un plan d’offre** and **Confirmer mes prix du jour**. The storefront shows verified branch information, active Plans d’offre, fresh prices and verified-purchase reviews. Downgrades preserve existing transactions and support.


<a id="section-19"></a>

## 19 · Founder Studio and operator workflows

**Operations**

The founder’s web console needs working queues before the first real order. Prioritize the cases that affect someone’s money, promised pickup or trust in a price.


| Queue | Operator workflow | Durable result |
| --- | --- | --- |
| Market and catalog | Activate locality/zone, merge duplicate variants with history, review missing products, inspect supply and stale-price coverage. | Versioned geography/catalog change, affected branches and explicit migration plan. |
| Verification and enforcement | Review evidence, request more information, record decision and scope, notify branch, receive appeal. | Actor, reason, timestamps, evidence pointers and permitted activities. |
| Requests, buying plans and prices | Review reported requests, buyer-authored plan descriptions, proposal eligibility and sampled retail prices. | Record decision and preserve historical transactions. |
| Campaigns and stock | Review edition, capacity, count, cutoff roster, close snapshot and fulfillment exceptions. | Suspend starts or issue compensating actions. Finalized price is read-only. |
| Money | Search payment reference, reconcile against statement, see refund age, dispute holds and settlement readiness. | Replayed job or authorized adjustment with reason and reconciliation link. |
| Accounts and support | Handle buyer access, reported messages, deletion requests, reviews and merchant appeals. | Case-linked access and auditable outcomes. Mask sensitive fields by default. |
| Business controls | Manage plans, analytics, notification templates and feature flags by market, merchant and network. | Preview audience/impact, versioned effective time and rollback history. |

### Incident example

The refund queue shows a 5 000 F difference refund past its promised time. Finance opens the purchase, checks the existing provider refund ID and latest statement, and records next contact time. The buyer sees a case reference and an update. A second refund is permitted only after the original instruction’s outcome and remaining obligation are established.

Under the proposed permissions, support may open and annotate cases. Finance operators may reconcile and propose adjustments. Authorized independent approval is required for exceptional manual money release. In a solo-founder pilot, assign that approval to an agreed partner operator or disable exceptional manual release and escalate to the provider. Routine rule-based refunds continue automatically.


<a id="section-20"></a>

## 20 · Alerts, favorites, receipts and savings

**Buyer experience**

These features serve four different buyer intentions. A favorite bookmarks, an alert monitors, a reservation holds stock and a paid participation secures a campaign place.


| Feature | Data and interaction contract |
| --- | --- |
| Mes alertes | Persist exact variant or criteria, condition, target price, quantity, zones, validity, consent and status. Create, snooze, edit, renew or delete under Recherches. Recompute future matches on edit. |
| Favoris | Save an offering plan, buying plan, catalog product or merchant using a unique buyer/object pair. Render current availability or closed state. Saving changes no stock or participation. |
| Mes paiements | Show amount, type, network, reference, dates, state and purchase link. Separate money due from money received. Show deposit, refund and unpaid pickup balance as separate lines. |
| Mes économies | On completed purchases only, store reference amount, dated evidence, equivalent variant/condition, actual cost including buyer fees and calculation version. Reverse or correct when a purchase is refunded. |

### Alert semantics

Evaluate fresh retail quotes and eligible merchant offering plans. For a fixed price at or below target, say “Ton prix cible est atteint”. When only a future campaign tier could meet the target, label it “Prix possible si le palier est atteint”, include the maximum, and require explicit acceptance of any higher obligation. An alert never posts an intent, pays a deposit or reserves a unit. Hold repeated hits for the same opportunity/version and clear stale results on open.

### Worked savings record

An equivalent documented price of 15 000 F, final price 10 000 F and 200 F nonrefunded buyer fee yield 4 800 F realized savings, once collected. The 5 000 F returned from an initial prepayment is the buyer’s money and cannot be counted again as savings. If reference evidence is unavailable, show the actual price paid and leave the purchase out of the savings total. A buyer’s budget is never the baseline.

Review eligibility follows completed verified handover. Allow one review per purchase, a merchant response and a report/appeal path. Keep price compliance, accuracy, availability, service and collection experience separately attributable. Merchant staff cannot delete an unfavorable review.


<a id="section-21"></a>

## 21 · Sharing, notifications and public web

**Buyer experience**

A buyer shares a campaign because another confirmed purchase could reduce the price for everyone. The recipient should see the latest position before deciding whether to join.

### Public entry

Serve mobile-first offering-plan, buying-plan and storefront pages on stable opaque public IDs. A campaign page exposes exact product, branch and pickup location, maximum, provisional and lowest price, upfront payment, fees, confirmed count, capacity, minimum and close time. Add share timestamp to static image cards. Re-fetch the live state when the recipient opens the link. An expired or canceled link still explains the outcome without offering payment.

WhatsApp sharing and printed QR codes should open the same canonical page. Preserve destination through install/sign-in where platform capabilities allow. Otherwise offer a stable web link or re-open instruction. Public pages support discovery; V1 write operations use authenticated app flows. Opening a link never creates a hold. Outside-zone visitors explicitly accept the pickup site before participating.


| Event family | Delivery rule and example |
| --- | --- |
| Intent reply, price inquiry | In-app inbox scoped to buyer and branch. Optional push opens the relevant thread. “Une boutique a répondu à ta recherche.” |
| Buying-plan proposal, alert or plan match | Send once to active members who accepted the branch’s pickup zone and enabled these alerts. Recheck before sending. Other proposals remain visible on demand. |
| Campaign progress | Optional and coalesced. Include provisional label. Refresh the live count before rendering the destination. |
| Payment, refund, result, collection | Persist in transaction history. Trigger on authoritative transitions. Let users control device delivery. Maintain access to critical records in-app. |
| Merchant work | Route relevant requests, pickups and price reminders to assigned branch roles. Bundle nonurgent reminders and drop expired tasks. |

Create one notification intent per recipient + event + purpose, and record delivery attempts independently. Do not include budgets, pickup codes, phone numbers or identity documents in lock-screen notifications or public previews. Links authorize the destination afresh. Pro sharing includes permitted listing cards and branch QR codes with the same public visibility rules.


<a id="section-22"></a>

## 22 · French interface and accessible states

**Experience design**

Use direct French shopping language. Design for a person checking a price on a small Android phone, possibly on a weak connection or at a busy counter.

### Layout and language

Use large tabular numerals for money, clear branch and zone labels and product photographs supplied by the merchant. The Mon Bro app icon uses the yellow B on forest. Use the outlined Mon Bro wordmark on public pages, Studio and brand materials. Espace Pro keeps its merchant label. Use the supplied Mon Bro Brand Guide V1 and vector assets. The palette uses forest #14533C for primary actions, cream #FAF8F2 for page backgrounds, yellow #FFD447 for campaign emphasis, coral #E05C48 for buying-plan interest accents. Validate text/background pairs. Never encode availability by color alone. A recommended starting typeface is a legible sans such as Source Sans 3 with system fallbacks.


| State | French UI copy | Available action |
| --- | --- | --- |
| Maximum vs provisional | “Prix provisoire · 12 000 F” / “Prix maximum accepté · 15 000 F”. | Voir les paliers et les conditions. |
| Deposit before payment | “Acompte aujourd’hui · 3 000 F” / “Jusqu’à 12 000 F au retrait” (15 000 F maximum). | Review fees, terms and branch, then pay. |
| Unknown debit | “Ton paiement est en cours de vérification. Ne paie pas une deuxième fois.” | Vérifier le statut / Obtenir de l’aide. |
| Price expired | “Aucun prix récent dans tes zones.” | Demander le prix / Élargir mes zones. |
| Finalized refund | “5 000 F à rembourser” changes to “5 000 F remboursés” only on confirmation. | Voir le reçu / Suivre le remboursement. |

### Every asynchronous screen

Specify loading skeleton, successful content, first-use empty, filtered empty, offline with last refresh, retryable failure, permission denial and unavailable/deleted resource. A stale catalog can be read offline with a timestamp. Disable actions involving money, stock or authoritative publication until online. Save draft text and retry uploads without losing edits.

Target WCAG 2.2 AA on the web and equivalent mobile interaction quality. Proposed native touch target is at least 48 × 48 logical units. Support font scaling, screen-reader roles, meaningful image descriptions, logical focus, keyboard-only Studio workflows and reduced motion. Test French accents, narrow devices, large text, long branch names and number grouping. Display local dates and times with explicit cutoff dates. Store UTC instants and the Africa/Ouagadougou display zone.


<a id="section-23"></a>

## 23 · Buyer screen and state inventory

**Experience design**

Use these stable IDs when designing frames, splitting mobile tickets or recording pilot defects. A family includes the named states and transitions.


| Family | Required screens | Review point |
| --- | --- | --- |
| B01–B03 · Identity | Welcome/guest, phone/OTP/recovery, name/city/zones/interests. | Guest zones and deep-link destination survive sign-in. |
| B04–B05 · Discovery | Accueil, insufficient supply, global text/photo/voice search and results. | Can publish a request or change zones from an empty result. |
| B06–B09 · Requests | Composer/specs/budget, geography and preview, active/history, offer compare/detail/private thread. | Owner sees budget. Relevant merchants see only the shareable brief. |
| B10–B12 · Daily prices | Catalog/exact variant, comparison/branch, no-price inquiry/private reply. | Surface branch, units, last confirmation and alternative action. |
| B32–B35 · Plans d’achat and Mes plans | Create, join or leave, compare branch proposals, manage created/joined/paid activity. | Check member pickup zones before linked checkout. Show desired price, interest and paid participation separately. |
| B15–B18 · Campaign entry | Bons plans discovery/Mes plans, detail/tiers, checkout/terms/location, provider handoff. | Always show maximum and financial commitment before authorization. |
| B19–B21 · Paid lifecycle | Pending/confirmed/failed, live participation/cancel/share, final success/failure/canceled. | Can recover original attempt and see a final receipt without another debit. |
| B22–B24 · Fulfillment | Reservation/account history, pickup/amount/code/expiry, receipt/review. | Display balance due separately from provider-held principal and refund. |
| B25–B27 · Personal utility | Alerts/editor/matches, favorites, Mes économies with reference evidence. | Explain conditional prices and each documented saving. |
| B28–B30 · Account | Mes paiements/refunds, profile/zones/privacy/settings/delete, support/report/dispute. | Payment support opens with the correct transaction reference. |
| B31 · Merchant profile | Branch, hours, verified details, categories, live opportunities, verified-purchase reviews. | Every actionable price belongs to the branch being viewed. |

Each detail screen needs a closed or inaccessible state on direct link. Each list preserves pagination and filters on return. Push and public links must resolve to the same authorized object as ordinary navigation. Test guest, signed-in owner, buyer without access and suspended-merchant variants.


<a id="section-24"></a>

## 24 · Merchant, Studio and web inventory

**Experience design**

On a phone, a merchant must be able to confirm the price of rice, reserve the last size M or check a buyer’s pickup code while standing at the counter.


| Family | Required screens and states | Primary acceptance |
| --- | --- | --- |
| M01–M03 | Merchant registration, verification status/rework, context/branch switch. | A pending branch can finish its profile and see the next step. |
| M04–M06 | Dashboard, Demandes queue/detail, private offer composer/revision/thread. | Reply from the correct physical branch with actual inventory. |
| M07–M09 | Catalog/proposal, daily price checklist, private vs publishable inquiry response. | Bulk confirm exact rows and clearly select reply audience. |
| M23, M11–M12 | Respond to a buying plan through an inventory-backed offering plan, manage stock and reservations. | Show zone demand beside the unique total. Publishing rechecks branch zone, variant and free stock. |
| M13–M16 | Campaign wizard/preview, live progress/holds, close/results, fulfillment board. | Mandatory fees/terms, minimum and capacity appear before publish. |
| M17–M19 | Counter pickup, finance/refunds/settlements, case and appeal. | Once-only redemption and distinct collection/settlement receipts. |
| M20–M22 | Storefront/branches, staff/invitations, Pro entitlements/billing. | Restrict publishing to funded, eligible scope and finance access to permitted roles. |
| S01–S04 | Studio overview/zone activation, catalog, merchants/verification, buyer/support. | Every privileged action records actor and reason. |
| S05–S08 | Intent/price/buying-plan moderation, campaign/stock inspection, cases, announcements. | Changes to public availability preserve accepted transactions. |
| S09–S12 | Payment lookup, refund exceptions, settlement approval, statement reconciliation. | Trace a debit through the case and statement without editing original evidence. |
| S13–S14 | Subscriptions/analytics, permissions/audit/feature controls. | Suspend new business independently of refunds and fulfillment. |
| W01, W03–W04 | Public offering-plan, buying-plan and branch landing with link preview and QR entry. | Low-data live view, accessible closed states, no private buyer information. |

For Studio, design list → record → evidence → reasoned action → result as one navigable workflow. Make it possible to copy a masked customer reference for support. Confirm irreversible operator actions using plain language that states which financial or customer records will change.


<a id="section-25"></a>

## 25 · System architecture and ownership

**Engineering**

The proposed solo-founder stack uses a single TypeScript codebase with React Native for Android/iOS, Next.js for Studio and public web, a Node API/worker and managed PostgreSQL. Use object storage for photos and documents, a CDN for public derivatives and the platform push services. These are replaceable implementation choices.


| Component | Responsibilities | Authoritative boundary |
| --- | --- | --- |
| Mobile and web clients | Rendering, input validation, local drafts, guest browsing, payment handoff and status recovery. | Hold no payment credentials or authoritative prices, counters or balances. |
| API and domain modules | Identity/roles, geography, catalog, requests, private offers, daily prices, buying plans, merchant offering plans, stock, fulfillment, finance and support. | Validate commands, permissions and version tokens on every mutation. |
| PostgreSQL | Business records, unique constraints, stock and financial journal, editions, outbox, webhook inbox. | Lock competing writes in a defined order. Database time determines cutoffs. |
| Workers | Match and notify, expire holds, close campaigns, reconcile, submit refunds and settlement, derive analytics. | Claim jobs with leases, retry safely, measure lag and surface exceptions. |
| Storage and partners | Separate public assets and private evidence. Integrate OTP, mobile money, statement ingestion and push adapters. | Secrets remain server-side. Financial state changes require verified evidence. |

### A write through the system

A deposit checkout commits the hold, payment attempt and dispatch intent together. A worker uses the stored reference to contact the provider. Another worker consumes the durable provider event, validates it and commits the payment journal, eligible seat and outbox event together. Push, match index and merchant dashboard can catch up asynchronously. A retry returns the original record.

Use one deployable API and a separately scalable worker process. Keep the same transaction boundary for money, allocation and order state. PostgreSQL search with normalized French text, synonyms and catalog attributes is sufficient as a pilot proposal. Benchmark before adding a separate search system. Optional AI extraction has a manual fallback and cannot authorize publication, spend, refunds or stock changes.


<a id="section-26"></a>

## 26 · Data model for commerce

**Engineering**

Use opaque primary keys, foreign keys, UTC instants, version counters and indexed state fields. Scope record access through the authenticated buyer or branch/role. Retain accepted snapshots separately from editable source records.


| Relations | Minimum fields and constraints |
| --- | --- |
| user, buyer_profile, city, zone, buyer_zone | Normalized verified login identifier, display name, locality and active flag. Unique buyer/zone. Zone belongs to one locality. Restrict phone access. |
| merchant, branch, staff_grant, verification | Business ID, branch zone/address/hours, active capability, scoped role and validity. Archive grants for audit. |
| product, variant, category_schema, alias | Exact specs, brand/grade, pack count, amount/unit, saleable variant, catalog status and version. Unique verified equivalence key. |
| branch_stock, stock_pool, stock_move | Branch, variant, unit counts, pool type/source, movement delta, reason, idempotency key. Reject negative free or pool stock. |
| intent, intent_revision, intent_zone | Buyer, private maximum, requested quantity, version, status, expiry, selected zones. Durable deduplicated merchant dispatch records. |
| offer, offer_version, thread, message | Branch, request revision, exact variant, offered quantity, total/fees, expiry, photos and condition. Participants validated per read and write. |
| retail_quote, quote_history, inquiry, inquiry_recipient | Branch/variant price, availability and confirmed_at, plus subscriber and visibility scope. Unique current quote per branch/variant. |
| buying_plan, buying_plan_zone, buying_plan_member, buying_plan_member_zone, offer_plan_origin | Plan coverage, one active interest per buyer, unique member/zone pairs and an optional origin on each merchant plan. Constrain member zones to the plan. |
| reservation, purchase, pickup_credential, review | Source and source version, buyer, branch, quantity, price/terms snapshots, collection window, redemption and receipt. One review per completed purchase. |
| alert, favorite, match, notification, support_case | Criteria, buyer-scoped target, dedupe identity, evidence, status and reason. Prevent duplicates through unique keys. |

Read indexes should cover branch+category+state, intent+revision, buyer+recent, zone+active branch and variant+confirmed_at. Normalize transactional fields. Snapshot descriptive labels and financial terms explicitly. Use archived lookup rows so a catalog merge or branch move cannot change an existing agreement. Restrict private attachments using short-lived authorized URLs.


<a id="section-27"></a>

## 27 · Data model for campaign money

**Engineering**

Separate a buyer’s logical participation from each attempt to fund it. A buyer can abandon one attempt and later qualify with another. All debits, including duplicates, need independent records.


| Relation | Key fields and invariants |
| --- | --- |
| campaign, campaign_edition, tier | Merchant/branch, exact SKU, pool, capacity, minimum, model, upfront amount, currency, cutoff/close/pickup, fee/terms hash. Unique threshold per edition. |
| participation, hold, consent | Buyer, edition, pickup acceptance, state, active attempt, expires_at. One eligible seat per buyer/campaign and one unit per seat. Keep superseded attempts. |
| payment_attempt, provider_event | Merchant/account/environment, expected amount/currency, idempotency and provider references, observed/effective timestamps. Unique provider transaction ID within account/environment. |
| close_run, close_member | Frozen roster, evidence/version, final eligible IDs, N, outcome, P, timestamps. At most one committed close decision per campaign. |
| refund, refund_allocation | Source debit, product and fee portions, reason, operation key, status, partner evidence. Atomically reserve refundable principal. |
| journal_entry, journal_line | Immutable source event, debit/credit accounts, nonnegative amount and currency, reference, posting date. Enforce balanced posting per currency. |
| settlement_batch, settlement_item | Verified merchant beneficiary, conditional proceeds, applicable fees, holds, eligible amount, external ID and final evidence. One active instruction per payable amount. |
| statement, reconciliation_item, adjustment | Provider period, unique file checksum, external line ID, normalized amount, match result, case, operator approval and reversal link. |
| outbox, job, idempotency_record, audit_event | Dedup key, payload schema version, attempts/lease, actor/scope, response reference and immutable change reason. |

### State is multidimensional

One order can simultaneously be campaign successful, purchase ready, prepayment confirmed, price-difference refund pending and settlement held. Render these facets explicitly. A completed pickup does not resolve a failed refund. A campaign reaches operational “Completed” only after each purchase has a final fulfillment disposition and every financial obligation is settled, returned or formally resolved with evidence.

Retain a transaction snapshot of terms, displayed amounts, accepted edition, branch, disclosures and effective policy version. Index partner references and outstanding obligations for support. Separate access to identity evidence and finance records from routine storefront reporting.


<a id="section-28"></a>

## 28 · API contracts for everyday shopping

**Engineering**

Version the API under /v1. Server derives actor and branch authority from the session and grants. Publish a machine-readable OpenAPI contract during implementation. Use cursor pagination with a stable tiebreaker and explicit server_time on time-sensitive reads.


| Method and resource | Required input | Output and side effect |
| --- | --- | --- |
| GET /zones | Locality ID. | Active selectable zones, labels and version. |
| PUT /me/zones | Locality, unique zone IDs, profile version. | Use for future browsing and creation. Preserve existing request coverage and plan memberships. |
| POST /intents | Category, description, quantity, max_total_xof, condition, specs, extra zones, media IDs. | 201 with ID, revision, coverage and expiry. Queue eligible branch dispatch. |
| PATCH /intents/{id} | If-Match revision, field changes or added zones. | Return new revision or coverage delta and identify which offers require reconfirmation. |
| POST /intents/{id}/offers | Authorized branch, request revision, variant/specs, quantity, price, fees, expiry, media. | Private offer version. Reject stale revision or ineligible branch. |
| GET /intents/{id}/matches | Request owner, cursor, allowed sort. | Typed private offers, retail quotes and merchant offering plans with visibility and price semantics. |
| POST /retail-quotes/confirm | Branch, selected variant/amount/availability pairs and expected versions. | Per-row result and new confirmed_at. A stale row stays unconfirmed pending review. |
| POST /price-inquiries | Variant and explicit eligible zones. | Private inquiry ID and deduplicated delivery. Branch reply specifies recipient and private/public choice. |
| POST /buying-plans | Product/criteria, desired unit price, city, zones and display consent. | Persist demand and creator membership atomically. See section 29 for join, proposals and Mes plans. |
| POST /reservations | Source type/ID/version, branch, variant, quantity, quote acceptance. | Reservation ID, accepted total, pickup window and buyer-only credential access. |
| POST /purchases/{id}/redeem | Assigned branch cashier, code, expected balance and counter receipt reference if due. | One fulfillment and immutable receipt, or explicit retry/conflict state. |

Apply an idempotency key to commands that create records or move inventory. Reuse with identical payload returns the original response. Reuse with changed payload returns 409. Use 401 for sign-in, 403 for disallowed actions, privacy-preserving 404 for inaccessible objects, 409 for state/stock conflicts, 422 for invalid input and 429 for throttling. Each error includes a stable code, parameter where helpful, request ID and safe French message.


<a id="section-29"></a>

## 29 · Buying plan data and service contracts

**Engineering**

Use separate IDs for the buyer-authored demand record and each merchant offering plan. An optional origin_buying_plan_id on a merchant plan links a proposal to its demand source. Null means merchant-initiated. Existing merchant-plan endpoints and financial records remain compatible.


| Operation | Contract |
| --- | --- |
| Publish | POST /buying-plans validates signed-in buyer, product, desired_unit_xof, city, zone snapshot and creator display name. Save plan coverage and the creator’s explicitly confirmed pickup zones with the membership in one transaction. A retried publish returns the original plan. Source an existing private request only after explicit review of the public fields. |
| Browse and join | PUT /buying-plans/{id}/membership saves the member’s confirmed accepted_zone_ids. Validate a nonempty subset of open plan zones. Replace the set atomically with a version check. On conflict reload selections. DELETE deactivates interest and excludes it from all counts. |
| Branch demand | GET /buying-plans/{id}/zone-demand returns unique_buyer_count and one accepted_buyer_count per covered zone. Authorize the selected branch, read one consistent snapshot and return aggregates only. |
| Merchant response | Publish via existing merchant offering-plan endpoint with optional origin_buying_plan_id. Validate open demand plan, branch zone/category and matching product, then run standard terms, eligibility and stock validation. Count distinct published eligible proposals. Duplicate delivery of a publication cannot increment twice. |
| Compare proposals | GET /buying-plans/{id}/proposals returns eligible branch, variant, capacity, maximum, provisional, upfront model, total due now, deadline and pickup. Flag whether the branch is in the member’s accepted zones. Keep other proposals inspectable. Show whether the desired price is reached. |
| Enter checkout | Buyer explicitly chooses a merchant plan. For a member entering from a buying plan, require the pickup zone in their saved set. Recheck edition, branch, maximum and terms, then begin the existing mobile-money checkout. Proposal linkage and membership supply no consent or paid seat. |
| My activity | GET /me/plans exposes creator, active member and funded-participation relations. Return plan type and ID, relation flags, state and next action. A single plan may carry multiple badges. Keep an unresolved attempt accessible with its actual status. |

**Proposed product defaults.** Lock core product and desired price after outside interest or merchant proposals arrive. Allow the creator to close and republish corrected details. For discovery require a zone overlap or explicit acceptance of the displayed location on a shared link. Expose the creator’s display name and aggregate interest. Branches receive zone counts under §8. Route matched proposal alerts to active members who accepted the pickup zone, subject to notification settings.


<a id="section-30"></a>

## 30 · API contracts for paid campaigns

**Engineering**

Authenticate all writes. A phone can request a quote, initiate payment or cancel before cutoff. Only the server and authorized provider can confirm a debit, final price, refund or settlement.


| Operation | Write or read contract |
| --- | --- |
| POST /campaigns and /campaigns/{id}/publish | Manager submits an edition and tiers. Server checks stock, beneficiary, eligibility and launch flags. Publish reserves pool and schedules start/close. |
| GET /campaigns/{id} | Return state, edition, server time, counts, capacity, all price labels, cutoff, pickup details and buyer-specific participation when authorized. |
| POST /campaigns/{id}/quotes | Specify buyer and intended network via session/input. Return quote_id, expiry, accepted maximum, principal now, fees now/later, maximum balance and terms hash. |
| POST /campaigns/{id}/participations | Body carries quote_id, terms hash, explicit pickup/terms consent and operation key. Return 202 with participation, attempt and provider action/status URL. |
| GET /payment-attempts/{id} | Owner sees current authoritative status, debit/seat distinction, next permitted action and support reference. |
| POST /participations/{id}/cancel | Owner requests cancellation. Validate cutoff and serialize against close. Return cancellation time, released seat and refund obligation or in-flight debit watch. |
| POST /provider-events/{provider} | Provider-authenticated ingress. Persist once, respond quickly, normalize asynchronously and link source evidence. |
| GET /me/purchases and /me/payments | Show immutable price and line items for principal, fees, deposit, remaining balance and refund by transaction. Omit internal journal accounts. |
| POST /studio/refunds/{id}/reconcile | Finance role plus reason. Requery existing instruction. Report completed/pending/exception. Manual adjustment is a separate approval. |

### Example contract values

A fee-free deposit checkout for the 15 000 F fan returns currency XOF, model deposit, maximum_unit_xof 15000, provisional_unit_xof 13500, principal_now_xof 3000, buyer_fee_now_xof 0, total_now_xof 3000 and maximum_balance_xof 12000. The current estimated balance is 10500. A 202 or a redirect means initiation only.

For a final successful purchase at 10 000 F using full prepayment, return final_unit_xof 10000, principal_received_xof 15000, counter_balance_xof 0, refund_due_xof 5000, refund_confirmed_xof 0 and refund_state pending. On confirmed refund, outstanding becomes zero. Preserve the original refund entitlement and its confirmed line item on the receipt.


<a id="section-31"></a>

## 31 · Asynchronous jobs and consistency

**Engineering**

Use durable events for effects that may happen more than once, arrive late or resume after a network failure. Enforce invariants at the originating command even if a scheduled task is late.


| Job or event | Trigger and idempotency | Recovery and observation |
| --- | --- | --- |
| Intent routing / opportunity matching | Published version, zone addition, fresh quote, offer or stock change. Key branch dispatch by request+branch. Key match by buyer+source+meaningful version. | Serialize revisions, suppress obsolete dispatch and recheck visibility on read. |
| Hold expiry / payment status | Timed job keyed by attempt. A stale job checks current hold owner, state and deadline before release. | Release only unmatched held capacity. Retain lookup for uncertain debits. |
| Campaign closing | Campaign ID and disclosed close time. Acquire campaign lock, freeze roster, then write one immutable result. | If crash precedes commit, rerun using frozen evidence. After commit, replay missing downstream obligations by close ID. |
| Refund / settlement instruction | Unique business obligation plus provider operation key. Reserve journal allocation before external call. | Query on timeout. Retry safely or assign an exception. Display actual pending age. |
| Notification delivery | One recipient/purpose/event key. Fetch current visibility and user preference. | Retry transient errors, suppress outdated discovery, retain receipts in-app. |
| Expired quote / listing cleanup | Schedule at expiry and sweep overdue rows. | Read predicate and reservation command reject expired opportunities immediately regardless of sweep lag. |

### Contracts for retries

Every event has event_id, type, aggregate_id, aggregate_version, occurred_at, correlation_id and schema_version. Outbox rows commit with their business change. Consumers record processed IDs transactionally. Do not treat push receipt or delivery order as a source of truth. Preserve the provider-specific operation key for the full period in which that transaction can recur.

Use a consistent lock hierarchy across campaign, branch stock/pool, participation and finance rows. Guard counter updates with expected state and nonnegative stock constraints. Make a failed external call recoverable without retaining a database lock. On reconnect, fetch current state before showing any primary action. Device time never determines offer validity or admission to a campaign.


<a id="section-32"></a>

## 32 · Access control, privacy and account recovery

**Engineering**

A cashier needs to know the pickup balance for their branch. They do not need the buyer’s private budget, identity documents or merchant settlement details.


| Principal | Read or act | Restrictions to verify |
| --- | --- | --- |
| Guest | Public active storefronts and eligible public discovery. | No access to requests, private offers, receipts, documents or beneficiary data. |
| Buyer | Own requests, messages, alerts, commitments, receipts, returns and cases. | Shared links contain no personal order or payment data. A different account cannot claim an old device’s pending payment. |
| Seller / cashier | Seller quotes for authorized branches. Cashier verifies assigned handovers. | No competing offers, private ceilings, unrelated threads or access to other branch stock. |
| Owner / finance | Owner manages granted branches and staff. Finance sees scoped statements and payout statuses. | Sensitive beneficiary changes require step-up verification and approved partner workflow. |
| Studio support / finance / admin | Case-scoped access, separately granted financial and configuration powers. | Staff MFA, reasoned audit, restricted evidence download and least privilege. |

### Data handling and account lifecycle

Limit OTP attempts and resends. Store login secrets and sessions securely, revoke old sessions on recovery and provide a support path for lost/recycled phone numbers. Require additional proof before restoring access to historic payments or changing the payer/beneficiary identity. Treat marketplace login and partner financial eligibility independently.

Classify data as public merchandising, private shopping, payment metadata or restricted evidence. Keep private documents in separate storage with expiring access. Restrict OTPs, codes, raw provider payloads, private ceilings, phone numbers and evidence from telemetry. Limit retention by purpose, partner agreement and applicable law. Account deletion disables sessions and new activity, removes optional profile/marketing data and restricts retained records needed for disputes or financial duties. Tell the user what remains and when it can be erased.

Maintain a data inventory listing purpose, fields, access, vendors, location, retention and deletion method. Review Burkina Faso data-protection requirements, cross-border processing, rights requests and the competent authority with local counsel before production. Store approved notices and terms by version. References are listed at the end.


<a id="section-33"></a>

## 33 · Performance, reliability and field operations

**Engineering**

The following are proposed engineering targets. Measure them on a nominated affordable Android device, representative iPhone and a throttled network. Keep provider latency separate from Mon Bro processing time.


| Pilot target | Measurement and response |
| --- | --- |
| First useful Home ≤ 3 s p75 | Test a 2 GB Android fixture on a 1.5 Mbps / 250 ms RTT profile. First viewport’s compressed public data and thumbnails target ≤ 250 KB. Load additional photos on demand. |
| Browse API p95 ≤ 600 ms | Measure server processing under pilot load with representative catalog, branches and zones. Paginate lists and monitor slow queries. |
| Normal status visibility ≤ 10 s p95 | Measure verified callback receipt → updated buyer view or next poll while online. Track callback delivery from partner separately. |
| Critical workflow reliability | Alert on any negative stock, imbalance, double redemption, excess return, or payout against a disputed amount. Quarantine affected records. |
| Recovery targets | Proposed RPO ≤ 15 min and RTO ≤ 4 h. Use encrypted backups and point-in-time recovery where supported. Pass a restore drill before handling live money. |

### Deployment and incidents

Keep development, partner sandbox and production credentials/datasets separate. Version migrations. Add fields compatibly, backfill, validate counts and deploy reads before removing obsolete structures. Route feature switches by zone, branch, feature, network and payment model. A freeze may stop new paid joins while lookup, refunds, disputes and pickup remain available.

A queue incident dashboard shows oldest unresolved attempt, cutoff lag, unprocessed provider events, refund age, settlement exceptions, notification backlog and last successful statement import. Assign an on-call owner and a partner escalation path for a funded pilot. If an outage spans closing, apply the disclosed verification protocol and publish a factual status update to affected participants.

For restoration, pause new financial instructions, restore a consistent database point, re-import partner evidence since that point, replay idempotently, reconcile balances and open liabilities, then resume affected instructions. Periodically test restoring object metadata, evidence and private access controls alongside the database.


<a id="section-34"></a>

## 34 · Build order and pilot rollout

**Delivery**

Build the first complete local purchasing journey early. Start payment-partner diligence in parallel, since it determines whether real paid campaigns can launch.


| Milestone | Buildable increment | Demonstration required to exit |
| --- | --- | --- |
| 0 · Operating setup | Select test zones, recruit branch operators, seed catalog, map partner/counsel dependencies, define evidence owners. | Founder and merchant can identify stock, pickup location, prices and responsibility for an unpaid/refunded order. |
| 1 · Marketplace foundation | Identity, zones, branches/roles, catalog, stock, intents, private offers, pickup and basic Studio. | One buyer finds an item, reserves the last unit, collects it and sees a verified receipt. |
| 2 · Local price utility | Merchant confirmation, equivalent-pack comparison, expiry, inquiries, alerts, favorites and typed matches. | Debby sees a fresh price expire, gets a private answer and can distinguish it from a public quote. |
| 3 · Financial infrastructure | Provider adapter, journals, webhook inbox, status recovery, refunds, reconciliation and payout controls. | Validate partner evidence for full/partial returns, uncertain debit, reversals and conditional settlement. |
| 4 · Les bons plans | Buying-plan discovery, member interest, branch proposals and Mes plans alongside funded independent and linked offering plans. | Demonstrate 47 interests, three proposals, zero automatic commitments, followed by an individually confirmed payment and each settlement outcome. |
| 5 · Controlled local pilot | Merchant training, support coverage, complaint terms, monitoring, production controls and authorized funded transactions. | First live campaign uses mandatory mobile-money-backed participation. Reconcile every paid pilot transaction. |
| 6 · Public and geographic rollout | Public V1 includes all three features. Expand activation only with local supply, reliable pickup and financial controls. | Review metrics per zone/category with merchant interviews before widening reach. |

### In the first market

Pilot in selected Ouagadougou zones. Recruit branches with verifiable addresses, inspect inventory, agree opening hours and rehearse shelf sale, collection and refund scenarios. Seed only products merchants can reconfirm. Show an honest empty state for a thin category. Expand across Ouagadougou, then consider Bobo-Dioulasso, additional cities and smaller towns as supply supports them. Maintain national geographic capability from the first schema.

If payment feasibility is unresolved, the team can still test ordinary shopping and exercise synthetic financial fixtures internally. Label such testing separately. Never present an unpaid group reservation as the first campaign pilot.


<a id="section-35"></a>

## 35 · Measurement and commercial viability

**Delivery**

The following targets are proposed for the pilot. Define cohorts before reading results, report numerator and denominator, and label immature cohorts. Evaluate at branch, zone, category and payment-model level.


| Proposed target | Measurement definition |
| --- | --- |
| 100 active merchants and 75% regular price confirmation | Active = verified business with a meaningful commercial action in trailing 30 days. For daily-price branches propose “regular” = confirms on ≥ 5 of 7 eligible trading days. |
| 70% request response within 24 h and 25% purchase conversion | Published eligible requests with a compatible response within 24 h / eligible requests. Converted = linked verified purchase / matured published requests. Track direct offers and other matched sources separately. |
| 95% price reliability and 80% ordinary reservations collected | Honored price / independently sampled current quotes checked at stated branch. Collected / matured ordinary reservations. Report unavailable stock separately. |
| 95% deposit buyers complete and 100% final prices honored | Collected / eligible deposit buyers in successful campaigns after pickup window. Count price deviations across verified pickups and reported refusals. Report attrition before close separately. |
| 99% refunds on time and zero oversells or unsettled differences | Completed within disclosed window / refunds due by measurement date, including overdue open items. Count stock breaches and unmatched amounts in any released settlement. |
| 60% repeat campaign merchants and 25% shared acquisition | Successful-campaign merchants launching again within a proposed 60 days / matured merchants. Share-attributed confirmed participants / confirmed participants. Keep unattributed as its own group. |
| 30% D30 retention and 20% merchants willing to pay | Proposed D30 window = active shopping on days 28–34 / activated buyers with that window elapsed. Survey willingness, then separately measure actual Pro conversion. |

### Economics and evidence

The buyer app is free. Trial optional Pro at 2 500–5 000 F CFA/month after merchants see value. Draft entitlements include extended merchant offering-plan allowances, more branch tools and analytics. Limits and final pricing require founder approval. Log subscription renewals, failures and grace. Never disrupt existing financial obligations on downgrade.

For each campaign compute merchant contribution from earned product revenue less goods cost, merchant-borne fees, return/no-show losses and handling. Reconcile it against counter receipts and partner settlement so fees are counted once. For Mon Bro record earned fees/subscription allocation less provider fees borne, refunds costs, support and messaging. Interview merchants who decline a second campaign. A high participant count alongside negative merchant contribution is a reason to change the economics before expansion.


<a id="section-36"></a>

## 36 · Acceptance tests for local shopping

**Verification**

Run these through the buyer and merchant entry points and assert the underlying records. Use two unrelated buyers, competing merchants and one merchant with two branches. All names and amounts in fixtures are illustrative.


| ID | Given and action | Expected result |
| --- | --- | --- |
| A01 | Guest selects Pissy, opens a reservable daily retail quote and signs in to reserve. | Return to the quote with the guest’s selection preserved. Confirm branch and current stock. |
| A02 | Buyer adds Ouaga 2000 to one request and later changes defaults. | Existing request snapshot survives. Only newly eligible branches get the expansion dispatch once. |
| A03 | Merchant reads an assigned TV request. Competing merchant opens its offer URL. | Request omits private ceiling and phone. Competitor cannot access the other quote, thread or attachments. |
| A04 | Buyer materially changes requested model while an offer for the original model is active. | Prior offer is labeled stale and cannot reserve without new confirmation. Accepted earlier reservations keep their snapshot. |
| A05 | Request expires, its reservation releases, buyer tries to resume. | Release stock once. Require explicit renewal before routing the expired request again. |
| A06 | Rice quote was confirmed at 09:00. Query next day at 08:59:59 then 09:00. | Visible then excluded. A different brand/pack/grade is never in the exact-price range. |
| A07 | Two buyers ask for the same rice and zone. Seller privately quotes only Debby. | The branch receives one consolidated request. Only Debby sees her private answer. Public retail price requires express general confirmation. |
| A08 | Two shoppers reserve the last unit under compatible private offers. | One successful reservation. The other shopper sees an explicit stock conflict. A release returns the unit to usable branch stock. |
| A09 | Branch has 50 TVs, 30 allocated to a campaign and 5 ordinary reservations. Merchant allocates 16 more. | Reject the new allocation. A 15-unit allocation can succeed. Held campaign places are already inside the 30. |
| A10 | A cashier redeems one pickup code twice or uses another branch’s cashier account. | One eligible fulfillment and sale. Wrong-branch attempt is rejected with no disclosure. |
| A11 | The private ceiling is 150 000 F. The campaign’s provisional price is 140 000 F and its maximum is 160 000 F. | It fails normal budget matching. A higher maximum requires explicit buyer acceptance. Joining requires separate payment authorization. |
| A12 | User favorites an item and creates a conditional-tier alert. | No reserved stock, campaign place or merchant buying request. Copy identifies the conditional price. |
| A13 | Successful prepaid purchase is refunded or later canceled. | Correct documented savings once. Refund difference alone never creates savings. |
| A14 | Branch is suspended or a zone is deactivated. | Suppress applicable new activity, preserve existing support and transaction access, and give affected buyers a recovery path. |

<a id="section-37"></a>

## 37 · Acceptance tests for buying plans

**Verification**


| Case | Expected result |
| --- | --- |
| P01 · Creator and repeat join | Debby publishes one plan. Under the proposed creator-count rule 46 other distinct people joining yields 47. Double tap, retry or second device leaves the count at 47. No charge, hold or paid place is created. |
| P02 · Three branch responses | Three eligible branches publish three concrete offering plans. An invalid or out-of-zone branch cannot publish a linked proposal. Reprocessing a publication does not duplicate a proposal. |
| P03 · Explicit acceptance | From the TV plan, Ben selects one proposal and reviews terms. Canceling before authorization leaves him interested. Only a confirmed mobile-money payment and allocated place count toward that offering plan’s tier. |
| P04 · Concurrent states | Ben may be interested in the buying plan and funded in a linked offering plan. Leaving interest removes one member, preserves the original paid receipt and triggers no financial cancellation. The paid plan’s cancellation terms remain available separately. |
| P05 · Privacy and routing | A private TV request with a 150 000 F ceiling never leaks into a public plan. Debby’s published 110 000 F desired price is visible. Changing Mes zones leaves existing request and plan snapshots intact. |
| P06 · Close and historical access | A closed buyer plan blocks new joins and proposals. Existing merchant-plan receipts, fulfillment, refunds, disputes and billing history remain reachable through Mes plans or Moi. |
| P07 · Independent offer | A merchant with excess stock publishes a normal tiered offering independently. Only eligible, confirmed purchases lower the price. No buyer-created origin is required. |

### Conversion and historical records

Measure unique interested buyers, buyer plans receiving a live proposal, time to first proposal, and confirmed paid conversions per linked offering plan. Track purchased and collected units separately. Exclude previews and pending attempts from paid conversion. Compare linked and independently originated offering plans.

If historical clearance reservations exist, preserve accepted terms, receipts, refunds and support. Close obsolete public routes and release uncommitted allocations once, after protecting existing claims. Buying plans use distinct identifiers.


<a id="section-38"></a>

## 38 · Acceptance tests for money and timing

**Verification**

Use a 30-unit fan campaign, minimum 10, maximum 15 000 F, deposit 3 000 F and the four tiers in section 10. Keep currency XOF and fixture fees zero unless the case specifies a fee.


| ID | Scenario | Minimum passing assertion |
| --- | --- | --- |
| F01 | Two devices for one buyer start checkout simultaneously. | One active participation, one unresolved charge instruction and the same recoverable attempt, even with different client keys. |
| F02 | Two different buyers compete for the final seat. | At most one active hold on that final seat. Confirmed count changes only on verified admission. No oversell. |
| F03 | Provider authorizes. App closes before redirect. | Reopen at original attempt. A verified debit plus eligible seat confirms once. Screenshots or redirects cannot confirm. |
| F04 | Duplicate and out-of-order callbacks arrive. | One economic posting per debit. Stale pending event cannot undo confirmed status. Conflicts query provider. |
| F05 | Hold expires. Money arrives after another buyer takes the last place. | New seat owner remains. Create full-return obligation for the late debit. |
| F06 | Buyer cancels just before cutoff. Refund completes later. | Seat removed immediately. Provisional price may rise, at most to the accepted maximum. No final price changes. |
| F07 | At closing N is 7, 10, 17, 19, 20, 24 or 30. | Failure at 7. Prices at successful counts are 13 500, 13 500, 13 500, 12 000, 12 000 and 10 000 F respectively. |
| F08 | N = 30 and full. Someone cancels before close. | Reopen capacity. If no replacement, N = 29 at close and final price 12 000 F. |
| F09 | N = 30. Compare deposit and prepaid editions. | Deposit balance 7 000 F. Prepaid refund 5 000 F and zero balance. Same final price in each edition. |
| F10 | Pre-close reversal known before finalization vs post-close reversal. | Remove eligibility in first case. In second case open an adjustment and preserve locked price. |
| F11 | Worker fails after committing final price and before sending refunds. | Retry uses same close ID. Reconstruct missing obligations once, then update users. |
| F12 | Partial 5 000 F refund is in flight and merchant cannot supply. | Total actual recovery on 15 000 F product principal cannot exceed 15 000 F. Track remaining obligation until both instructions resolve. |
| F13 | Provider statement has wrong amount or unexplained debit. | Block admission and payout for the mismatched item. Assign a case with evidence. Money actually taken remains tracked. |
| F14 | Buyer opens dispute before settlement. The merchant later attempts release. | Affected amount stays blocked. Other purchases settle under their own rules. |
| F15 | Unexpired hold at close. Partner evidence effective before close arrives inside/outside verification window. | Admit an otherwise eligible payment verified inside the window. Later evidence preserves the closed roster and triggers investigation and return of any unseated debit. |
| F16 | Provider times out after refund request. Operator retries twice. | Query prior instruction, avoid duplicate credit, show pending until provider confirms, reconcile receipt and statement. |

<a id="section-39"></a>

## 39 · Release evidence and runbook

**Verification**

A specification review can verify rules and arithmetic. Release acceptance requires observed behavior on devices, at the counter and with the contracted partner.

### What to exercise together


| Review | Walkthrough | Evidence required from the build |
| --- | --- | --- |
| Product and privacy | TV request → two private quotes → accepted reservation → pickup → receipt. Compare buyer, staff, competitor and guest views. | Linked screen captures and accessible/denied API assertions with synthetic accounts. |
| Price and stock integrity | Confirm rice, wait past 24 h, answer a private inquiry. Race for the last reservable private-offer unit. Reconcile an offline shelf sale. | Timestamps, normalized pack keys, stock journal before/after, audit IDs and a physical count. |
| Money and concurrency | Debit success/failure, duplicate notification, abandoned hold, cancellation at cutoff, last-seat race, reversals and repeated closes. | Redacted partner evidence, frozen roster, journal lines, statements and unique instruction IDs. |
| Operations and usability | Merchant finds a pending payout. Cashier confirms a pickup. Buyer recovers after connection loss and understands amount owed. | Completed tasks on budget Android and iOS, French comprehension observations, named owner for unresolved issues. |
| Restore and rollout | Disable new joins, continue servicing obligations, restore backup and replay provider records. | Reconciled opening/closing balances, no duplicated payments, verified support and escalation path. |

### Pilot session script

Ask shoppers to compare one rice pack, set pickup zones for Ben’s TV plan and explain the fan checkout. Ask merchants how many of the 47 buyers accept Ouaga 2000. Confirm they can identify 19, confirm three daily prices and collect the correct pickup balance.

### Event definitions for measurement

Record intent_published, compatible_offer_received, reservation_created, purchase_collected, retail_quote_confirmed, price_sample_checked, participation_admitted, campaign_finalized, refund_confirmed and settlement_reconciled from server transitions. Include event ID, version, zone, category and pseudonymous actor or cohort. Share opens can carry an opaque campaign attribution token. Credit an eligible participation once under a declared attribution window. Proposed window is seven days, last eligible shared link. Direct links after that remain unattributed.

Go live only when every critical money or stock test has evidence, open liabilities have an owner, a restricted branch can still serve existing buyers, and the partner’s real operating capabilities are documented. Close pilot days with a per-merchant stock, cash-at-counter and partner reconciliation.


<a id="section-40"></a>

## 40 · Decisions and coverage review

**Verification**

The name **Mon Bro** and the three-feature marketplace are fixed. The following choices affect what a customer can safely be promised on day one.


| Decision | Proposed implementation or open question | Owner and point of decision |
| --- | --- | --- |
| Partner, networks and funds flow | Contract protected collections, partial/full returns and conditional settlement. Confirm partner-effective timestamps, dispute handling and fee allocation. | Founder, partner and local counsel before enabling paid joins. |
| Buyer eligibility and policies | Establish age/account eligibility, identity checks, consumer remedies, no-show policy, refund timelines and disclosures. | Counsel and partner before financial terms go live. |
| Deadlines and operational defaults | Seven-day intents, 24-hour quotes, proposed five-minute holds, ten-minute evidence window, cancellation at close, 24-hour ordinary pickup. Calibrate with real shops/networks. | Product and operations before publishing terms. Snapshot the settings per transaction. |
| Economic choices | Merchant chooses deposit model/amount within constraints or full prepayment. Trial proposed 20–30% deposit and optional Pro 2 500–5 000 F monthly. | Founder and pilot merchants before commercial use. |
| Brand and market | The feature name is Les bons plans. The buyer tab is Bons plans. Pilot zones, assortment and merchant allowances require field validation. | Founder and design before public rollout. |
| Analytics and stack | TypeScript/PostgreSQL is a build recommendation. Branch pickup-zone counts ship with buying plans. Broader market-demand analytics require a separate decision. | Founder and engineering before commitment or scope expansion. |

### Financial and inventory invariants

Each merchant offer uses one payment model for every participant. A “full” listing may include unpaid holds. Available places and confirmed participant count have separate definitions. A lower tier may reverse before close. Finalized unit price never changes. An ordinary private quote cannot publish a daily retail price. A return of excess prepayment cannot inflate documented savings. A merchant’s visible confirmed funds can exceed their currently eligible settlement.

### Product coverage

Sections 7–8 specify buyer plans and pickup eligibility. Section 10.3 defines the merchant campaign screen. Section 29 covers the service contracts and sections 36–38 provide the local shopping, collective purchase and payment acceptance tests.

Specification arithmetic and state examples have been checked against the fan tiers and stock fixture. The test catalog describes required implementation behavior. Provider certification, live payment performance, legal approval and observed pilot results remain open.


<a id="section-41"></a>

## 41 · Source notes and handoff index

**Reference**

### Product authority

Use this specification for product behavior and the companion Mon Bro Marketplace UI/UX Design Specification V1 for screens, French copy and accessibility. The in-app names and buyer and merchant workflows apply across Android, iOS and public web wherever each action is available.

### External references for implementation review

**[1] BCEAO.** Instruction n°001-01-2024 relative aux services de paiement dans l’UMOA. Articles 5 and 19 address an establishment’s authorized services and scope of approval. Use with the partner’s specific authorization, contract and operational evidence. [Official instruction](https://www.bceao.int/sites/default/files/inline-files/Instruction-No001-01-2024_relative_aux_services_de_paiement_dans_l-UMOA.pdf)

**[2] BCEAO.** Published list of approved payment establishments in the UMOA as of 31 August 2026. This is a dated directory for diligence. Check the current regulatory status and actual contractual scope of the entity or sponsoring institution at selection. [BCEAO publication](https://downloads.bceao.int/index.php/fr/communique-presse/liste-des-etablissements-de-paiement-agrees-dans-lumoa-au-31-aout-2026)

**[3] Burkina Faso, CIL legal publications.** The legal index lists the promulgation of Law 037-2026/ALP on personal-data processing and Organic Law 038-2026/ALP concerning the regulator. Confirm effective provisions, any transitional requirements and operational formalities with local counsel. [Official legal index](https://cil.bf/?page_id=1017)

**[4] World Wide Web Consortium.** Web Content Accessibility Guidelines (WCAG) 2.2. Use as the web acceptance reference for contrast, focus, error handling, labels and interaction. [W3C recommendation](https://www.w3.org/TR/WCAG22/)

### Handoff by role


| Reader | Start here | Then verify |
| --- | --- | --- |
| Founder and operations | Release contract, Founder Studio, build order, measurement, decision register. | Local supply, provider contract, pilot evidence and daily reconciliation. |
| Product and design | Buyer navigation, three features, French interface and screen inventories. | Each price label, branch attribution, pending state and empty-state action. |
| Engineering and QA | Stock and campaign rules, architecture, data and API contracts, jobs and test catalog. | A01–A14, P01–P07, F01–F16 and the §8 zone checks across clients, database and provider evidence. |
| Partner and finance | Provider integration, journal, refund/dispute recovery and closing protocol. | Confirm the real money path, timeliness, fees and settlement release conditions. |

