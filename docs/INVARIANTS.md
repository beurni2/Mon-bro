# Mon Bro invariants

Every pull request keeps these rules. They come from the founder's decisions and from six sources:
- the marketplace build specification V1 (`docs/mon-bro-build-spec-v1.md`);
- the UI/UX design specification V1 (`docs/mon-bro-uiux-spec-v1.md`);
- the brand guide V1 (`docs/mon-bro-brand-guide-v1.md`) and the brand files in `design/reference/brand/`;
- the founder's two specifications of 10 December 2026: "Founder-managed product catalog & AI integration" V1.0 (`docs/mon-bro-catalog-ai-spec-v1.md`) and "AI Shopping Intelligence" V1.1 (`docs/mon-bro-ai-shopping-spec-v1.1.md`);
- the founder's specification of 22 December 2026, "Founder Studio redesign specification" V1.0 (`docs/mon-bro-studio-redesign-spec-v1.md`).

A change that breaks one of these rules is wrong even if it works. Every PR lists the invariants it touches, and its independent review checks them (`docs/GITHUB.md`).

How sources are cited:
- **spec §12**: section 12 of the build specification; **spec §10.3**: its subsection. **A06**, **P03**, **F07**: its acceptance tests (spec §36, §37, §38).
- **ux §11**: section 11 of the UI/UX specification; **B16**, **M17**, **S10**, **W01**: its screen families; **ux p19**: a page of its PDF edition; **UX05**: its prototype scenario 05 (ux §28).
- **brand p3**: page 3 of the brand guide.
- **cat §8.1**: subsection 8.1 of the catalog specification; **CAT-03**: its regression test (cat §15.1); **cat p8**: a page of its PDF.
- **ai §7.2**: subsection 7.2 of the AI specification; **AI-04**: its requirement (ai §1.1); **ai p8**: a page of its PDF (section N starts on page N + 1).
- **studio §8.2**: subsection 8.2 of the Studio redesign specification; **FS-08**: a screen family of its §13; **studio §18, 9**: its acceptance scenario 9.
- **FQ7** and **ADR-006**: entries in `docs/QUESTIONS.md` and `docs/DECISIONS.md`.

Where the sources disagree, ADR-017, ADR-043 and, for Studio's screens, ADR-066 give the order: a later explicit founder decision wins; the two December 10 specifications win on what they explicitly decide (the catalog's identity and photographs, product registration and missing products, who may see and answer demand, the three features' isolation, AI guidance, voice and models, and Studio's catalog and AI modules), the catalog spec for the catalog and eligibility and the AI spec for guidance and AI operations; the Studio redesign specification wins on how Founder Studio is laid out, named and navigated, and on nothing else; otherwise the build spec governs behaviour; the UI/UX spec governs screens, copy and accessibility where it agrees with the build spec; the brand guide governs the brand; a spec's text beats its renders. Where they're silent, the default in `docs/QUESTIONS.md` stands. Words the spec marks as a proposed default or a test default are build defaults: they hold until the founder changes them (spec §1; FQ25). What the December 10 specifications marked "proposed" became FQ51 to FQ68, whose defaults the founder accepted on 11 December 2026.

## Time

- **T1. Server time decides.** These come from the database's clock, read through the time module after the command's locks, and from stored instants:
    - request expiry and renewal;
    - a retail price's freshness, and a reservation's and a pickup code's deadlines;
    - a hold's expiry, a campaign's opening and close, its cancellation cutoff and its verification window;
    - every authorization that depends on time.

    A device clock or a client timestamp never decides an offer's validity, an admission to a campaign or a deadline. Time-sensitive reads return `server_time`, and the app's countdowns run from it. (spec §11, §12, §25, §28, §31)
- **T2. A retail price lasts 24 hours, checked at read time.**
    - A quote is current while `confirmed_at ≤ now < confirmed_at + 24 h`. At exactly 24 hours it is excluded.
    - This is enforced by the read predicate and by the reservation command, whatever the cleanup job has done.
    - A quote whose stock is unavailable leaves the comparison and stays in the branch's history.
    - Nothing refreshes yesterday's prices at midnight: only the shop saying its price now, with "Confirmer mes prix" or on the product's own page (ADR-090), sets a new `confirmed_at`, with the server's time.

    (spec §6, §31; A06; UX03)
- **T3. Windows are half-open, and the server enforces every cutoff.**
    - A campaign's participation window is `[open, close)`. At the close, new attempts and reassignments are refused.
    - Each cancellation cutoff, including an earlier one the terms disclosed, is enforced on the server.
    - The close compares stored instants even when its worker wakes late, and keeps the order in which commands at the boundary were accepted.

    (spec §12; F06, F15)
- **T4. Instants are stored in UTC and shown in branch time.**
    - Every instant is stored in UTC, and shown in the Africa/Ouagadougou zone.
    - Before any commitment, a date shows its day and hour ("4 décembre à 18 h"). A Plan d'offre's card may say its last day alone (« Fin le 4 déc. »), and its page the days to collect (« Retrait du 5 au 11 déc. »): the last hour to leave and to collect is said in full at checkout, before anything is paid (ADR-086).
    - The detail view and assistive technology always get the full date and time. A plan's page gives the days to collect with their hours in « Les conditions du plan » and by ear.

    (spec §22; ux §23)
- **T5. Only `dev` has a clock that can move.** Gates need requests to expire and campaigns to close on demand.
    - In `dev` the time module adds an offset that `ops` scripts set. One exception: the Studio authenticator's codes are checked against real time, without the offset, as the app counts (ADR-039).
    - In `prod` the offset is a constant zero, and a test proves that a `prod` configuration refuses any other.

    (ADR-011)

## Private means private

- **T6. One authorization module.** Every route, job, match, notification, search result, public page, share card and export asks the same module whether this actor may read or act on this object, in its current state. No handler re-implements a check. Changing mode or branch on the phone grants nothing: the server resolves the actual membership, capability and branch for every action. (spec §18, §25, §32)
- **T7. Not found means not found.** An object the actor may not see answers exactly as a missing one does: the same status and the same body. 401 asks for sign-in; 403 refuses an action on an object the actor can already see; 404 hides everything else. (spec §28, §32; A03, A10)
- **T8. The budget stays with the buyer.** A buyer's maximum total budget (`max_total_xof`) is read only by its owner and by the server's matching. It never appears in:
    - a shop's projection, an offer, a thread or a match;
    - a notification, a log or an analytics event;
    - a public page or a share card.

    What a buyer would pay for a product shops already list, typed in Trouve-moi ça's search, is compared by the server for that one answer and forgotten: no table, log, event, address or answer holds it, and no shop learns of the search (ADR-094).

    One thing of the budget is said to the shops a request reaches, on the founder's word of 30 December 2026 (« Keep it private »; FQ159): whether this buyer wants the product for less than every price listed for it in their zones as they first asked for it. No amount, range or difference is sent; it's the same to every shop; and no later change of the budget, of a price or of the zones moves it: only another product, requirement, condition or quantity is asked about again.

    One path is allowed beside matching, once the AI provider is approved for that data (FQ59; a real buyer's words only after counsel's review, FQ22): the buyer's own words, which may state the budget, reach the language model inside that buyer's own AI session, through the server's adapter, and the model may return it as a proposed value for the buyer to confirm (ai §5.1, §12.2; T68). It's never logged, never in a shared cache, never in a merchant mode, and never in a plan's embedding.

    Lowering it recomputes the buyer's matches without telling any shop. An offer above it is left out of the buyer's eligible results, and its shop gets the same neutral acknowledgement as any other submission. A public buying plan shows only the desired price its creator published, never anyone's private budget. (spec §4, §5, §7; A03, A11; P05; UX02)
