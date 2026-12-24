# Stage 3, slice 4a: the packs followed and their prices (B10, B11)

Branch `app/st3-compare`, from `main` once M08 (`app/st3-shop-prices`), handoff 6 (`app/st3-handoff-6`) and the Lab's room (`app/st3-lab-room`) are on it. Built on the api lane's contract, part 1 (`api/st3-contract-prices`): `listDailyProducts` and `compareDailyPrices`. The plan of the stage: `docs/plans/stage-3-app.md`, section 4.

**Sources:** ux §08 (B10, B11); spec §6; cat §9.1, §9.3; T1, T2, T4, T7, T9, T14, T17, T19, T48 to T52, T64, T66; FQ51, FQ68; A06, CAT-07; ADR-067. Frames: handoff 6's F02 to F04, with D8, D13 and D14 of its check.

## What a buyer sees

- **Le Prix du Jour** (B10): the zones, « Quel produit cherches-tu ? », then every pack followed, one line each: its photo's place, its title, « 3 boutiques · dès 14 000 F », « 1 boutique · 16 500 F » or « Aucun prix récent ». The whole line opens the pack.
- **A pack's prices** (B11): the pack, the zones, « 3 boutiques · 14 000 à 15 000 F CFA », « Prix en boutique », then each shop: its name and zone, its price, « En stock · confirmé aujourd'hui à 08:40 » and « Voir la boutique ».
- **No price:** « Aucun prix récent dans tes zones. » and « Élargir mes zones », which adds the city's other zones to this visit's comparison and leaves Mes zones as they are (T17). Once some are added, the same link changes them.
- **A format not followed:** « riz 5 kg » with only sacks of 25 and 50 kg followed reads « Ce format n’est pas suivi. Voici les autres. », then those packs. « 5 kg » never finds « 25 kg ».
- **« Proposer ce produit »** (FQ68), when what's typed isn't followed or not in that size: the same short form as Trouve-moi ça's, on the words typed. Recherches shows it apart, under « Produits proposés pour Le Prix du Jour »; once Mon Bro adds the product, « Voir Le Prix du Jour » opens it there. Being in the catalog doesn't mean its prices are compared, so none are promised: its page says when Le Prix du Jour doesn't follow it. A guest reads that it needs an account.
- A guest reads all of it in the zones kept on the phone (T19), and is asked for zones when there are none.

## What isn't there yet

Each comes with its slice, and no page promises it before: « Demander le prix » (5), « Réserver » (7), the alert (8), the heart (9), words understood and voice, with the microphone (10). Accueil keeps « Bientôt » until slice 4b opens the way in. So this slice ships pages reached only by their address: `/prix-du-jour`.

## How it's built

