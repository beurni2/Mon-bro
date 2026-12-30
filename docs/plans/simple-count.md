# Simplification · The stock counts the shop's own products

**Replaced on 30 December 2026 by `docs/plans/stage-6-app-one-stock.md` (ADR-096):** a shop counts its products in Mes produits, and the
stock has no list of its own. What this says of « Catalogue partagé » and of answered proposals still holds.

`app/st2-simple-count`, the app lane. ADR-067 (the founder's standing rule of 23 December 2026: Espace Pro "very simple and easily understandable").

Boutique had two lists of what a shop sells. **Mes produits** (M07) is what it registered, and what decides which requests reach it (T65). **Stock de la boutique** (M11) listed only what had been counted, and to count something else sent the person to a third page, « Catalogue partagé »: Stage 1's search of the whole catalog, by exact name, which then asked « Neuf ou d’occasion ? » about a product already registered as one or the other. A shop could register ten televisions and open an empty stock.

Now the stock is Mes produits with numbers. No command, permission, count or route of the API changes; one search page goes.

## Stock (M11)

- **It lists every product the branch sells:** those counted, with « 10 en boutique · 3 réservés · 7 libres », and those not yet, « Neuf · pas encore compté ». One paused or unavailable is still there: it's in the shop.
- **A touch on one not counted opens its count.** Its condition is the one it's sold in, so nothing is asked first, and the page says « Ce produit n’est pas encore compté. » where a counted one shows its numbers. One sold new and used is there twice, as in Mes produits.
- **The order:** what's to settle first, then what's counted, then what isn't yet, each by name.
- **What it leaves out:** a product removed from Mes produits, or one the catalog no longer publishes (the server takes no movement for it). Its line stays as long as units or reservations stand on it, and leaves with the last.
- **« Ajouter des produits »** is Mes produits' own button and opens its first page, with Mes produits beneath: once the products are saved, or on the way back, the person comes through Mes produits to the stock. Nothing is added to the stock on its own any more.
- **« Aucun produit en stock »** is now only a shop with nothing registered: « Ajoutez d’abord les produits que vous vendez, puis comptez ce que vous en avez. »
- **A product's page** no longer offers to count it in the other condition: if the shop sells it so, it's in the list.

The numbers show as soon as they're read, or from the phone's copy, with « Chargement… » under them while Mes produits is read; its products come below, so nothing moves under a finger. If they can't be read, « Service indisponible » and « Réessayer » stand there instead. With no line to show, the page waits, and never says the shop sells nothing. It reads every page of the stock (one read of 100 before), or a product counted past the hundredth would be said not to be.

## What went with « Catalogue partagé »

- The page, its two addresses (`/pro/offres/catalogue`, `/pro/boutique/catalogue`), its words and its copy kept on the phone. The app no longer calls `searchVariants`; `getVariant` stays, for a merged reference (F31).
- **M06 / Aucune offre** keeps « Voir les demandes » alone.
- **Proposals already answered.** It was the only page that listed one refused, so a shop that missed the answer had no way back to it. « Produits proposés », in Mes produits, now keeps an answered proposal that put nothing in the shop: « Refusée », or « Pas encore dans votre boutique » when it was approved without being registered, each with « Voir ma proposition ». It leaves after 30 days by the server's clock (FQ107), or as soon as the shop holds the product as it proposed it. After that nothing in the app leads to it; nothing is deleted. The line over the list says « Vous ne recevez pas de demandes pour ces produits. », true of the refused as of the waiting (« pas encore » promised them).
- The reason for a refusal and the messages stay off the phone, as they were (`tests/proposals.test.tsx` held it): the page reads them, and offline says « Refusée » without them.

## What doesn't change

- **T65:** the stock grants nothing. Registering is still Mes produits', and its page still says what brings requests.
- **T22, T54:** each count sends the line's version (0 for a first one) under one key.
- **T20:** only a person with `adjust_stock` opens the stock; the branch still stands above the button that saves a count.
- **ADR-052:** a line is a variant in one condition.
- **T52:** both lists read from the phone with the older of their two times; nothing is sent offline.

## Screens

`M11-stock`, `M11-comptage-premier` (new), `M11-aucun-article`, `M11-historique`, `M11-hors-connexion`, `M07-mes-produits-bas`, `M06-aucune-offre`. Retired: `M07-catalogue-partage`, `-bas`, `M11-comptage-etat`. KD24.

To say on the founder's card: « Catalogue partagé » is gone; a refused proposal stays 30 days in Mes produits.

## Tests

`tests/catalog.test.tsx`: "a product of Mes produits not counted yet stands in the stock…", "the stock lists what Mes produits sells…", "a product sold new and used is there twice…", "a product counted past the first hundred lines…", "a product removed from Mes produits leaves the stock with its last unit…", "the numbers show while Mes produits is still being read…", "products that can't be read never hide the stock…", "offline, the stock shows what was read…", "a condition the catalog no longer allows is refused in words…". `tests/proposals.test.tsx`: "Mes produits lists this branch's proposals still waiting and the one just refused…", "a proposal Studio answered stays in Mes produits thirty days…", "offline, a refused proposal opens from Mes produits' copy…". `tests/screens.test.tsx` and the Lab for each state.

## Review

One fresh subagent read the whole change before its first commit: no must-fix, 5 should-fix, 6 small points.

- **The way back after adding a product** went through the finished search again, because Mes produits wasn't beneath: it is now.
- **The numbers kept on the phone** were hidden until Mes produits answered, up to a minute on a bad connection: they show at once.
- **A failed read of Mes produits** said « Hors connexion » over fresh numbers: it now says what couldn't be read, under them.
- **« Vous ne recevez pas encore de demandes »** stood over a refused proposal: « encore » is gone.
- **The messages of an answered proposal** were kept off the phone with no test to hold it: one does.
- **The rest:** an approved proposal hidden by the same product sold in the other condition; a removed product at zero that never left; a notification the plan promised and nobody sends; FQ107; comments that still named « Catalogue partagé »; three behaviours without a test (coming back reads both lists, the older of the two times, an answered proposal waits for its own read).
- **Not changed:** « Retirée » stays among the proposals' words, though Mes produits lists none withdrawn, so that each status has its word.
- **To look at in the screenshots:** the list and the first count at 320 points and 200 %.
