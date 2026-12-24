# Stage 3: a shop's current prices on its public page (`web/st3-public-prices`)

Slice 3 of `docs/plans/stage-3-web.md`. A shop's public page (W03) shows the prices it confirmed in the last 24 hours, from handoff 6's one web frame (F20), on the contract's part 1 (PR #328: `PublicStorefrontView.prices`, `price_count`). Until the API serves them the page says « Aucun prix récent », as today, so this slice can merge first.

## 1. What the page shows

- **« Le Prix du Jour »,** right after the hours: each product with its photo's place, its name and exact pack, the amount, « En stock · confirmé le 2 décembre à 08:40 », then « Prix en boutique, valables 24 heures après leur confirmation. »
- **The three confirmed last;** the others open in place under « Voir tous les prix », the browser's own disclosure, so no script is needed.
- **None:** « Aucun prix récent », as today. **Prices the page can't read:** « Prix indisponibles », never that there are none.
- **The whole page as F20 draws it,** a plain column without cards, closed and restricted shops included.

## 2. Choices

- **The 24 hours are checked again here (T2),** with the domain's own rule and the answer's `server_time`: a price at 24 hours is left out even if the API sent it.
- **Only five fields of a price are read (T9, T11):** the catalog's title, the pack, the amount, the confirmation, and the approved photograph. No id of a price, a product or a shop is read; a photograph's public address is the only thing that holds one, its own.
- **The exact pack is always said (T4).** The catalog's titles state it by custom (« … · sac de 25 kg »), and nothing enforces it: where a title doesn't, the pack has its own line.
- **One broken price makes the section unavailable,** as one broken review does: leaving it out would say something false of the shop. A day the calendar hasn't, a confirmation after the server's time and a count that isn't the list's are broken too.
- **A photograph is the catalog's (T71):** its smallest size, from the Storage prefix's public copies alone, with « Photo exacte » or « Photo représentative ». Anything else is « Pas de photo »; one that doesn't load leaves its words in its place.
- **No price in the title, the description or the share data:** a messenger keeps a preview longer than a day.
- **No button and no other shop's price** (FQ122).

## 3. Differences from the frame

- The confirmation's day is written (« le 2 décembre »), where F20 has « aujourd'hui »: a page left open overnight would make it false (T48; the check's D15).
- « Pas de photo » is 14 points, not 9 (the check's D14), in a place of 72 points instead of 54. Text sizes are the brand's (16 and 20 for F20's 15 and 17).
- The « Plans d'offre actifs » section, the shop's photos and the footer stay (D15). With no photo of the shop, its label takes one short box, said once, where handoff 4's F44 drew a tall one and repeated it.

## 4. Tests first

- `src/storefront.test.ts`, « the shop's prices »: the fields kept, the pack a title doesn't state, the 24 hours to the millisecond, a broken price, date or count, the photograph's address and kind.
- `e2e/storefront.spec.ts`: two prices and one whose 24 hours end at the read, five with two photographs, a hundred of a hundred and four, a photograph that doesn't load, prices that can't be read, a closed shop whose answer holds a price; no planted value in the page, no price in its head, without JavaScript, with axe, at 390, 320, 1280 and 200 % text.

## 5. States

`design/reference/INVENTORY.md`: W03 / Prix du Jour, and the five W03 rows whose page this slice flattens. « Service indisponible » (F49) and « Introuvable » (F14) keep their frames.

## 6. After

- **Once the API serves the prices on `dev`:** look at a real shop's page there, then treat an answer without `prices` as broken (« Prix indisponibles »), in the web lane's next slice. Until then it reads as none (`src/storefront.ts` `pickedPrices`).
- **Stage 6** fills « Plans d'offre actifs ».