- **Reads** (`src/api/daily.ts`): two public reads, whitelisted field by field (T9). The list reads every page of packs (at most ten of 100: Studio follows them one by one), so typing shortens it on the phone, with no connection too, and the words go nowhere (T14), unless the buyer proposes that product to the catalog team.
- **Guards** (`src/api/shapes.ts`): a pack has a lowest price exactly when a shop has one; a comparison's count, range and prices agree, cheapest first; no price for a pack not followed. An answer that disagrees with itself is no answer.
- **The 24 hours** (`src/daily/dayWords.ts`, `src/daily/DayFlow.tsx`; T1, T2): each price counts to its last instant and not at it, by the server's clock (`useServerNow`), and the count and the range are those of the prices left. The page then reads the server again, once, and says aloud that a price left. The clock (`src/requests/CompareFlow.tsx`) takes the longer of what the phone's clock and its steady counter say has passed, so a phone set back an hour keeps no price past its last instant. On the list, a lowest price past its instant reads « Prix à actualiser », because the next one isn't known.
- **An answer changed in memory keeps its age** (T1; `src/api/query.ts` `changeKept`): a question asked about an offer, a shop's first message about a request, or a review published, renewed the answer it changed and not the server's time in it, so the page's clock went back: an offer past its validity could read as open until the next read, and a shop could be let choose a validity already past. M08 had the rule for itself; they now share it.
- **Offline** (T52): the last read of each, with when and « Ces prix ont pu expirer. ». Kept on the phone: both lists, public and the same for everyone in those zones. A copy dated later than the phone's own clock is dropped when the app opens (`src/api/cache.ts`): its age can't be known.
- **The zones** (`src/daily/zones.tsx`): the buyer's or the guest's, with those added in the pages' own stack, forgotten with it. Once some are added, the zones' line and « Élargir mes zones » stay on every state, so what is compared is always said.
- **The search field's hint** wraps instead of being cut at 200 % or on a narrow phone, in B10, Mes produits and Confirmer mes prix alike (`src/ui/TextField.tsx` `SearchField`, T51), found on the shots.
- **A product proposed** (`src/requests/SuggestFlow.tsx`, `app/proposer-un-produit.tsx`): `suggestCatalogProduct` with `feature: "daily_prices"` (PR #334's contract), read back to word each of its states without a search to publish. Trouve-moi ça's draft on the phone is neither shown nor written (T66). One whose answer the buyer didn't see is held in memory (`keys.proposing`): the same words proposed again open on it, not confirmed, and « Réessayer » sends the same key (T54).
- **Only the page in front reads:** a list under a pack's page asks the server nothing until it's back in view.
- **A pack merged** opens the one it became (T64). One not followed and one not there say the same thing (T7).

## Decided here

- « Marque à préciser » has no page: each brand is its own line (the stage's plan, section 2).
- The photo's place is 92 points wide, for « Pas de photo » at the app's smallest size (D14); at large text the lines have none, and B11's head has it under the title.
- « Voir la boutique » opens B31, the shop's public page: address, hours, reviews.
- A shop's line has no « le moins cher » mark: the order says it, and nothing recommends a shop.
- Past four zones, the line names three and counts the others.

## Tests

`tests/daily.test.tsx` (the pages, over the fake API), `tests/day-words.test.ts` (the words and the last instant), `tests/api-shapes.test.ts` (the contract's own examples and what's refused), `tests/api-cache.test.ts` (what the phone keeps), `tests/threads.test.tsx` and `tests/lead-thread.test.tsx` (the clock after a message), `tests/propose.test.tsx` (a product proposed, from the list to its prices). They cover A06 on a fake server clock, CAT-07, the count and the range equal to the rows shown, no field beyond the whitelist, T17, T66.

## The Lab

Thirteen states: B10 / Produits, Format non suivi, Aucun produit, Sans zone; B11 / Plusieurs prix, Un seul prix, Aucun prix, Élargir mes zones, Cache hors ligne, Non suivi, Lecture impossible; B08 / Produit ajouté, prix du jour, and Recherches with a product proposed.

## Review

One fresh subagent read the slice on 24 December 2026, before the branch was opened: 2 must-fix, 5 should-fix, 4 small.

- **Must-fix:** a phone's clock set back kept a price in view past its 24 hours (the clock and the restored copies, above); « Proposer ce produit » sent a suggestion the server would file under Trouve-moi ça (taken out, then back once the server told them apart: the second reading, below).
- **Should-fix:** the added zones went unsaid on the pages with no price; the list read again under a pack's page; the suggestion's draft; « 5 kg » found « 25 kg »; the tests missed the restored copy, the failed second read and the merged pack.
- **Small:** the server's time is the last page's, not the first's; a comparison's range must be its first and last prices; a change said aloud once; a list's count of shops can't tell when it stops being true, because the contract gives only the lowest price's last instant. That last one waits for `counted_until` (`api/st3-contract-inquiries`); until then the line's lowest price says « Prix à actualiser » at its own instant.

A second fresh subagent read « Proposer ce produit » and the clock's rule the same day: 2 must-fix, 3 should-fix, 7 small.

- **Must-fix:** a number in an answer to Studio was said under « Trouve-moi ça » for a product of Le Prix du Jour; « Voir ses prix » promised prices the pack's page could deny (now « Voir Le Prix du Jour »).
- **Should-fix:** leaving the form lost the key, so the same product could go twice; one product proposed took « Créer une recherche » off an empty Recherches; a shop's first message turned its own clock back.
- **Small, fixed:** the form's way back named a search; two quick presses opened two forms; two lines said twice or about shops never asked; comments no longer true; Recherches' section had no preview. **Kept:** a guest reads that it needs an account, as in Trouve-moi ça; a list kept on a phone before another phone sent such a proposal words it as a search's until its next read.

## Not verified before the branch is pushed

The real server (the api lane's slice), the Android shots at 390 and 320 points and 200 %, and the pages on a phone.