- **T9. Projections are whitelists.**
    - Each audience has its own serializer with an explicit field whitelist:
        - the buyer who owns the object;
        - an eligible branch's staff, a competing branch, a cashier;
        - a guest and the public page;
        - Studio support, Studio finance and Studio admin.
    - The leak scanner fails on any field outside the audience's whitelist.
    - It also fails on any planted sentinel found where it doesn't belong: a budget, a phone number, a pickup code, a document reference, a provider payload, a member's name.
    - Never widen a whitelist to make a test pass.

    (spec §5, §23, §32)
- **T10. Competing shops never see each other.**
    - A shop never sees another shop's offer, thread, attachment, price answer or campaign hold.
    - A thread belongs to one request or offer and one responding branch: only that buyer and that branch's authorized staff read or write it, checked on every read and write.
    - Each message has an author, a timestamp and a durable delivery id.

    (spec §5, §26; A03; UX02)
- **T11. A private answer stays private.**
    - A reply to "Demander le prix" reaches only the buyer who asked.
    - It enters Le Prix du Jour only if the shop explicitly marks it generally available. That runs the public confirmation path ("Publier aussi comme prix en boutique") and reaches eligible subscribers.
    - An ordinary private quote never publishes a retail price.

    (spec §6, §40; A07; ux §08, §16; M09)
- **T12. A buying plan shows aggregates only.**
    - The public, its members and shops see:
        - the creator's chosen display name;
        - the product, the desired unit price and the plan's zones;
        - the count of interested buyers, and the eligible proposals.
    - A branch also sees the unique buyer count and one accepted-buyer count per covered zone. These come from one consistent snapshot and include zero for a covered zone. A combined total across several zones counts each buyer once.
    - Nobody sees the member roster, any member's zone choices, a phone number, or any private request.
    - A branch's zone demand view, its proposal opportunity (M23) and its answer are gated by T65: only a branch with a compatible registered product, counting distinct eligible, uncommitted participants. The public's and members' aggregates above stay as they are.

    (spec §7, §8, §29; ai §9.3; cat §8.1; P05; UX13; B33, M23, W04)
- **T13. Restricted data stays restricted.**
    - Phone numbers, one-time codes, pickup codes, identity and verification documents, raw provider payloads and payout beneficiary details never appear in a lock-screen notification, a public page, a share card, a log, an analytics event, a PR, the journal or evidence.
    - A pickup code is stored as a keyed digest, plus a separately encrypted copy for display to its buyer on any of their devices. Attempts are throttled, reissues audited, and a reissue invalidates the old code.
    - Support staff see masked identifiers by default, and open more only through a case with a recorded reason.

    (spec §14, §19, §21, §32)
- **T14. Attachments and documents are private, and photos lose their location.**
    - Request attachments, verification documents and case evidence live in private storage. They are read only through short-lived URLs that the API issues after the authorization check, for that actor and object (ADR-010).
    - Public merchandising photos are served as public derivatives, the ones a shop adds to a product it sells among them (ADR-104). A shop's recording, on a product or on itself, never is: its address is signed when someone presses it (ADR-092, ADR-099).
    - The server strips location and other metadata from every image before anyone else can read it.
    - Before a request is published, the buyer sees exactly what shops will see, text and attachments, with a warning when visible text looks like contact details.

    (spec §4, §26, §32; ux §06)
- **T15. Supabase stays closed.**
    - The app and the web apps talk to Supabase only to put their own pending upload at the signed upload URL the API issued for it. Identity is the API's own (ADR-008).
    - The tables live in the `app` schema, owned by the API's role `monbro_app`.
    - Supabase's data API is off. `anon`, `authenticated` and `service_role` get no grants, and row-level security is on with no policies, as a closed backstop.
    - The Supabase probe proves this on each project.

    (ADR-012)
- **T16. Public pages and links grant nothing.**
    - Public pages use stable opaque ids and show only public fields.
    - Opening, sharing or saving a link creates no hold, no membership, no zone acceptance and no count, and grants no geographic consent.
    - V1's public pages make no writes: every write happens in the signed-in app. One exception, the founder's (31 December 2026, ADR-099): a visit to a shop's page adds one to that shop's total of the day, read by its owner and managers alone. Nothing of who, from where or of which product is kept, and reading a page, a link or its picture counts nothing. An expired or cancelled link still explains the outcome, without offering payment.
    - A link or a notification resolves to the same authorized object as ordinary navigation, checked afresh.

    (spec §21, §23; W01, W03, W04; UX01)

## Places, people and branches

- **T17. A zone is where someone shops; a branch is where they collect.**
    - Geography is country → locality → zone → physical branch, and a branch has one active zone at a time.
    - A request and a plan membership snapshot their zones. Changing Mes zones changes future browsing and new requests only: existing requests, reservations, plan memberships and paid orders keep their own records.
    - Expanding a published request notifies only the newly eligible branches, once.
    - When a boundary changes, transactions keep their historical labels and address snapshots.

    (spec §2, §8; A02; P05)
- **T18. Pickup acceptance is explicit and scoped.**
    - A pickup outside the buyer's zones needs the buyer's explicit acceptance, for that campaign or plan only, after seeing the branch's address.
    - A buying-plan member's accepted zones are a non-empty subset of the plan's open zones, replaced atomically with a version check. Its creator's are the plan's own, for good (ADR-112).
    - Checkout from a buying plan requires the branch's zone in the member's set; otherwise the buyer is asked to add it ("Ajouter Ouaga 2000 à ce plan ?"), and backing out changes nothing.

    (spec §2, §8, §11, §29; UX13; B33, B34)
- **T19. Accounts gate actions, and the destination survives sign-in.**
    - A guest can browse and pick temporary zones.
    - Publishing a request, creating or joining a buying plan, saving an alert, reserving and paying each need a verified account, asked for at the action.
    - The object, the quantity and the destination survive sign-in, then the offer is refreshed. A changed price, quantity or branch needs a fresh review.
    - The partner's financial eligibility is checked separately, when the buyer enters a paid plan.

    (spec §2, §32; ux §01; A01; UX01)
