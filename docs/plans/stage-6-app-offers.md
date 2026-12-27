# Stage 6, slice 2: « Bons plans » and a plan's page, to read (B15, B16)

Branch `app/st6-offers`, from `docs/plans/stage-6-app.md` (section 4, slice 2). Sources: spec §10.2, §10.3, §11, §23; ux §03, §10, §11; ai §10.3; cat §10; T1, T4, T7, T9, T18, T19, T28, T30, T31, T36, T37, T39, T44, T47 to T53, T66, T73; UX05's first half, UX07. Frames: handoff 8's F02 to F04, with the differences of `docs/design/handoff-8/check.md`.

## What a buyer sees

1. **Bons plans, Plans d'offre.** The plans of their zones, the soonest to close first, in the server's order. On each line: the photo, the product, the shop and its zone, « Prix collectif provisoire », « Maximum », what is paid now, « 17/30 paiements confirmés », until when. A plan that's full for now says so before its end. None: the empty page as it is today.
2. **The plan.** The product with its condition, its warranty and its shop. The price now on sunshine, the count, « Encore 3 pour atteindre 12 000 F CFA », the ladder with « Maximum », « Actuel » and « Objectif » in words. What is paid now, until when, when to collect, what too few buyers do.
3. **« Les conditions du plan »,** on a page of its own: seven short answers made from the plan's terms.
4. **A plan that takes nobody new** says it first: full for now (with what may happen), suspended (never why), opening later, ended, its last payments being checked, minimum not reached, cancelled. A plan that succeeded says it's over and shows « Prix final », « Prix fixé le 4 décembre à 18:06. » and how many made it.
5. **Outside their zones:** « Retrait à Pissy, en dehors de tes zones. » The question about it comes with the review before paying (slice 3).

Accueil's « Bientôt » and a shop page's « Aucun Plan d’offre actif » go, since they would become false; the shop's own preview of its page loses the same line.

## What isn't there yet

- « Je participe » and its bar: slice 3, with the page it opens. Until then what is paid now stands on the page, under the ladder.
- « Partager »: once W01 answers on `dev` (slice 11).
- The buyer's own place: slice 5. Plans on Accueil and on a shop's page: slices 5 and 11.

## Decided here

- **« Prix final » before the end.** Handoff 8 has « Tu paies le maximum ; la différence avec le prix final te revient. » on a plan still running. T37 keeps those words for the result, and the copy lint refuses them elsewhere. The page says « Tu paies le maximum ; si le prix est plus bas à la fin, la différence te revient. »: the same meaning, in plainer words.
- **The end is the server's.** Past `closes_at` on the server's clock, a plan leaves the list, and its page says « Ce plan est terminé » with no price, whatever the phone's copy says (T1). The page asks the server again at that instant, and says « Vérification des derniers paiements », then the result, only from its answer (T37). An answer « verifying » older than the ten minutes it takes (FQ25) says « Ce plan est terminé » too.
- **Its opening is the server's too.** Past `opens_at`, a plan says « Ouvre le … » until the server says that it's open, and takes nobody meanwhile (T1).
- **Read again every 30 seconds** while in front, since others pay meanwhile: the list, and a page until its plan is decided. Both also when they come back in front, and at each instant that changes what they say.
- **An old copy says its age** (T52): « Dernière actualisation · … » once it's a minute old, while it's read again; after a failed read, the notice stays until a read comes, at every try.
- **The hour the price is set** (FQ137, D8): « Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés. » in the conditions and while the last payments are checked; « Prix fixé le … » with the real hour once it's final. When the price is set on another day than the plan's last, its day is said: « Le prix est fixé le 5 décembre vers 00:05 … » (T4). On a running plan's own page the end says enough: the conditions, one tap away, have the rest.
- **Sunshine is under « Prix collectif provisoire » alone,** never under « Prix final » (handoff 8's check).
- **A sentence goes when it's no longer true:** « Il baisse quand d’autres paient » at the lowest price; « Il peut remonter si quelqu’un annule » once nobody can leave; « Une place peut se libérer avant la fin » once every place is confirmed and nobody can leave.
- **By ear** (T51), each change of a page left open is said once: no place left, places again, its end, its result, gone.
- **The exact product** (T64): its brand and its card's specifications under the title, only what the title doesn't say.
- **« Aucun Plan d'offre »** is said from a recent answer, never from an old copy, as Le Prix du Jour does.
- **A server without Plans d'offre yet** (`dev`, until the api lane's reads are there) answers « introuvable » for the list: the page says « Aucun Plan d'offre », as before, never « Impossible de charger ».
- **The partner's fees** stand beside what is paid now, and only when there are any: « Acompte · 3 000 F CFA + 100 F CFA de frais » (T38; none in the pilot). The conditions then promise back what was paid « pour le produit », as spec §13 does.
- **Two marks can share a step:** « Maximum » and « Actuel » while the price is the maximum. « Maximum » never goes while the price is « provisoire » (T28).
- **Outside their zones** is said when the server says so or when the zones this phone holds do: either may be the older (T18).
- **A plan that's gone** leaves the lists the phone keeps too, and a link copied with its full stop is one that's gone, never « Réessayer » (T7).
- **« Les conditions du plan »** names the product and says « Simulation — aucun argent réel » like every page with amounts (T44).
- **With fees,** « Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent du produit revient à chacun. » (spec §13; none in the pilot).
- **A session that ends on a plan's page** opens on that page again, as a guest reads it (T19).
- **Without zones:** « Choisis tes zones pour voir les Plans d’offre des boutiques. », with the button Le Prix du Jour has.
- **0 and 1 are singular** in French: « 1/30 paiement confirmé ».
- **« Plus on est nombreux, moins on paie. »** stays over the empty page alone (D1).
- **The step below the minimum** keeps its price and « Maximum », as the frame has it; the sentence under the dates says what happens there.

