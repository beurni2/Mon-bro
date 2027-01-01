# Stage 6 (web): the public page of a Plan d'offre, and Studio's view of it

Branch `web/st6-plan`. Lane: web. Written on 26 December 2026 by the web thread, once the founder passed Gate B (23:24 UTC, by card). The founder's words of 10:04 UTC that day: "once stage 4 concludes, skip stage 5 and start stage 6". The api lane's and the app lane's plans are `docs/plans/stage-6-api.md` and `docs/plans/stage-6-app.md`; the stage's index is `docs/plans/stage-6.md`.

**No real money moves** (T44). Every plan runs with the simulated partner, on `dev`, and every page that shows one says so.

## 1. Goal

`docs/MILESTONES.md`, Stage 6, web: "the public campaign page (W01) with its share image, and Studio's campaign and stock view (S06)." Four things, in the order people need them:

1. **A plan's public page (W01).** Someone receives a link on WhatsApp, opens it without an account, and understands in a few seconds: what's sold, by which shop, at what price now and at most, how many people more would lower it, until when, and what it costs to take part.
2. **Its share image,** which the link shows in the conversation.
3. **A shop's open plans on its public page (W03),** which says « Aucun Plan d’offre actif » to everyone today.
4. **Studio's view (S06):** the plans, one plan with its places, its stock and its close, and the way to stop new places. And the word « Plan d’offre » wherever Studio already shows money.

Sources: spec §10 to §13, §19 (Campaigns and stock), §21, §32, §33 · ux §21 (W01), §20 (S06), §27 · studio §8.5, §9, FS-11 · brand p5, p6 and its template `Mon_Bro_Share_Offering_Plan` · cat §4.1, §10.2 · ADR-066, ADR-073. Invariants: T1, T6, T7, T9, T16, T22, T23, T28, T31, T36, T37, T38, T44, T47 to T54, T66, T71, T72.

**The founder's standing rule shapes every page** (23 December 2026, 01:53 UTC, said of the buyer's app and Espace Pro, and kept here for the public page and Studio too): "very simple and easily understandable". Each thing is said once, in a shopper's words.

## 2. Where it starts

- **The public site** has a shop's page (`/boutique/<public_id>`), read on the server with nothing but `Accept` (T16), each field picked by a whitelist (T9), never kept, and one missing page for an unknown, a private or a malformed address (T7). It reads without a script. W01 is built the same way.
- **Studio** has « Assistance », « Activité du marché », with « Prix du jour » (S05): a list, then one page. S06 is its second tab. Paiements, Remboursements, Versements, Différences and Relevés (S09 to S12) already carry an order's money, whatever it came from.
- **The frames:** W01 / Campagne from handoff 0, older than the simple style; B16 and B21 from handoff 8, which the app builds from. W01 follows B16 and B21: the same facts, order and words, so that a link and the app never disagree. Its other states come from the same frames; none is asked for apart, and the words no source gives are in FQ144. Studio has no frame to wait for (ADR-066).

**What leans on Stage 5, and what stands in**

| Needs Stage 5 | Meanwhile |
|---|---|
| A link that opens the app on the plan, and the stores' links | A sentence says where people take part (FQ144). No button that does nothing |
| « Notifications waiting » among Studio's measures (spec §33) | Nothing, as today |

## 3. The pages

### W01, the public page: `/plan-offre/<public_id>`

**Redrawn on 29 December 2026,** with the picture and W03’s lines, at the founder’s request: `docs/plans/stage-6-web-plan-page.md` says how they are now. What follows is how they were first built; its rules on privacy, time, links and the states still stand.

The address says the feature, since Plans d'achat come in Stage 7 with an address of their own (T66). It's printed and shared, so it never changes.

