# A request to the shops of a category

Api lane, 30 December 2026. The second part of ADR-094; the first is `docs/plans/stage-6-listed-first.md`. The founder, the same day at 21:09 UTC, in the project's chat:

> And if the requested product is not found give the option so the buyer can send that request to boutiques in that category.

and, of a request sent although shops list the product:

> buyers requests are sent to merchants when their requested price is below what merchant listed and decides that he wants his request to be sent to merchants

They chose « Build it this way » at 21:21 UTC on the app lane's six pages, whose card named both changes of rule, and « Keep it private » at 21:18 UTC on « Show shops the price a buyer is asking for? ».

Sources: those answers; B05, B07, B08, M05, M06, M10; T1, T6 to T10, T24, T26, T54, T59, T64, T65, T68; FQ55, FQ69, FQ82, FQ83, **FQ159**; ADR-045, **ADR-094**. The screens are the app lane's.

## Whom a request reaches

| What is asked for | Who has it in the buyer's zones | Whom the request reaches |
|---|---|---|
| A product of the catalog | At least one shop | Those shops alone, as before, whatever category is named |
| A product of the catalog | No shop | Nobody (NO_ELIGIBLE_BRANCH), unless the buyer sends it to a category: the product's own or one above it |
| A product the catalog doesn't know, in the buyer's words | | The shops of the category the buyer chooses |

A category's shops are the branches with an active, available registration of any product of that category, or of one under it, in a condition the buyer accepts. Every other term of T65's predicate stays: the merchant's approval, the branch's own check, its zone, the switch. What the request requires of its own product isn't asked of another one.

## The database (migration 0109, expansion only)

`app.intent_revision` gains
- `wanted`, the buyer's words, in place of `entry_id` and `entry_version`, which may now be empty: exactly one of the two, by a check;
- `category_id`, the category it reached, if it reached one;
- `wants_cheaper`, false unless every price listed was above the budget as it was written.

`app.matching_registrations` and `app.eligible` gain a form with a category. The form there was calls the new one with none, so its callers, the running server among them, read what they read before. It stays one function (T65): no other place asks what a category's shops are. It reads the branch's own terms first, once, and its registrations only when the branch passes: a category can hold everything a shop sells, and a shop asks for its whole list of requests at once. At a shop with 500 products of one category, one question takes 3.5 ms where the first draft took 45, and a page of 50 such requests 0.4 s where it took 2.2; a request that names a product costs what it did (1.5 ms).

## The contract

- `previewIntent`, `createIntent` and `updateIntent` take `product` **or** `wanted`, and `category_id`. Both or neither is INVALID_REQUEST naming the one to fix. A category that isn't the product's or above it is INVALID_REQUEST; one that isn't offered, with `wanted`, NOT_FOUND.
- The preview adds `category`, when no shop has the product: the narrowest category that has shops, with how many. The buyer reads it before anything is sent.
- A request and its lead say which `category` they reached. `product.kind` may be `wanted`: its title is the buyer's words, and it has no entry, version, brand or photo.
- A lead says `wants_cheaper`, always.
- A lead's `matches` are what the shop may answer with. A category may hold hundreds of a shop's products, so a request that reached one names five in the list and fifty on its page: what the shop already offered, the product asked for, then by title. The others may be offered too, from the shop's own list.

## The rules

- **Never by itself.** Without `category_id`, a request nobody can answer is refused as it was. An app of before this change sends none.
- **It stays with its product.** An edit that keeps the product, or stays in the buyer's words, keeps the category: shops already asked aren't dropped because one of them has since listed the product, and a zone added later brings its shops of the category too. Another product starts again from its own shops.
- **A category named while shops have the product changes nothing,** and makes no revision by itself.
- **A shop answers** with the product once it lists it; with another product of the category only when the buyer accepts alternatives, marked so (FQ82); and to a request in the buyer's words with any of them, which names what it sells. A shop with nothing it may offer yet still reads the request: listing the product is its answer. The guided offer waits until it has.
- **Told as others are.** A shop that starts listing something of the category is told of the open requests that reach it, and one that stops no longer reads them (T46, T65).
- **What a shop reads of the budget is one word** (T8): this buyer wants it for less than every price listed in their zones. It's worked out when the product, its requirements, the condition or the quantity are first asked for, from the same prices as the search (`app.prices_counted`), and kept: a revision that asks for the same thing, a new warranty say, says the same, whatever the budget became. Read live, it would tell every shop when a rival's price or the buyer's budget moved. It says nothing for a used product or for one in the buyer's words, which have no listed price.
- **The buyer's words reach the shops asked, and no model.** An offer's guidance names such a request by its category (T68).
- **A product archived since** closes its request to everyone, category or not, as before (cat §2.3).

## Tests

- `tests/src/authz/eligibility.test.ts`: the predicate with a category, each of its terms failing in turn.
- `tests/src/requests/category-requests.test.ts`: who is asked, and who never is; the narrowest category; alternatives; a shop that starts, stops and lists, or that a new version lets answer; the buyer's words from the preview to a reservation; long lists; edits and renewals; what a shop reads of the prices, at the franc, and what never moves it.
- `tests/src/db/requests.test.ts`: what a revision may hold.
- `tests/src/requests/offer-guidance.test.ts`: the model never reads the buyer's words, and no offer is guided while the shop has nothing to answer with. `tests/src/support/cases.test.ts`: a case about such a request is named by them. `tests/src/requests/moderation.test.ts`: Studio reads, dismisses and removes a reported one.
- The privacy matrix: a request in words planted for its buyer and the category's shops, read at each of the catalog's seller roles. The one whose product lacks a required attribute is now asked, by its category; the others, one term short each, still read nothing.

## The other lanes

- **The app lane's pages** (ADR-094's six drawings) come after. Until then the app reads both shapes and creates neither: its own small change for that is in this branch, from that lane.
- **Studio** opens a reported request in the buyer's words (S05), from the web lane, in this branch too.

## Left for later

The buyer's words stay in their request's revision for good, as its description does: what an account's deletion erases of a request is decided with it, not here.