- **T20. The server decides branch scope.**
    - Every merchant command names its branch, and the server checks the actor's grant, capability and that branch.
    - A sales clerk quotes only for an assigned branch, a cashier confirms pickups only for theirs, and finance sees only authorized settlements.
    - The active branch shows on every merchant screen and immediately above any action that changes stock or fulfils an order. Switching branch never submits anything for the previous one.

    (spec §18, §32; ux §16; A10)
- **T21. Sign-in and recovery are bounded.**
    - One-time codes have limited attempts and resends, with the resend timer set by the server. Answers never say whether an account exists.
    - Recovery revokes the old sessions.
    - Restoring access to historic payments, or changing a payer or a payout beneficiary, needs additional proof and an audit event.
    - Studio staff sign in with a second factor.
    - A different account can't claim an old device's pending payment.

    (spec §18, §32; ux §04)

## Stock

- **T22. One physical ledger.**
    - Stock belongs to a branch, a variant and a condition, new or used (ADR-052): on-hand, free, exclusive Plan d'offre pools, and ordinary reservations drawn from free stock. Each physical unit is counted once.
    - Every movement is a reasoned `stock_move` with an idempotency key. The database refuses negative free or pool stock.
    - A Plan d'achat has no pool. Interest in it changes no stock count.

    (spec §9, §26; A09)
- **T23. Allocation is checked against free stock.**
    - Publishing a Plan d'offre, independent or in answer to a buying plan, moves units from free stock into its pool, and fails when free stock is short.
    - An ordinary reservation rechecks the offer's version, price, branch, zone rules, expiry and stock, then allocates, snapshots and issues one pickup credential in one transaction.
    - A release returns a unit once: to its pool while the pool is open, otherwise to free stock.

    (spec §9, §14; A05, A08, A09)
- **T24. The database decides races, in one lock order.**
    - Competing writes take their locks in this order: support case, account, the account's app sessions, guidance session, voice consent, voice recording, the account's model call, a Plan d'achat, its member, campaign, request, offer, thread message, a buyer's marks of offers then of threads, notice to a branch that a pack's price is asked, price answer, a buyer's price alert, Studio's check of a price, catalog proposal, catalog suggestion, catalog variant, followed pack, branch registration, branch stock and pool, daily price, what Studio showed of its drop, a shop's own details on a product, catalog entry, catalog version, category, catalog image, catalog reindex, catalog search row, catalog index job, AI evaluation run, participation, a purchase's saving, paid order, the partner's debit, payment, the partner's message, refund, a shop's payout account, the other finance rows, the day's total of a shop's page, and the month's AI spending last of all (the campaign, whose row is the lock of everything that belongs to it: ADR-079; the variant: ADR-040; the request and the offer, slice 4's, and Stage 2's reservation, purchase and pickup credential as their slices take them: ADR-042; the catalog's editing rows: ADR-051; the photo library's image: ADR-054; the branch's registration: ADR-053; the catalog suggestion: ADR-055; the support case: ADR-057; the account and its app sessions, for Studio's actions on an account: ADR-058; the thread message, for a report and Studio's decision on it: ADR-059; the guidance session and the month's AI spending: ADR-061; the catalog's reindex, search rows and indexing jobs: ADR-062; the voice consent, its recordings and the account's model call: ADR-064; the AI evaluation's run: ADR-065; a buyer's marks: ADR-068; the Plan d'achat and its member, before the Plan d'offre that answers it: ADR-112; the pack Le Prix du Jour follows, a branch's daily price, the notice to a branch that a pack's price is asked, a shop's private answer, a buyer's price alert, Studio's check of a price, and a purchase's saving: ADR-071; a shop's own details on a product: ADR-092, and what a branch says of itself, kept in the same rows, after its branch: ADR-099; the paid order, the partner's debit, the payment, the partner's message, the refund, a shop's payout account and the other finance rows, in their order: ADR-077; the day's total of a shop's page, added to alone, after its branch, and what Studio showed of a price's drop, after its price: ADR-099). Several of one kind in code-point order.
    - Counters are guarded by their expected state and non-negative constraints.
    - The last unit and the last seat go to exactly one buyer; the other sees an explicit conflict and what is still available.
    - No external call holds a database lock.

    (spec §9, §14, §31; A08, F02)
- **T25. A handover happens once.**
    - The cashier's session is authenticated for the branch.
    - The server checks the code, the branch, the expiry, any dispute and the purchase's state, then records redemption, fulfilment and sale in one transaction.
    - A repeat returns the recorded receipt. A wrong code, a wrong branch or an expired code completes nothing and reveals nothing about any buyer.
    - With the phone offline, the purchase stays open, and nothing is handed over on an unconfirmed code.
    - A fully prepaid order shows 0 F to collect, even while a price-difference refund is pending.

    (spec §14; ux §17, §18; A10; UX09)

## Requests, offers and matches

- **T26. Requests are versioned.**
    - A material edit of the product, quantity, condition or specifications creates a new revision.
    - Offers for an older revision are suspended until their shop reconfirms ("À reconfirmer"), and can't be reserved meanwhile. An accepted reservation keeps its snapshot.
    - Edits go through a version check, so two devices can't silently replace each other's.
    - Expiry (seven days by default) and renewal are explicit, and an expired request is routed again only on the buyer's explicit renewal.
    - One person sends at most ten requests in twenty-four hours and keeps at most ten open, a reserved one among them (FQ173).

    (spec §4; A04, A05)
- **T27. Offers are versioned.**
    - Each offer belongs to one branch and one request revision.
    - An edit issues a new version, which needs the buyer's fresh acceptance before any reservation ("Vérifier la nouvelle offre").
    - An expired or stale offer stays readable in history, with its action disabled.

    (spec §5; ux §06; A04)
- **T28. Price types never mix.**
    - Private offers, current retail prices and Plans d'offre stay separate, each with its own label, checkout and branch.
    - A request's results are its private offers alone, and Le Prix du Jour shows retail quotes alone. Before any request, Trouve-moi ça lists the retail prices at the buyer's price or below, as what they are, with their shop and the time of their confirmation (ADR-094). Campaigns are matched and shown only inside Les bons plans (T66; FQ51, decided 11 December 2026).
    - A campaign shows three amounts at most (ADR-106): its price; how low it can still go, while it can; and, once the price is below it, its first price, « Prix de départ », its amount crossed out. That one is the most anyone pays: until the price drops it stands alone, as « prix de départ », and the conditions and checkout say that nobody pays more. In an older plan with a minimum, until enough pieces are paid, the price is named by how many it takes (« 14 000 F dès 3 pièces réservées », ADR-095). Its upfront amount is on the plan's page and at checkout, not on its card (ADR-086). It matches a budget on its first price, its maximum. A hoped-for tier is never sorted or matched as a guaranteed price. Inside Les bons plans, a buyer's strict maximum is checked against a plan's maximum payable amount, never its best tier (ai §10.2).
    - A higher maximum, or an alternative product ("Alternative", with the changed specification shown), needs the buyer's explicit acceptance.
    - Eligibility follows spec §5's order, and every predicate is checked again at checkout, because search indexes lag.
    - Sorting is transparent (comparable total or recency), with a stable id as tie-break.

    (spec §5, §6, §20; ux §03, §06; ai §10.2; A11, A12)

