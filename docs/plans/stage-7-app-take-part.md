# Stage 7, app lane, slice 5: paying for a shop's offer from a Plan d'achat

Screens B34 (« Ajouter une zone »), B16 and B17. The plan it follows is `stage-7-app.md` (section 3, item 7), approved by the founder on 2 January 2027 (ADR-114). Built on the contract's examples and a fake server that answers as the api lane's #637 does (`createCampaignQuote` with `buying_plan_id`, ZONE_NOT_ACCEPTED): the switch `buying_plans` is off on `dev` until this is on `main`, then on with the founder's yes.

## What a buyer sees

1. **A shop's answer opens its Plan d'offre**, the page that exists. Its address also names the Plan d'achat it came from.
2. **The shop is in their zones for this plan:** nothing new. « Je participe » opens the review, without a word about zones, wherever Mes zones are.
3. **The shop is in another zone of the plan:** the page says « Retrait à Ouaga 2000, en dehors de tes zones pour ce plan. » « Je participe » first asks, in the page, « Ajouter Ouaga 2000 à ce plan ? », with the shop's address and « Tes autres zones ne changent pas. »
   - « Ajouter cette zone »: back to the same page, which says it's done. Paying is a press of its own, on its own review (ux §09).
   - « Garder mes zones »: nothing changes, nothing is sent.
4. **Anyone else** (not in the plan, a shop that left its zones, an offer that doesn't answer it): the page and its question are those of any Plan d'offre (T7).
5. **After paying**, « Voir le plan » and the way back lead through the offer to the Plan d'achat, which says where the payment stands, and « Tu participes » once the partner confirmed it (T34).

## How it holds

- **For this plan alone** (T18): one zone more, sent with the version read. Changed from another phone meanwhile, theirs are read again and the zone is added to those; someone who left meanwhile isn't put back in.
- **The server has the last word:** it judges the zone as it quotes and again at « Payer ». One taken out meanwhile says so in the review, whose way back leads to the question.
- **Nothing is sent twice for a lost answer** (T54): the plan is read again, and says whether it was added.
- **Nothing waits for a connection** (T52): the question holds its button and says why.
- **A guest** signs in and comes back to the same page, the Plan d'achat still in its address (T19). Only an id goes through, checked as the others are.

## Left for later

The shop's answer (slice 6). A product proposed from a plan reads as a request's until the contract has its word on `main` (`docs/LIMITATIONS.md`, 2027-01-02).

## Tests

`tests/buying-pay.test.tsx` (17), with `joining`, `paying`, `plans`, `buying-*` and the Lab's own.

## Pictures

Two states more in the Lab, at 390 and 320 points and 200 % text: `B34-ajouter-une-zone`, `B34-zone-ajoutee`. It then holds 997 of its 1,000: 3 are left for slice 6.

## Review

One fresh subagent, on 2 January 2027, on the first commit: no must-fix, 5 should-fix, 3 nits, all fixed, each with its test where it changes what's done.
- **Should-fix:** « ajoutée » stayed on the offer after paying; a second press went round the server's wait; « Les conditions du plan » lost the Plan d'achat on the way back; the spec's exact words, « Ouaga 2000 ajoutée à ce plan »; the fake server took a payment the real one refuses, once the buyer had left the plan.
- **Nits:** until the plan is read, nothing is said of zones and « Je participe » waits; someone who left the plan elsewhere is told; a test's title said more than it proved.