## Also in this branch

**Every debt of a shop says what's left of it** (`left_xof`, `apps/mobile/src/api/shapes.ts`): an answer without it is refused, never read as the whole debt (T38). The server has always sent it. No screen or word changes. Once on `main`, the api lane makes the field required.

**« Changer de boutique » says which shop isn't verified yet.** The server now says where each shop's own check stands (`check_state` of `GET /v1/me/pro`), so two shops of one zone are told apart: « Boutique pas encore vérifiée » or « Boutique refusée » after the role (FQ146). Never what was asked, or why (T9).

## How it's built

- `apps/mobile/src/api/plans.ts`: the reads (`listCampaigns`, `getCampaign` for a guest, `getMyCampaign` once signed in) and the only fields kept of them (T9). `src/api/shapes.ts`: the guards. An answer whose money doesn't hold together is refused: a ladder with a gap, a price that isn't the step its confirmed payments reach, a deposit above the lowest price, a rest that isn't the price without the deposit, a final price before the result, fees inside the amount, another currency, « minimum non atteint » with enough buyers, dates out of their order.
- `src/plans/planWords.ts`: every word of the pages, at an instant of the server's. Nothing is added up or compared there.
- `src/plans/PlansFlow.tsx`: the list for the tab, the page, the conditions. `src/screens/Plans.tsx` and `Plan.tsx` draw them.
- Routes: `/bons-plans`, `/plans-d-offre/<id>`, `/plans-d-offre/<id>/conditions`.
- Both reads are kept on the phone with prices' rules (`PERSISTED_PRICES`): shown offline with the time of the last refresh (T52).

## Tests

- `tests/plan-words.test.ts`: each state at its instants, the end and one millisecond before (T1); the maximum wherever the price is « provisoire » (T28); « Prix final » in one state only (T37); the singular; the fees; the seven answers (T73).
- `tests/plans.test.tsx`: a guest without an account (T19), Mes zones, outside them (T18), no zone, none, the read every half minute, the end with the page open, offline and from the phone's copy (T1, T52), a plan that isn't there (T7), an answer about another plan, planted names and terms in the page, by ear and on the phone (T9), and that nothing of Le Prix du Jour or of a request is read (T66).
- `tests/api-shapes.test.ts`: the contract's own examples pass; some forty broken ones are refused.

## The Lab

26 states: B15 plans-d-offre, complet, sans-zone, chargement, lecture-impossible, hors-connexion; B16 paliers-acompte, paiement-integral, sous-le-minimum, complet, suspendu, a-venir, hors-zone, frais, termine, cloture, reussi, minimum-non-atteint, annule, plus-disponible, lecture-impossible, hors-connexion, conditions, conditions-paiement-integral; and handoff 2's B15 aucun-plan-dans-tes-zones and aucun-plan-d-achat.

## Review

A fresh reviewer read the diff, ran the tests and broke rules in a copy to see which tests noticed: 12 points, no private information leaked. All fixed:

1. The hour the price is set was missing (FQ137). 2. An old copy could stand as current while a slow read ran, and the notice blinked at each failed try. 3. With fees, three conditions left them out. 4. The brand and the specifications weren't named. 5. The guards let through a deposit above the lowest price, a wrong rest, a wrong step. 6. A place free again, and a plan that goes, weren't said by ear. 7. Five rules had no test that noticed. 8. « Prix final » stood on sunshine, and nothing said the plan was over. 9. « Moins de 1 acheteurs ». 10. B21's « 7 acheteurs sur les 10 nécessaires » had been reworded. 11. Three sentences stayed when they were no longer true. 12. The first day of collection wasn't said in full by ear.

**Second review,** privacy, access and the honesty of amounts, by another fresh reviewer: nothing private found shown, spoken, logged or kept on the phone, nor left after a sign-out; nothing to fix before merging. Nine points, all fixed: the conditions had no simulation label nor the product's name; the guards let through a deposit above the price now on the list, « Minimum non atteint » with enough buyers, another currency and dates out of order; a malformed link said « Réessayer »; a plan said that it was open without the server's word; the minimum's sentence promised the fees back; a plan that's gone stayed in the kept list; an old « in your zones » beat newer zones; the price's hour had no day past midnight; a session that ended on a plan's page went to the sign-in.