**Until the close,** from the top:
1. « Plan d’offre », then « Simulation — aucun argent réel ».
2. The approved photo with « Photo exacte » or « Photo représentative » (T71), or « Pas de photo »; the product, its condition and warranty; the shop and its zone, which open the shop's page.
3. « Prix collectif provisoire », the page's one amount on sunshine. « 17/30 paiements confirmés ». « Encore 3 pour atteindre 12 000 F CFA ».
4. The ladder: from how many buyers, which price; « Maximum », « Actuel » and « Objectif » at the end of their lines.
5. « Acompte · 3 000 F CFA », and what is left at pickup, at most; or « Paiement intégral · 14 000 F CFA » and « Tu paies le maximum ; la différence avec le prix final te revient. ». Fees only when there are some.
6. « Jusqu’au vendredi 4 décembre à 18 h ». Until when a buyer can cancel, and that their money comes back (spec §11). « Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés. » (FQ137). When to collect, with its hour, and where: the address and the landmark. What happens with too few buyers.
7. How to take part (FQ144), only while the plan takes people. Then « Partager pour payer moins » while it takes people and a lower price remains, « Partager » otherwise.
8. When the page was read, as on a shop's page.

The same page, changed in one place, in four cases:

| Case | What changes |
|---|---|
| Not open yet | The day and hour it opens, in place of the current price and the count |
| No buyer yet | « 0/30 paiements confirmés », the maximum as the price of the moment, and the fewest buyers needed (spec §11) |
| Full for now | « Toutes les places sont prises pour le moment. » Places can come back (T37) |
| No new places (Studio stopped them, or the shop is suspended) | That the plan takes nobody new for now, never why |

**From the last instant to the decision,** ten minutes as a rule: « Vérification des derniers paiements », the price still called provisional, the count, and FQ137's sentence. Nothing invites to take part. When the expected hour has passed without a decision, the page says that the check is taking longer (spec §33).

**After the decision,** the result takes the place of the price and the ladder, and nothing offers to pay (T16):

| State | What it says |
|---|---|
| Succeeded | « Prix final », how many buyers, « Prix fixé le 4 décembre à 18:06. », and the days of collection |
| Too few buyers | « Minimum non atteint », « 7 acheteurs sur les 10 nécessaires »; when someone had paid, that the money comes back |
| Cancelled, at any time before the decision | That the plan was cancelled; when someone had paid, that the money comes back |

**When there's nothing to show:** an unknown, a private or a malformed address gives the site's one missing page (T7); a server that doesn't answer, « Service indisponible ».

**« Partager »** opens the phone's own share sheet. It's the page's one script: without it, or on a phone that has no share sheet, the button isn't there and the page says everything it said.

**Left out on purpose,** for the founder to see with this plan:
- « Écart avec le prix maximum » and « Solde estimé au retrait » of W01's older frame: the ladder says the first, and the most that can be left at pickup is what a visitor needs to know before opening the app. The app shows both sums before paying (B17);
- a countdown that moves, a chart, the buyers' names or places;
- « Les conditions du plan », the app's page of seven answers (D17 of handoff 8's check adds it there for the cancellation, which this page says in its own line);
- a way to print a QR code: any code made for this address works, but V1's screens have no page that makes one.

### The share image