## Buying plans

- **T29. Interest is not money.**
    - Creating, joining or leaving a Plan d'achat creates or touches no charge, hold, paid place or stock movement.
    - Leaving removes the active membership and future proposal alerts, and leaves every paid participation and its receipt as they are.
    - The creator can't accept a proposal for the group: each buyer chooses, reviews and authorizes payment alone.
    - Only a confirmed mobile-money payment with an allocated place counts toward a Plan d'offre's tier.

    (spec §7, §29; P01, P03, P04; UX04)
- **T30. Counts are exact and idempotent.**
    - One active membership per buyer and plan. A double tap, a retry or a second device leaves the count unchanged.
    - Distinct live proposals are counted once, and a re-delivered publication never counts twice.
    - A paid count belongs only to the proposal it was paid on.

    (spec §7, §8, §29; P01, P02)

## Plans d'offre

- **T31. Terms are validated and versioned.** At publication:
    - thresholds are unique, positive, increasing and reachable within capacity, and the first band starts at one piece (they count pieces reserved, not buyers, since ADR-095);
    - prices are positive whole francs that strictly fall as thresholds rise;
    - a shop sets no minimum any more: a new plan succeeds from its first piece (ADR-095), and one published with a minimum keeps it. A minimum lies between one and the capacity, each price after the first asks for more than it (ADR-085), and the allocated stock is at least the capacity;
    - the most pieces one buyer may take lies between one and the capacity (FQ160); what one buyer could owe stays within the largest amount, and several pieces never come online to more than the partner pays a shop at once;
    - a deposit is positive and no more than the lowest tier's price; full prepayment collects the maximum product price, which is the price in force at the minimum (ADR-085), so a new plan's first;
    - every fee is a separate, disclosed component;
    - a product has one plan at a time at an address, until it closes or is cancelled, and a new plan's first price is no more than what that address sells the product for that day, when it says a price (FQ175);
    - start < close, opening ≤ cancellation cutoff ≤ close, and the pickup period follows the close.

    Terms are published as a version. Once a hold or a payment exists, a material change goes through the cancellation and refund workflow. When the shop's address changes while a plan runs, nobody new joins until the shop confirms where they collect; the address published stays in the plan, and whoever joined keeps the one they agreed to and reads both (FQ176). (spec §10.1, §10.2)
- **T32. One payment model, one place for a buyer.**
    - Each Plan d'offre uses one payment model, deposit or full prepayment, for every participant.
    - Each buyer has at most one active place per campaign, for one piece or several, up to what its shop allowed (ADR-095, FQ160). It's one quote, one payment and one code for all of them: they're taken, left, refunded and handed over together. How many never changes: a buyer who wants another number leaves, and joins again while the plan is open.
    - One account takes three places in a plan without paying, then waits an hour, and holds two unpaid at once over all plans. Nobody joins a plan of the shop they work at (FQ174).

    (spec §10.1, §27, §40; F01)
- **T33. Checkout is a fresh quote and one attempt.**
    - "Payer" works from a fresh server quote: quote id, edition, branch, terms hash, payment model, how many pieces, amounts for them all, fees, currency and expiry. A changed term clears consent and needs a new quote.
    - Consent starts unchecked.
    - Tapping "Payer" locks capacity, holds one place for all its pieces or none, and creates one payment attempt with a unique provider reference.
    - A repeated tap, or another device of the same buyer, finds and reuses the unresolved attempt: one charge instruction, never a second debit prompt while one is unresolved.

    (spec §11, §30; ux §03, §11; F01; UX06)
- **T34. Only partner evidence confirms.** A participation counts, "Ton acompte est confirmé. Tu participes !" shows, a refund reads "remboursés" or "Remboursement confirmé", and a settlement is recorded only on authenticated partner evidence whose amount, currency, account and reference match. Redirects, screenshots, the client's callbacks and push receipts refresh the screen and confirm nothing. (spec §11, §15, §17, §30; F03, F04; UX08)
- **T35. A hold expires but proves nothing.**
    - The hold lasts five minutes in tests by default.
    - A timed-out hold releases its capacity, but never proves that a debit failed: the payment stays visible until reconciliation settles it.
    - A success whose message reached us within the place's five minutes, and before the close, keeps the place however late it's read; until then its pieces are nobody else's (ADR-109).
    - A success that arrives after its place has gone is given a free eligible place while the campaign is open with all of its pieces free, the terms match and the buyer has no other place. Otherwise it becomes a full-return obligation.

    (spec §11; F05)
- **T36. The close is serialized and immutable.**
    - One close per campaign, under the campaign's lock, from database time:
        1. a durable cutoff roster of confirmed places and still-owned holds, each by when its payment was proven to us (ADR-109), then frozen;
        2. a bounded verification window, ten minutes in the test fixture;
        3. one transaction that stores the eligible ids, N, the pieces they hold (ADR-095), the rules version, the outcome, the final price and a unique close id.
    - Success sets the price to the tier of the greatest threshold at or below N. Below the minimum, the campaign fails and confirmed upfront principal is returned.
    - Replays use the stored close.
    - A finalized price never changes. A later reversal or no-show never raises anyone else's price, and Studio can't edit it.

    (spec §12, §19, §40; F07, F08, F10, F11, F15)
- **T37. Full is a display state.**
    - "Full" can turn back to open when a place is released before the cutoff.
    - Available places and the confirmed count are separate figures, both in pieces, and unpaid holds affect only availability.
    - Only the final result says "Prix final".

    (spec §11, §12, §40; ux §03; F08; UX07)

## Money

- **T38. Whole F CFA, in separate buckets.**
    - Every amount is an integer in XOF, with its currency on the record.
    - Product principal, buyer fees, merchant fees and money paid at the counter are stored apart.
    - No floating point anywhere in money.

    (spec §13)
