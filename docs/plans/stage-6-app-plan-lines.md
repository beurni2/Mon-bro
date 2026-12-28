# Stage 6, app lane: a plan's buyers on one line, and « Simulation » on a saving

Branch `app/st6-plan-lines`. Screens M11 (« Historique ») and B27 (« Mes économies »). Small follow-ups of `stage-6-app-pay.md` and `stage-6-app-receipt.md`, each waiting for a field the api lane's slices bring: `campaign_id` on a stock movement (`api/st6-purchase`), `simulated` on a saving (`api/st6-counter`), the saving's example once money came back (`api/st6-not-supplied`) and `plan_cancelled` among a refund's reasons (`api/st6-studio`).

## What a shop sees

The history of a product's stock has one line for all of a plan's buyers: « Réservé aux acheteurs d’un Plan d’offre · 30 unités réservées ». Until now it had one line for each buyer, so a plan of forty filled the page. A plan with one buyer keeps « Réservé à un acheteur d’un Plan d’offre ».

## What a buyer sees

« Simulation — aucun argent réel » beside a purchase of « Mes économies » that was paid with the simulated partner's money (T44): once over the total when every purchase shown was, else on that purchase alone. A screen reader hears it first in the purchase it's true of.

## How it holds

- **One line is one plan's** (T22). The server records each buyer's unit by itself, so a sale, another plan or what's given back can come among them: the line gathers them all from what's been read, at the newest one's place. Two plans are two lines, and a movement that doesn't name its plan stays alone. Nothing is dropped: the line's units are the sum of its movements'.
- **A part is never said as the whole.** The history is read fifty movements at a time. The line says « Au moins 46 unités réservées » until what was set aside for the plan is read, which came before all of its buyers, or until there's nothing older; then the whole number.
- **No buyer is named** (T9, FQ48): the line knows the plan, which is the branch's own, and no one in it.
- **A total is real money's** (T44, T45): « Mes économies »'s total, which « Moi » shows too, leaves out what was paid with the simulated partner's money. The server does it, agreed with the api lane (`api/st6-not-supplied`).
- **A purchase whose money came back saved nothing** (A13, T45): the app now refuses an answer that says otherwise, since the contract's own example no longer does.
- **The app's own lists of words go** now that the contract's have them all: a movement's reasons and a refund's.

## New words

« Réservé aux acheteurs d’un Plan d’offre »; « Au moins {n} unités réservées ».

## Checks

- `tests/catalog.test.tsx`: the buyers of two plans recorded in turn, with a reservation and units given back among them, are a line for each plan; sixty buyers over a page that ends on a reservation say « Au moins 46 », then 60, while a plan read whole says its number.
- `tests/saved.test.tsx`: one simulated purchase among three says it alone; two of two say it once, over the total.
- `tests/api-shapes.test.ts`: the contract's examples, with `campaign_id` and `simulated`, and a saving kept beside money given back refused.
- The Lab: `M11-historique-plan` (its two buyers on one line), `M11-historique-plan-partie` (« Au moins ») and `B27-achat-simule`.

## Review

Two fresh reviews (28 December 2026), one of the whole and one of privacy alone. Corrected: a plan's buyers were gathered only side by side, so a line recorded among them split them and a part read as the whole; « Au moins » had no picture; two comments were out of date; the line's name changed as buyers were added, which could lose a screen reader's place. Both found that the total added the simulated purchases: the server leaves them out, above. Left as is: a colleague whose role no longer moves the stock keeps the last history read on their phone for up to a week, as before; the page doesn't show it to them, the server would still give it, and it names no buyer.