The founder's own template (`design/reference/brand/templates/Mon_Bro_Share_Offering_Plan`), 1 200 by 630, filled from the public plan: « Plan d’offre », the product, the shop and its zone, the price with its name, the confirmed payments, and the time of the reading, « 2 décembre à 09:12 · Voir le prix actuel dans Mon Bro ». It has no photo, and gets none. Six things change, each by a rule:
- « Maximum · 15 000 F CFA » and what is paid now, « Acompte · 3 000 F CFA » or « Paiement intégral · 14 000 F CFA », stand beside the provisional price, since it never goes alone (T28); « Objectif » gives them its place. Since 29 December 2026 what is paid now has left it, and how low the price can go is there (`docs/plans/stage-6-web-plan-page.md`, section 3; ADR-086);
- « paiements confirmés » for « acomptes confirmés » (FQ7's default);
- « F CFA » in full (T48), in Source Sans 3 (the brand's README);
- « Simulation — aucun argent réel » (T44);
- why nobody new can take part, « Complet pour le moment », « Pas de nouveaux participants pour le moment » or « Vérification des derniers paiements », beside « Plan d’offre », so that a link doesn't invite in vain (T16);
- the pack, when the product's name doesn't say it, and « D’occasion », under the name (T4).

The founder sees the image beside the template on slice 3's card, and approves it there.

It has three forms. Until the decision, the one above, « Ouvre le… » taking the price's place before the opening. Succeeded: « Prix final » and how many buyers. Failed or cancelled: the outcome, and no price. The page's title and description name no price: a messenger keeps them longer than they stay true, and only the image carries its hour.

### W03, a shop's open plans

« Plans d’offre actifs » lists them, the soonest to close first: the product, the provisional price with its maximum, what is paid now, until when; each opens its page. None: today's words. And as long as the server doesn't say which plans a shop has, the section isn't there: a page never says « aucun » of what it doesn't know.

### S06, « Assistance », « Activité du marché », « Plans d’offre »

**The list.** « En cours » (a plan not open yet and one being checked included) and « Terminés »: the soonest to close first, then the last closed. On each line: the product, the shop and its zone, where it stands, how many payments are confirmed out of how many places, until when. A close that waits too long is one line above the list, with its way in, as the money pages have theirs (spec §33; `docs/plans/stage-4-web-measures.md`).

**One plan.**
- What it is: the product as published (T72), the shop, which opens its page in Studio, the dates, the payment asked.
- **Places:** confirmed, being paid, free: three figures that add up to the whole (T37).
- **Prices:** the ladder, and which line holds now. Nothing here can be edited (T31, T36).
- **Stock:** the pieces kept for the plan, and once it's closed, those given back to the shop's free stock (T22, T23). Pieces that the shop says it can't supply are named here: that's the deficit ux §20 asks to escalate.
- **Close:** from the last instant, how many places are on the list and how many payments are still being checked, and since when. Once decided: when, how many counted, the final price or the minimum not reached, and how many didn't count, by reason; and that the price no longer changes.
- **Pickups:** handed over, waited for, not supplied, not collected, with the way to the cases.
- **Counts, on purpose, where spec §19 says "roster":** no buyer is named, and no payment's reference. A person's purchase is read from their payment or their case.

**What can be done,** each on a page of its own, with what it does said before, a reason, one button and « Annuler », one command per press (T54):
- **« Arrêter les nouvelles participations »,** and « Reprendre les participations ». Those who paid keep their place, the close goes on, and buyers read that the plan takes nobody new, not why (A14).
- **« Annuler le plan »** (FQ143's default). The page says first how many buyers get their money back, and how much in all; beside its button, « Garder le plan ». It sends those figures, and when more would go back by then, nothing is cancelled and the page says the new ones (`docs/plans/stage-6-studio-site.md`).

**Who:** administrators act; support and finance read, since a caller's question starts at support and the money's at finance.

Changing a price, a date, a place or a close: never.

### The words elsewhere in Studio

- **S07:** a case opened because a purchase wasn't collected (FQ135) or because the shop can't supply it (FQ140).
- **S09 to S12:** where an order comes from, « Plan d’offre », with the way to the plan for whoever may read it; the reasons of its refunds: the difference with the final price, too few buyers, a plan cancelled, a place given up, a payment that came too late.
- **S03:** what a shop still lacks before it can publish a plan, in place of « Non évalués »; and a restriction or a suspension says that running plans take nobody new, that the close goes on, and that the shop's money waits (T42).

A word that the contract adds to a list Studio already reads (where an order comes from, a case's kind) is said the day it arrives, in whichever branch is open. The guided terms' switch and use (S13, S14) are words of the same kind, in the api lane's slice 10.

## 4. The slices, in order

One branch and one pull request each, through the usual loop, one web pull request open at a time. Each is built on the mock from the api lane's contract, then read against the api lane's own server on one machine before `dev`, as every money page of Stage 4 was: the mock hides what the server really sends.

| # | Branch | What | Needs (api) | Done when |
|---|---|---|---|---|
| 1 | `web/st6-plan` | This plan; FQ144; the record of Stage 4's end for the web | | The founder's approval |
| 2 | `web/st6-public-plan` | **W01,** every state of section 3, without its image. And W03's empty « Plans d’offre actifs » leaves until the server sends a shop's plans | 2a (the mock) | Section 6's tests; B16's two examples read the same as on the app's frames |
| 3 | `web/st6-share-image` | **The share image,** with W01's title and description | 2a | Its three forms, and a long product name, under 300 KB; the founder's approval of the picture, on the slice's card |
| 4 | `web/st6-shop-plans` | **W03's plans** | The shop's open plans in its public page's answer | None, one, several; no section when the answer doesn't say |
| 4b | `web/st6-studio-lighter` | **Studio's pages lighter,** before S06 adds its own sentences: those that only Studio's server writes leave the file every page downloads | | No sentence lost or changed; the browser's modules can't ask for one of the server's; the weight's budget lowered to what the pages weigh |
| 5 | `web/st6-studio-plans` | **S06, to read:** the list, one plan in each state, the delay of a close | 2c | No buyer and no reference in any answer the page accepts; the three figures add up; « Prix final » after the decision alone |
| 6 | `web/st6-studio-acts` | **S06, to act:** stopping and resuming new places, cancelling a plan | 2c | One command per press; a plan that closed meanwhile; a refused role |
| 7 | `web/st6-plan-words` | **The words elsewhere in Studio:** S03, S07, S09 to S12, with the way to a plan | 4b for S03, 7b for the money, 8b for the cases; in two pull requests if they come apart | Each new word said in French; none shown as unknown |
| 8 | `web/st6-dev` | **Everything on `dev`,** with the sample buyers (api slice 11), beside the app's tries | 9, 11 | The fan's example read on W01, its image, W03 and S06 at each step, and what that finds corrected |

**Before the merge, and after it.** The last column is what's checked before a slice merges. On `dev`, W01, its image and W03 come alive with the api lane's slice 5, their results with 7a, S06 with 9. When W01 answers there with a real plan, the web lane gives its address to the app lane, whose « Partager » waits for it, and the founder sends one link on WhatsApp.

Slices 2 to 4 are the public site's, 5 to 7 Studio's; the two groups can change places if the server's order asks for it. What the founder reports on an earlier page comes first, in its own branch.

## 5. States

At 1280, 390, 320 and 200 % text, with axe and the keyboard. W01 is also read without a script. Each is a row of the inventory, added or filled by the slice that builds it.

- **W01:** Campagne (running, deposit); Paiement intégral; Avec des frais; Aucun acheteur; Dernier palier atteint; Pas encore ouvert; Complet pour le moment; Sans nouvelles places; Vérification des derniers paiements, and the same when it lasts; Clôturée (succeeded); Minimum non atteint; Annulée, with and without buyers; Indisponible; Bureau. Its missing page is the site's.
- **The image:** before the opening, running with a deposit, running with a full payment, final, failed, cancelled, a long name.
- **W03 / Plans d'offre:** one, several, none.
- **S06:** the list running, finished, empty, a close that waits; Édition (a plan running); Complet; Liste de clôture (being checked, then decided); Minimum non atteint; Annulé; Suspension (stop, resume) and Annulation (what goes back, to whom), each recorded, changed meanwhile and with no answer; on each page, the server that doesn't answer and a role that may not.

## 6. Tests

- **Private stays private** (T9, T16): a buyer's name, phone, zone, reference and place planted in the mock's answers never reach W01's page, its data, its image or S06. A visitor's cookies and headers are never sent on. Opening the page or its image writes nothing.
- **The price** (T28, T36, T37): « Prix final » after a successful decision alone, never while payments are checked; « provisoire » in no state after the decision; a provisional price never without its maximum and what is paid now, on the page, on the image and on W03; the count, the free places and those being paid never mixed.
- **Amounts** (T38): every one read from the answer, none worked out, a page refusing an answer it can't read rather than showing half of it.
- **Time** (T1, T48): the close, the opening and the collection said with their day and hour in the branch's time; no « aujourd’hui »; a page read a second after the last instant shows the check and invites nobody.
- **Links** (T7): an unknown, a private and a malformed address give the same page, byte for byte but for its nonce.
- **True sentences:** nothing invites to take part when nobody can; « Partager pour payer moins » only while a lower price can still be reached; nothing says that money comes back when nobody paid.
- **Studio** (T6, T54): who reads and who acts, from the contract's own roles; one command per press, the same key after a cut; nothing editable on a price or a close.
- **Simulated money says so** (T44) on W01, its image and S06.

## 7. Questions for the founder

One of the web's own; the api lane's FQ140 to FQ143 and the app lane's FQ131 to FQ139 cover the rest.

- **FQ144. What a plan's public page says where no source gives the words.** Ux's W01 has « Continuer dans Mon Bro », which opens the app or its store: before Stage 5 it can open neither. And five states have no frame. **Default:**
    - to take part: « Pour participer, ouvre l’application Mon Bro, puis « Bons plans ». Ce plan est dans la zone Gounghin. », and no button; the button comes with Stage 5's links and store pages;
    - cancelling: « Tu peux annuler jusqu’à la fin du plan : ton argent te revient. », or the day and hour when the shop set an earlier end;
    - not open yet: « Ce plan ouvre le mercredi 2 décembre à 8 h. »;
    - no new places: « Ce plan ne prend pas de nouveaux participants pour le moment. »;
    - a check that lasts: « La vérification dure plus longtemps que prévu. Le prix n’est pas encore fixé. »;
    - cancelled: « Ce plan a été annulé. »; and there, or after a minimum not reached, when someone had paid: « L’argent versé revient à chacun. »

## 8. Risks

- **R1. A price kept in a conversation.** WhatsApp keeps the image as it was when the link was sent. So it says its hour and « Voir le prix actuel dans Mon Bro », and never « final » before the decision.
- **R2. A messenger that shows no image.** Each has its own limits of size and time, and the site asks robots to stay away until its own domain exists (`apps/site/app/robots.ts`, FQ15). Slice 3 lets the messengers' previews read these pages and nothing index them, and is tried by the founder on a real conversation.
- **R3. A link and the app that disagree.** Both read the same server, and W01 has the app's words and order. The two examples of B16 are tests on both sides.
- **R4. A busy link.** Every opening reads the server, on a machine that sleeps on `dev`. The page is light and written on the server; Stage 8's load test includes it.
- **R5. Stopping or cancelling a plan on `dev`** changes what the founder's test buyers see, and a cancellation can't be undone: each needs their own yes and a `dev` claim.

## 9. The other lanes

- **api:** its plan (sections 9 and 10 of its draft of 23:34 UTC on 26 December) gives everything the pages above need: every amount from the server; a plan's public reference, with the shop's own, the address and landmark, the approved photo, the sum left at pickup at most, the hour of the price and `server_time`; a shop's open plans in its public page's answer; for Studio, the three figures, the stock, the close without a buyer and four counts of pickups, read by all three roles, and three acts, each previewed; what a shop lacks before it can publish. How many payments are under way is said to the shop and to Studio alone (T10), so the public page never has it. It tells the web lane before a closed list that Studio reads grows. Still asked: the shared formatter's « vendredi 4 décembre à 18 h », « 5 décembre » and « 18:10 » (T48), which W01 and the app's B16 both need.
- **app:** W01 follows B16 and B21 with the differences D3 to D6, D8, D15 and D20 of handoff 8's check; D17's cancellation is a line of the page. « Partager » appears in the app once W01 answers on `dev`; the web lane says when, with the address.

## 10. What's needed from the founder

1. This plan's approval, with FQ144's default or another answer.
2. After slice 3, on `dev`: one link sent on WhatsApp, to see its image and open it.
3. Later: their own yes before a plan is stopped or cancelled on `dev`.

## 11. What stays outside

Plans d'achat's public page and image (W04, Stage 7); links that open the app, the stores' links and messages (Stage 5); a comparison or a search on the web; any write from a public page (T16).

## 12. Review

One fresh subagent read the first draft against the specifications, the invariants, the frames and the two sibling plans on 26 December 2026 (23:27 to 23:30 UTC): 5 must-fix, 10 should-fix, 8 small, all fixed or answered.
- **What was missing:** when a buyer can cancel; the photo's label; the minutes between the last instant and the decision, and a check that lasts; a plan nobody has joined; the words of the states no frame shows (now in FQ144).
- **What was wrong:** the ladder taken away from a plan that's full or not open yet; invitations left where nobody can join; a cancellation by Studio that the api lane's draft didn't have, and has since; a rule for W03 that `main` alone couldn't keep.
- **Simpler:** no photo on the share image, as in the founder's template; the guided terms' words aren't a slice.

## 13. A shop's photos, lighter on a small phone (W03)

`web/st6-small-photos`, 29 December 2026. Since the api lane's PR #566 a shop's public photo has a small copy, whole, at most 640 pixels a side (`StorefrontPhoto.small_url`, optional; `docs/plans/stage-6-small-shop-photos.md`). W03 loaded each photo at up to 1,200 pixels (T52).

- **A phone whose screen shows two pixels a point or fewer** loads the small copy: 640 pixels on the longer side, about what the screen shows of a wide photo. An upright one, 480 pixels wide at 3:4, is a little softer there.
- **A sharper phone, and any screen of 480 points or more,** loads the large one, as before.
- **A photo more upright than 3:4** keeps the large one everywhere: its small copy, under 480 pixels wide, is blurred across a phone. Read on `dev` with the one public photo there, 555 by 1,200: 296 pixels wide in small, for 32 KB saved.
- **A photo without its small copy yet** loads the large one everywhere, as before.
- **The small copy's address** is held to the same rule as the large one's: under the Storage prefix the CSP names, or the page goes on with the large one (T14).
- **Said outright, by pixel density,** rather than by the copies' widths: by width, Chrome gives a 360-point phone of two pixels a point the large copy, 656 pixels being more than 640.
- **Unchanged:** what the page shows, its words, its proportions, its missing-photo state, and the plans' and prices' product photos, which have their sizes already (ADR-046).

Tests: `apps/site/src/storefront.test.ts` (the address's rule), `e2e/storefront.spec.ts` (which copy each screen asks for, one of each photo, never both).

## 14. A product's photo in its card (W01, W03, S02)

`web/st6-photos-in-cards`, 29 December 2026. The founder, at 18:44 UTC, on the app's photos and with a picture of what they want: "Do not make full filling the card, but something like this and also remove the word exacte". The app's cards change in the app lane's own branch, and the rule on the words (T71) in its rulebook pull request; this is the same on the public pages and in Studio's preview.

- **The product whole in its card, with air around it,** at the app's own sizes, in shares of the card's width (`apps/mobile/src/ui/CatalogPhoto.tsx`): the product at most 68 % wide and 56 % high, about 5 % of air above and below; two to a row, 76 % and 68 %, each photo's place as tall as the others (84 %). White like the card: no border, no tint, never cropped.
- **The square's own white left out.** Each public copy is a square with the whole photograph on white, in a margin of a twentieth of the side (ADR-046). `CatalogImage` says the photograph's own `width` and `height` since the api lane's `api/st6-photo-shape`; without them the photograph counts as a square one, whole. An empty drawing of that shape sizes the place, because the site's CSP takes no size written on the page (`apps/site/app/product-picture.tsx`). A browser that can't measure a card (Chrome before 105, Safari before 16) gets sizes by the screen instead, near the same.
- **« Photo exacte » is gone** from W01, W03 and Studio's preview of the cards, where only these words change; « Photo représentative » stays, so that nobody takes a similar product for the one sold.
- **W03's prices and plans become cards** with the photo at the top, as the app's shop page: beside the words, at 72 points, a television was 65 by 41. Prices stand two to a row from 332 points wide, one under it, and four show before « Voir tous les prix »; plans one to a row, three before « Voir tous les plans ».
- **The copies asked for:** 640 pixels on W01 and for a plan's card; for a price's, 320, and 640 on a screen of three pixels a point or for a price alone in its row (T52).
- **Unchanged:** what each card says besides, « Pas de photo », the shared picture (it has no photo), Studio's own small photos and its forms, where whoever publishes still says whether a photo shows exactly the product.

Tests: `apps/site/e2e/plan.spec.ts` (each shape measured on the page as drawn, at 390, 320 and 1,280 points; the slides as tall as each other; a browser that can't measure a card), `e2e/storefront.spec.ts` (two to a row, the same place for each, the copies asked for), `src/storefront.test.ts` (the shape, both sides or neither), `apps/studio/e2e/entries.spec.ts` (the preview's words).