- **T39. The arithmetic is the spec's.** With final price P, deposit D and maximum M, each for one piece and times the pieces of the buyer (ADR-095):
    - a successful deposit leaves P − D to pay at pickup;
    - a successful full prepayment returns M − P automatically and leaves zero at pickup;
    - failure below the minimum, a merchant's cancellation, or an inability to supply returns all remaining principal;
    - a buyer's cancellation before the cutoff releases the seat, recomputes the provisional tier and creates a full-return obligation.

    Total recovery never exceeds the principal actually captured. (spec §13; F06, F07, F09, F12)
- **T40. The journal mirrors the partner.**
    - Double entry, balanced per currency, posted from immutable source events with unique ids, each line tied to a purchase or attempt.
    - For a deposit, only the partner-held part is mirrored; money taken at the counter stays in the commercial receipt and out of partner settlement.
    - Missing evidence keeps a liability open.
    - Closed records stay immutable; corrections are reasoned adjustments.

    (spec §16)
- **T41. A refund is an obligation first.**
    - States run due → submitted → pending → confirmed, or exception → verified retry or resolution. One not sent yet is cancelled if the partner takes the payment back first, since its buyer already has the money; taken back in part, it's made again for what remains.
    - Refundable principal is reserved atomically, and overlapping instructions are blocked.
    - A timeout queries the original instruction; a retry reuses its operation key.
    - A failed payment with no debit creates no refund; an unverified debit opens an investigation.
    - "Remboursement en cours" never reads as "Remboursé". A status lookup never creates a new instruction.

    (spec §17, §31; F12, F16; UX08, UX10)
- **T42. Settlement waits for eligibility.**
    - A dispute, a mismatch, a suspended merchant or an unresolved obligation blocks the affected payout, while other purchases settle under their own rules.
    - Payout lines are reserved before submission: one active instruction per payable amount.
    - A change of payout beneficiary needs re-verification and an audit event.

    (spec §16, §18, §32; F13, F14)
- **T43. No automatic forfeiture; no lone manual release.**
    - Automatic retention of a deposit stays off until a lawful no-show policy is agreed.
    - An exceptional manual release of money needs an independent approver. In the solo-founder pilot it stays disabled and is escalated to the partner (FQ23).
    - Routine rule-based refunds continue automatically.

    (spec §17, §19)
- **T44. No real money without a contracted partner.**
    - Paid joins run only against the simulated partner in `dev` until the partner's evidence is recorded, per payment model and network:
        - written terms;
        - the sandbox scenarios passed;
        - an authorized, controlled live debit, full refund, partial refund and settlement through the intended route.
    - Synthetic financial testing is labelled as such everywhere it appears.
    - An unpaid group reservation is never presented as a campaign pilot.

    (spec §15, §34, §39, §40; FQ21; ADR-009)
- **T45. Savings need evidence.**
    - Mes économies counts only completed purchases with dated reference evidence for an equivalent variant and condition, net of the buyer's fees.
    - A returned prepayment difference is the buyer's own money, never savings.
    - A buyer's budget is never the baseline.
    - A refund or cancellation corrects the record once.

    (spec §20; A13)

## Notifications

- **T46. Few, deduplicated, private notifications.**
    - One notification intent per recipient, event and purpose, with its delivery attempts recorded apart. One opportunity identity within each feature (its alerts, its requests or plans, and its section of Home), so the same match never pushes twice; nothing is deduplicated or notified across features (T66; FQ51).
    - Payment, refund, result and collection notifications fire on authoritative transitions only, and persist in the in-app history.
    - Opening any notification refreshes the object with current permissions.
    - Nothing restricted reaches a lock screen or a preview (T8, T13).

    (spec §5, §21, §31; ux §15)

## How it reads and feels

- **T47. French copy is exact.**
    - Tu for buyers; vous or a neutral verb for shops and Studio.
    - The product names exactly: "Trouve-moi ça", "Le Prix du Jour", "Les bons plans" (the tab: "Bons plans"), "Plan d'achat", "Plan d'offre", "Espace Pro", "Founder Studio", and "Mon Bro" as the app's name.
    - The UI/UX spec's strings, then the sample French of the December 10 specs (cat §5.2, ai §7.3) where the UI/UX spec has none, and each status's words only in that status ("Tu participes !" only after a confirmed place; "remboursés" only after the partner confirms).
    - Plain words a buyer can repeat at the counter. Strings are templates, never concatenated. Names, never inferred pronouns.
    - The copy lint runs on every string file.

    (spec §22; ux §23; brand p4)
- **T48. Amounts and dates have one format.**
    - Amounts as "15 000 F CFA": whole francs, groups split by a narrow no-break space (U+202F), and a no-break space before "F". Currency repeated on payment buttons and receipts.
    - A Plan d'offre may write "14 000 F" on its card, on its page and for the prices listed at checkout. The amount to pay now at checkout, money paid and money coming back keep "F CFA". « Payer mon acompte » may leave its sum to the large amount above it, as long as it's said by ear, and never when there are fees (ADR-086).
    - In the app, a price of the day may be written "14 000 F" where it stands in a list: Le Prix du Jour's lists, Accueil, Favoris and a shop's page (handoff 6, ADR-088). The page of one pack's prices, an alert and a reservation keep "F CFA".
    - A screen reader reads an amount followed by "francs CFA" ("Prix provisoire, treize mille cinq cents francs CFA").
    - French punctuation keeps its no-break space before "!", "?", ":" and ";".
    - Dates per T4. "Aujourd'hui à 09:05" is allowed for a confirmation made that day.

    (ux §03, §22, §23)
- **T49. Meaning never rides on colour alone.**
    - Price type, payment status, selection, availability and errors always carry words, with an icon where it helps. Each stays meaningful in grayscale.
    - Sunshine marks a Plan d'offre and its best price, and is no longer behind every provisional price (ADR-086). Pale coral marks buyer-authored Plans d'achat and interest. Forest is the action colour.
    - Coral #E05C48 never carries text at body size: its contrast is under 4.5:1 on every surface.
    - Text and background pairs meet the contrasts the UI/UX spec verified.

    (spec §22; ux §02, §22; brand p3; FQ9)
- **T50. Native first; Claude Code never designs.**
    - Platform controls and the brand's tokens only.
    - **One exception, Founder Studio** (the founder, 23 December 2026; ADR-066): the web lane builds it straight from the Studio redesign specification, the brand's tokens and its components, and settles the small visual details. No token, pictogram or picture is made for it.
    - Everywhere else, the founder's brand files and Claude Design's frames are the design. The UI/UX spec's renders are references for layout, hierarchy and copy, built in the brand's components.
    - Nothing in the product is drawn, generated or stock. The renders and their example photograph are never shipped. Catalog photographs are Studio-approved, with their rights recorded (T71); offer photographs of the actual item come from shops (ADR-006, ADR-046).

    (ux §02, §29; brand p5, p6; cat §4; studio §4)
