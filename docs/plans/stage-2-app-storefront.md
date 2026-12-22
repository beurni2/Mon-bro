# Stage 2, app lane, slice 9: the storefront (B31)

Branch `app/st2-storefront`, from `main` at `86c575b` (22 December 2026, the app lane's PR #262). Row 9 of `docs/plans/stage-2-app.md`. It runs beside slice 8's part 6 of Stage 2A, whose five branches (`app/st2a-frames-pro-*`) touch Espace Pro's screens.

**Sources:**

- spec §18 (verified branch information: publish the specific verification achieved; a suspended branch keeps its page), §20 (a review follows a completed handover; five aspects kept apart; one response), §21 (the public pages); ux §25 and §27 (B31, W03).
- Handoff 3's part 1: F56 (`design/reference/screens/B31-fiche.png`), F57 (`B31-autre-succursale.png`), F58 (`B31-fermee-aujourd-hui.png`), F59 (`B31-inactive-ou-restreinte.png`) and its difference D3 (the restricted branch built from F59's components and the brief's words); F29, F34, F37, F43 and F44, which draw « Voir la boutique » in the branch's card.
- FQ42 (a restricted or closed branch's words), FQ44 (a review is public with the purchase's month, never the buyer's name), FQ52 (no shop as a search result), FQ88; ai §1.2.
- The contract, live on `dev` since the api lane's slice 7: `getPublicStorefront` (`GET /v1/storefronts/{public_id}`: `PublicStorefrontView`, the same `PublicStorefront` projection as M20's preview and W03, with the merchant's other published branches and `server_time`) and `listStorefrontReviews` (`GET /v1/storefronts/{public_id}/reviews`: `PublicReviewPage`). Both are public; an unknown id and an unpublished branch answer NOT_FOUND alike. `storefront_id`, optional on `BuyerOffer` and `Reservation`, names the page.
- T1, T4, T6, T7, T9, T14, T16, T47 to T53, T62, T66.

## Where it lives

- `apps/mobile/src/api/storefront.ts`: one whitelist, `publicFront`, for M20's preview and B31 (T9). `shopOf` adds the other branches (id, name, zone, standing) and the server's time; `reviewsOf` keeps a review's five ratings, text, month and response, never the response's day. `shopQuery` refuses another branch's page as no answer; both queries read NOT_FOUND, and an id outside the contract's pattern (INVALID_REQUEST naming `public_id`), as null, as W03 does.
- `src/api/shapes.ts`: `isPublicFront` shared by `isStorefrontPreview` and `isPublicStorefront`; `isPublicReview` shared by `isMyReview` and `isStorefrontReviews`.
- `src/api/keys.ts`: `shop` and `shopReviews`, in memory only. The page is public; the list of the shops this buyer opened isn't.
- `src/api/matches.ts` and `src/api/reservations.ts` keep `storefrontId`, to open the page with.
- `app/boutique/[id].tsx`, a screen of its own over the tabs, by the public id; `src/requests/ShopPageFlow.tsx` (the reads, the change of branch), `src/requests/shopWords.ts` (every computed word, pure), `src/screens/Shop.tsx` (draws them), `src/requests/open.ts` `toShop`.
- « Voir la boutique » in the branch's card: B09's offer in any state (F29, F30, F34), the review before reserving (F37, F40), the reservation to collect (F43), B23 to collect (F44). No link where the answer names no page.

## The screens

**B31 / Fiche (F56).** « La boutique »; the branch's name, « Gounghin · Ouagadougou »; « Changer de succursale »; « Boutique vérifiée », « Adresse et façade examinées. »; « Adresse et repère » (the address as the shop wrote it, its landmark or « Repère non renseigné. »), « Horaires » by days with the same hours; « Catégories » by the catalog's names; « Opportunités de cette boutique »; « Avis issus d'achats terminés », each with « Achat vérifié », the month, the five ratings, the text and the shop's response.

**B31 / Autre succursale (F57).** Reached by « Changer de succursale »: the same page for the other branch, « Un retrait doit être confirmé auprès de cette succursale. », « Avis de cette succursale ». Android's Back returns to the branch it came from, and choosing the branch under this one goes back to it. A branch that welcomes no buyer for now speaks of no pickup.

**B31 / Fermée aujourd'hui (F58).** Inside the hours' card: « Fermée aujourd'hui », « Prochaine ouverture le 7 décembre à 8 h. », « Dimanche 6 décembre ». From the shop's hours and the server's clock in branch time (T1, T4), moved on while the page is open.

**B31 / Inactive ou restreinte (F59).** Closed: « Boutique indisponible » with FQ42's line, « Aucune réservation disponible »; the details and the reviews stay. Restricted: « Boutique vérifiée » with FQ42's line.

Built from components, each with its inventory row: the branches listed under the button; the reviews that couldn't be read, with « Réessayer »; the page being read, offline before and after a read, failed, not there.

## Differences from the frames

- **Le Prix du Jour's card (F56)** and every word on prices and stock wait for Stage 3's data: F57's « Informations de cette succursale actualisées » with « Aucun prix récent ni stock réservable… », F58's « Aucune offre récente ». The contract's page lists no price or stock, so the app would be guessing. F56's « Aucun Plan d'offre actif » stands alone under « Opportunités de cette boutique »: no Plan d'offre exists before Stage 6.
- **« Réserver » held (F59)** is left out: B31 reserves nothing, and « Aucune réservation disponible » says it.
- **« Signaler cet avis »** is left out: the contract's `reportReview` is the shop's own (FQ70). A buyer's report needs a contract change and the founder's word; for the next handoff.
- **The shop's photo, and its business name** where the branch has another name (W03 shows it): the projection has both, no frame draws either; for the next handoff.
- **The reviews** are the first page, the newest first (20), with W03's « Les 20 avis les plus récents sont affichés. » when there are more. No average: F56 draws none.
- **The branches' list** isn't drawn: cards under the button, each with its zone, one that welcomes no buyer for now marked « Boutique indisponible ».
- **« Voir la boutique »** closes the branch's card on every B09, B22 and B23 state that names its page. Handoff 3 draws it on F29, F30, F34, F37, F40, F43, F44 and F48, and handoff 4's later frames of the same screens (part 3's F27, F28 and F30, part 5's F01, F02, F03, F07 and F08) and F32 don't: without it no state would open the page the plan's row 9 asks for. F44's dock holds it a second time, as its one button; the app's dock keeps « Voir ma réservation ».
- **B23 offline from the kept list (F48)** has no link: the kept copy names no page.

**New words (D6),** for elements no frame draws: « Chargement de la boutique… », « Impossible de charger cette boutique », « Chargement des avis… ». The others are the frames', FQ42's or W03's (« Avis indisponibles », « Cette page n'existe pas ou n'est plus disponible. », « Les {n} avis les plus récents sont affichés. », « Horaires non renseignés. »).

## Tests

- `tests/shop-words.test.ts`: what gets past `shopOf` and `reviewsOf` with planted fields (T9, FQ44); closed today from midnight to midnight, the next opening over a week-end and a year's end; the view; the preview's words the same as the page's.
- `tests/shop.test.tsx`: each way in, and Back from an offer, a pickup and another branch; a guest; the change of branch; closed today ending at midnight; closed and restricted; unknown, malformed and failed; offline before and after a read; the reviews failing alone; nothing kept on the phone; no screen that lists shops opens the page.
- `tests/screens.test.tsx` "B31 as handoff 3's part 1 draws it": the edges, the order, the nested card, the branches; "« Voir la boutique » closes the branch's card": last in the card, in eight states.
- `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/match-words.test.ts`, `tests/reserve.test.tsx`: the contract's examples; memory only; the offer's page id.

## The Lab's states

`B31-fiche` and its end, `B31-autre-succursale` and its end, `B31-fermee-aujourd-hui`, `B31-inactive-ou-restreinte`, `B31-restreinte`, `B31-choix-de-succursale`, `B31-avis-indisponibles`, `B31-chargement`, `B31-hors-connexion`, `B31-hors-connexion-lu`, `B31-erreur`, `B31-introuvable`. B09's, B22's and B23's states that draw the branch's card gain its link.

## After the independent review

One fresh subagent read the slice before its first commit (22 December 2026): no must-fix, six should-fix, six nits; no privacy leak. Fixed:

- An id no page can have (a link copied with its full stop) read as a failure with « Réessayer »; it reads as not there now, as on W03. The fake API answers it 422, as the server does.
- Back from another branch and from the pickup is pressed in the tests; before, only from an offer.
- The test that no screen lists shops sees every quote a path can be written in.
- A closed branch reached by « Changer de succursale » no longer speaks of a pickup to confirm.
- Choosing a branch goes back only when that branch really is the screen under this one; before, the address said so (`de`), and a hand-made link could go back to another screen.
- F44's row and the comments say where it draws « Voir la boutique »; nine more rows (B09, B22, B23) say the link is on their state and whether their frame draws it; the business name joins the next handoff's list.

Left: « Fermée aujourd'hui » may stay up to 30 seconds after midnight (the clock's tick, as everywhere in the app); « Aucun Plan d'offre actif » is fixed text until Stage 6 gives the page its campaigns.