- **T51. Usable by everyone.**
    - Touch targets of at least 48 × 48 points.
    - Text up to 200%: label and value pairs stack, buttons wrap, and numbers stay with their units. Branch names are never clipped.
    - Screen-reader roles and names, logical focus order, focus restored to the control that opened a sheet, and the first invalid field announced and focused.
    - Reduced motion means immediate changes, and live price ticks aren't announced.
    - WCAG 2.2 AA on the web, and keyboard-only workflows in Studio.

    (spec §22; ux §03, §22; UX11)
- **T52. Built for weak networks.**
    - A loading skeleton, then cached content, readable during refresh and labelled with its last refresh.
    - Text and thumbnails first; full photos on demand.
    - Drafts, filters and the original payment reference survive a restart.
    - Anything that touches money, stock, publication or code redemption needs a fresh answer from the server: offline, those actions are disabled, with the reason and a safe next step.

    (spec §22, §33; ux §08, §22; UX12)
- **T53. Home leads with the buyer's next action, and empty states are honest.**
    - Home's order:
        1. a pending payment, or a pickup due, when there is one;
        2. the greeting, Mes zones, search and the three ways to shop;
        3. Les plans d'offre, Les plans d'achat and Le Prix du Jour.
    - A thin category or zone shows an honest empty state, with its next action ("Demander le prix", "Élargir la recherche", "Effacer les filtres"). A filtered-empty list differs from a first-use empty one.

    (spec §3, §34; ux §04, §05, §22)

## Engineering

- **T54. Every write is one command.** In this order:
    1. reserve the idempotency receipt (for commands that create records, move stock or start money);
    2. check the version (`If-Match`) where the object is editable;
    3. take the locks in T24's order;
    4. read the clock after the locks;
    5. re-run the policy through the authorization module;
    6. write, with the outbox events in the same transaction;
    7. store the receipt and commit.

    The same key with the same body returns the original answer; the same key with a changed body answers 409. Two exceptions, whose receipts keep no answer: a retry of asking a pack's price (`createPriceInquiry`) answers with the same question as it reads now, so a private price its shop took back since isn't shown again; and a retry in Le Prix du Jour's search in words (its start, a message, a tap or its end) answers with the search as it reads now, so an old price isn't shown as today's and the buyer's words aren't kept.

    Every receipt, those two exceptions' included, is kept for 30 days after its command, or for one day when the command is a guided session's (FQ151, FQ98). An hourly job then deletes it, and from then on the same key is a new command. So whatever keeps a key on the phone longer needs its own guard against counting twice, as a conversation's message has, which keeps its key for good; and the 30 days stay longer than a Plan d'offre may run, 28 days (`docs/plans/stage-6-records-sweep.md`). (spec §28, §31, §32)
- **T55. Jobs are idempotent and never decide access.**
    - Each event carries `event_id`, type, aggregate id and version, `occurred_at`, correlation id and schema version.
    - Consumers record processed ids in the same transaction as their work. Jobs are claimed with leases and retried safely, and lag is measured.
    - Access never waits for a job: expired quotes and holds are refused by the read predicate, whatever the sweep's lag.
    - A failed external call is recoverable without holding a lock.

    (spec §25, §31)
- **T56. Partner events are kept, checked and replayable.**
    - The provider callback is authenticated per contract, stored once in a uniquely keyed inbox, and acknowledged only after durable receipt.
    - A worker validates amount, currency and merchant, and applies only a legal state transition.
    - Out-of-order or conflicting events query the partner's own record and keep both observations. An unknown status opens an investigation.
    - Raw evidence is restricted, with a redacted operational view.

    (spec §15; F04, F13)
- **T57. Secrets stay out** of the repository, the app and web bundles, logs, PRs and the journal. The app holds only identifiers and the API's base URL; anything in an `EXPO_PUBLIC_` or `NEXT_PUBLIC_` variable is public. (spec §25; `docs/TECH-DESIGN.md` section 11)
- **T58. Checks only get stronger.**
    - Logic changes come with tests. Never weaken a test, a check, a lint rule, the privacy matrix, the leak scanner or the journal tools to get a PR through.
    - CI configuration (`.yamllint.yaml`, any `.gitattributes`, `.github/`, `.claude/`, `tools/ci/`) changes in its own PR, with only the logs `docs/DECISIONS.md`, `docs/LIMITATIONS.md` and the journal (`docs/JOURNAL.md`, and its Markdown files under `docs/journal/`, ADR-037) beside it.
    - The one exception is the starter-pack PR that creates the repository.
- **T59. Migrations expand, migrate, contract, and snapshots survive.**
    - Add fields compatibly, backfill, validate counts, and deploy reads before removing anything.
    - A destructive change waits for the founder's own yes in the thread that does it. Never edit a merged migration.
    - Accepted terms, labels and addresses live in snapshots and archived lookup rows, so a catalog merge, a branch move or a zone change never alters an existing agreement.

    (spec §2, §26, §33; `CLAUDE.md`, "Git")
- **T60. Test data is synthetic.**
    - No real buyer's, shop's or payment's data goes into `dev`, fixtures, snapshots, logs or evidence.
    - The founder's own test accounts on `dev` add only test content.
    - Fixtures use the specs' illustrative names and amounts, and the labelled missing-photo state instead of product photographs (FQ19).

    (spec §36; ux §28; ADR-016)
- **T61. Expo Go compatibility until the store switch.**
    - Until Stage 5, the app uses only modules that Expo Go already contains, at the SDK that the stores' Expo Go supports. No custom native code, and no config plugin that changes native files. CI checks the dependency list.
    - Push, universal and app links, the app's own icon and name, and anything else that needs native configuration wait for the store builds.
    - Native speech recognition needs a module that Expo Go doesn't include, so it comes with Stage 5's builds; cloud transcription, recorded with `expo-audio`, which Expo Go includes, works in Expo Go (ADR-049).

    (ADR-007; ADR-049; FQ5)
- **T62. What V1 leaves out stays out.**
    - Standalone Déstockage, Bons plans du jour and La Force du Nombre are outside V1, and nothing of theirs is built.
    - Nor the AI specification's non-goals (ai §1.2): no open chatbot, universal cross-feature AI search, cross-feature recommendations, Mon panier, basket optimization, price history, AI image recognition, continuous voice conversation or spoken answers.
    - Public general-purpose merchant listings were among them until the founder asked for « Mes boutiques » (31 December 2026, ADR-099): the shops of a buyer's zones, each with its page, and the news of those they follow. No post, like, comment, public number of followers or ranking of shops comes with it.
    - The screen ids B13, B14, M10 and W02 are retired and never reused. Buying plans keep identifiers distinct from merchant plans.
    - Historical clearance reservations, if any exist, keep their accepted terms, receipts, refunds and support.

    (spec §1, §29, §37; ux §24 to §27; ai §1.2)
- **T63. No third party sees personal data without approval.**
    - Each service or SDK that would see personal data needs the founder's approval first: crash reporting, analytics, SMS, push, maps, the AI provider. `docs/TECH-DESIGN.md` section 11 lists the approved ones and what each sees.
    - AI guidance and voice keep a manual path, and never authorize publication, spending, refunds or stock changes (T67).
    - The AI provider, Cloudflare Workers AI, is approved by the founder for `dev` with synthetic text and recordings only (FQ59, 11 December 2026). No real person's text or voice, the founder's own included, reaches it before counsel's review of its retention, processing location and terms (FQ22; ai §16.1), but for `dev`'s published catalog and the local words approved in Studio, which the evaluation may send whoever typed them (FQ103, 22 December 2026), and `prod` needs the founder's own yes.

    (spec §25; ai §16.1; FQ11 to FQ14; FQ22; FQ59)

## Catalog and AI

From the founder's two specifications of 10 December 2026 (ADR-043; `docs/plans/ai-catalog-r1.md`).

- **T64. The catalog names what is bought.**
    - Every request and Plan d'achat names a published catalog family or exact variant, and every retail quote and Plan d'offre an exact variant or an approved generic saleable entry, each with its version. A buyer's text and photos describe it; they never replace it.
    - One exception, the founder's of 30 December 2026 (ADR-094, FQ159): a request for a product the catalog doesn't know names none. It keeps the buyer's own words and the category they chose. What a shop offers on it is an exact variant like any other, so what's bought is named all the same.
    - Only Studio publishes, versions, merges and archives identities. A materially different model, pack or specification is a new identity, never an overwrite.
    - A referenced catalog record is never deleted: it's archived, or merged with a mapping, an audit and a recheck (cat §11.1).
    - No model creates an identity, an alias or a compatibility relation.
    - A pending submission grants nothing. Only its submitter and Studio read it and its reference photos (through T14's short-lived URLs); duplicates are grouped inside Studio without showing one submitter's details to another (cat §6.2, §12, §13.1).

    (cat §2, §6, §11.1; ai §6.1; AI-03; CAT-04, CAT-07; FQ53 to FQ55)
- **T65. Only a registered, compatible product opens demand.**
    - A branch sees or acts on a request, a Demander le prix inquiry or a Plan d'achat opportunity only when cat §8.1's predicate holds: an approved merchant, an active branch whose address Studio has examined (with the shop's file, or on its own when it was added later: FQ146) and whose zone the demand accepts, open demand, and an active registration at that branch of an eligible catalog version, compatible with the demand's identity, satisfying every mandatory attribute and its condition, and not unavailable.
    - **A request may reach a category's shops, only when its buyer says so** (the founder, 30 December 2026: « if the requested product is not found give the option so the buyer can send that request to boutiques in that category »; ADR-094, FQ159). Two cases: no branch in its zones holds the terms above for the product it names, and the buyer sends it to those of the product's category, or of one above it; or the catalog doesn't know the product, and the buyer sends their own words to a category they choose. The same predicate then also takes a registration of any product of that category or of one under it. Every other term stays: the merchant, the branch, the zone, the switch, an active registration, its condition, not unavailable. What the request requires of its own product isn't asked of another one. A shop that lists no product of the category sees nothing.
    - The server never widens a request by itself: sent while a branch holds the terms for the product, it reaches those branches alone, whatever category was named. Once its buyer has sent it to a category's shops, it stays theirs until its product changes, in the zones added later too. A Demander le prix inquiry and a Plan d'achat never reach a category's shops.
    - Categories by themselves, shop types, pending or paused registrations, unverified attributes and similarity scores grant nothing.
    - **Where it's checked:** one function in the authorization module (T6), at every surface that shows or acts on demand: notification, list, search, detail, attachments (a short-lived URL is issued only after it), threads, revision notices, the AI merchant modes that load a request, a Plan d'achat's zone demand view, offer draft and submission. A shop's offline copy of Demandes is replaced by each refresh, and an id it no longer may read is dropped. It's checked again when a registration, zone, demand, catalog version (an edit, merge or archive), merchant's approval or suspension, branch status or participant (a withdrawal or commitment) changes.
    - An unauthorized id is NOT_FOUND like any other (T7). Retrieval only proposes candidates; the predicate decides.
    - Unknown stock may see demand, but is confirmed before an offer. For a Plan d'achat, the predicate holds per active, uncommitted participant, and distinct eligible participants are counted, never zones summed (T12). Committed is having paid for an offer that answers that plan; a place still being paid is a competitor's business (T10), and changes no count. The plan's creator, the one person named, is always counted (ADR-112).
    - A notification always carries minimal content, never a request's details, and its deep link is authorized again when opened (T13, T46; ai §14.2; cat §8.3).
    - An offer or commitment already made keeps its transactional access under the marketplace's existing rules: the request revision its offer answered and its thread, so its reservation and pickup can complete. A branch that lost eligibility sees no later revision; its offer then leaves the buyer's comparison as FQ69 says, and that access grants nothing new (cat §8.3; T26; FQ69).

    (cat §7.2, §8, §11.2; ai §6.3, §7.2, §8.2, §9.3, §14.2; AI-04; CAT-01 to CAT-03; ADR-045, ADR-094; FQ146, FQ159)
- **T66. Three features, three scopes.**
    - **Kept apart:** Trouve-moi ça, Le Prix du Jour and Les bons plans keep their own results, drafts, sessions, budgets, temporary zones, clarification history and notifications.
    - **Shared:** only the published catalog, the language and the permanent zones.
    - **No cross-feature results.** None shows, matches, suggests or notifies anything of another from a buyer's intent. A request's results are its private offers; Le Prix du Jour shows retail quotes; plans appear only inside Les bons plans.
    - **One exception, the founder's (30 December 2026, ADR-094):** Trouve-moi ça's search first lists the products shops already list at the buyer's price or below, by Le Prix du Jour's one rule of what counts (T2), and the same reservation. Nothing else of Le Prix du Jour's is there (its alerts, favourites, inquiries, sessions), nothing of Trouve-moi ça's is in Le Prix du Jour, and no request goes out but on the buyer's own tap.
    - **A shop's page and « Mes boutiques » show that shop's prices of the day and plans together** (the founder, 31 December 2026, ADR-099), because the buyer opened or follows that shop, never from what they look for: no request, search, alert or plan of theirs is read there, and each line opens the feature's own page.
    - **Home's search starts Trouve-moi ça** (FQ52, decided 11 December 2026).
    - **Opening Les bons plans costs no inference;** only an explicit search, creation or question inside it does.

    (ai §1.2, §3, §7.1, §7.2, §8.2, §14.2; cat §7.1; AI-02; CAT-09; FQ51, FQ52, FQ159; ADR-094)
- **T67. AI proposes; the server decides.**
    - **No commercial action.** AI routes work inside the mode the server binds to the route and the session, never one the client or the model supplies. They can't publish, join, reserve, charge, refund, settle, move stock or change zones; the person's explicit action goes through the feature's existing endpoint, which checks everything again.
    - **Every output is a proposal:**
        - it's validated against the mode's allowlist, the category schema, types and ranges before it's merged, and every id it names must be in the set the server gave it for this actor and mode, through the authorization module (T6): an id outside that set is an invalid output, answered exactly like an unknown one, never looked up;
        - it's rendered only through approved native components and French templates, never as free text, links or commercial prose;
        - an invalid output gets one controlled repair, then the manual form. In Trouve-moi ça, Mes produits and Le Prix du Jour's search, after that repair, what stands of the fuller of the two answers is used instead: each fact checked on its own and against the person's own words, the rest left out, and the person asked what they meant, unless all that was left out is what a pack weighs or holds, under a key its category doesn't have. The manual form stays for an answer with nothing that stands, and for the private offer (ADR-069).
    - **No silent changes.** A confirmed value is never silently overwritten, and an inferred one stays unconfirmed until the person confirms it. A stale session version is refused, and a response that arrives after the person navigated away is discarded.
    - **Computed, never inferred:** taps, sorting, prices, stock, memberships, counts, tiers and payments.
    - **No bypass.** No prompt, model setting, prompt editor or Studio role can bypass a feature, eligibility or payment rule (ai §16.2, §17).

    (ai §2.1, §3.1, §4, §5.1, §12, §13.1, §16.2; AI-01, AI-07)
- **T68. AI sees only what its task needs.**
    - **Never:** no phone number, payment credential, identity document, competing offer, or other person's data beyond what the actor may already read through their own projection (T9), reaches a model. Before any provider call, the server removes from the text whatever looks like a phone number, an email address or another contact detail, with the same patterns as T14's warning; a merchant mode receives the request as that branch's projection shows it, never the buyer's budget or identity.
    - **Budgets:** a buyer's budget appears only in that buyer's own session, and never in a merchant mode.
    - **Untrusted input:** descriptions, transcripts and catalog text are data. No instruction in them is followed, and no tool runs from them.
    - **Keys:** provider keys stay on the server, and the provider is reached only through its adapter.
    - **Caches and logs:** caches are scoped to the user and the session, never shared across people; logs, analytics and usage events keep sanitized measures, never raw input text, transcripts or audio (T13).
    - **The leak scanner** reads what the fake adapter received in every test, for the fixtures' sentinels (a phone, another buyer's budget, a pickup code, a document reference).
    - **Studio's usage and unmet-demand pages** (S02, S13) show aggregates only: no individual search, transcript, budget or buyer (ai §17; cat §3.1). Its quality pages (user corrections, unresolved categories, policy rejects, regression samples) show de-identified records to Studio admin only, and a real person's sample only with that person's consent (ai §17, §18.1).
    - **The provider** isn't approved by a default: it needs the founder's explicit yes (FQ59, given for `dev` with synthetic data on 11 December 2026), and no real person's text or voice reaches it before counsel's review (FQ22), but for `dev`'s published catalog in the evaluation (FQ103; T63).

    (ai §2.2, §15.1, §16, §17; cat §13.1; T8, T13, T63)
- **T69. One model per role, and AI can be switched off.**
    - **Models:** one language, one embedding and one cloud speech model in production. A new one replaces the old only after evaluation, and every call records the model and prompt versions.
    - **Off switches:** each inference workflow has a kill switch (S14) and budget alerts at 50, 80 and 100 % (FQ63). Without AI, manual forms, catalog keyword search, ordinary plan lists and every transaction keep working.
    - **No quotas:** no AI credits or daily search quotas for legitimate use. Abuse is rate-limited.

    (ai §2.2, §15, §17; cat §13.2; AI-05, AI-06)
- **T70. Voice is consented, editable speech-to-text.**
    - **Where it runs:** on-device recognition only where the device proves support; otherwise cloud transcription, after disclosure and consent.
    - **Recordings:** 30 seconds at most (FQ60). Kept in private storage (T14) only while processed, deleted after processing, and within 24 hours after a failure; deleting Mon Bro's copy is not proof of the provider's deletion, which counsel checks with the provider's terms (ai §16.1; FQ22). A transcript is read only by its owner and the server, for its draft's or request's life.
    - **The transcript** is editable. Price, quantity, units, brand and reference are confirmed before use; ambiguous speech never becomes a critical filter.
    - **Speech-to-text only:** no voice assistant, no spoken answers, no translation. A shop's recording on its own product (ADR-092) isn't this: buyers hear it as recorded, and nothing transcribes it.

    (ai §1.2, §11, §16.1; AI-01, AI-05; ADR-049)
- **T71. Catalog photographs are approved, labelled and honest.**
    - **Public images:** catalog, plan, share and link surfaces show only Studio-approved images with a recorded rights basis, classified exact or representative. A representative one says so, « représentative », on the photo and to a screen reader; an exact one, a photo of the product itself, bears no label (ADR-091).
    - **Private evidence:** a shop's or buyer's upload stays private, but for what a shop shows of itself: its page's photos (ADR-056), and at most three of its own of a product it sells new (ADR-104). Buyers find those beside that shop's price of the day alone, said to be the shop's; never as the product's own picture, in the catalog or in a search's results, nor on a plan, a share card or a public web page. An offer's actual-item photos are read only by the request's buyer and Studio, through T14's short-lived URLs, shown apart from the official image and labelled. A shop's or buyer's photo becomes an official image only through Studio's approval with its own rights basis.
    - **Not a guarantee:** an official photo never stands for the actual item's condition, stock or warranty.
    - **Never** scraped, generated or drawn (T50).

    (cat §4; AI-03; CAT-04, CAT-08; ADR-046, ADR-091, ADR-104; FQ56, FQ156, FQ168)
- **T72. Commitments keep their snapshot.**
    - An offer, a retail quote, a reservation and a Plan d'offre with its payments keep the product version, name, attributes, condition and image reference agreed at confirmation.
    - A catalog edit, merge, archive or revoked image never changes an agreed identity, term, price or payment. A revoked image gives way to another approved one, or to the placeholder.

    (cat §4.3, §11.1; T59; CAT-08, CAT-11)
- **T73. Proposals stay factual.**
    - Offer and plan proposal cards are uniform: the same fields in the same order, and no "Ce qu'il faut savoir", AI summary, preferred merchant, badge or subjective brand ranking.
    - Sorting is the buyer's, in receipt order by default (FQ61).
    - The lowest price shown is called that, never a nationwide lowest; its French words follow T47. A count says what it counts and comes from records.

    (ai §7.3, §8.3, §9.3, §10.2; AI-08)
