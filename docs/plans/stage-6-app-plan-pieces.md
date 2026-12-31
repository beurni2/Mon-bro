# The app: several pieces for one buyer in a Plan d'offre, and no minimum to set

Branch `app/st6-plan-pieces`, after the founder's words of 30 December 2026 (21:09 UTC), in the project's chat:

> And also on bon plan add the option where merchant can choose the quantity each user can purchase when doing a campaign or
> offering a bon plan and the option where a buyer can reserve more than one.

They chose « Count pieces » on whether a plan's price falls by counting buyers or pieces (21:16 UTC, in the api thread). Shown the
pages drawn from the app's own components, they wrote at 21:27 UTC:

> good but remove the section minimum the pieces reservees, and for the wording ' un acheteur peut en reserver 3 ou plus ' put
> better simple wordings

Sources: those answers; spec §10.1, §11 to §14, §40; ux §10 to §14, B15 to B17, B20, B21, B23, B28, M13 to M15, M17; T10, T24, T27, T28,
T31 to T39, T43, T47 to T54, T67; FQ160 and ADR-095 (the server's rules), **FQ162** and **ADR-098** (the app's). The server's plan:
`stage-6-plan-pieces.md`.

## The shop

- **« Produit et stock »** has « Maximum par acheteur » under its pieces: « − », the number, « + », from one. « Chaque acheteur peut en
  prendre 1. », then « … jusqu’à 3. » « + » stops at the plan's pieces, or at the most the server allows (50). The minimum of buyers is
  gone.
- **« Paliers et paiement »**: the first price holds from the first piece; each other says from how many pieces. Where each buyer
  may take several, the deposit's field says « par pièce ».
- **« Conditions et aperçu »**: « 30 pièces, 3 par acheteur au maximum », « Le plan a lieu dès la première pièce réservée. », and
  what is paid online, at the counter and in fees, for each piece.
- **Its plan** (M14, M15) counts pieces: reserved, being paid, free. What goes back and what's left to hand over is counted in
  buyers, since each has one place, one code and one handover: « 30 pièces, pour 18 acheteurs ».
- **The counter** (M17) reads « quantité 2 » and collects one sum for both.
- **Its money** (M18 / Bloqué) names a blocked sale's pieces, « Ventilateur sur pied 16 pouces · 2 pièces », as « Assistance » does.

## The buyer

- **The plan** (B15, B16): « 5 sur 10 pièces réservées », « 1 à 6 pièces », « Encore 2 pièces pour passer à 13 000 F », « Plus on en
  réserve, moins on paie ». Where several are allowed, « jusqu’à 3 par personne » beside the warranty, and « 2 500 F par pièce » beside
  « Je participe ».
- **« Confirmer ma participation »** (B17) opens on one piece. « Combien en veux-tu ? » is over the amounts, and each amount is for
  all the pieces: what is paid now, the highest price, what's left at the most. A plan of one piece each keeps today's page.
- **After**: « Tu as réservé 2 pièces. », then the payment, the final price « pour 2 pièces », the pickup and a case say how many, and
  every sum is for all of them.

## How a number is chosen

1. « + » and « − » change the number at once; the amounts of the one before leave with it, since a sum never stands beside a number it
   isn't for (T28). The server is asked 400 ms after the last press, so quick presses ask once.
2. Until it answers for that number, nothing can be ticked or paid. Its answer for another number is refused.
3. A new number takes the tick back: what was accepted was another amount (T33).
4. **When fewer are left** than were chosen, the server says how many (T24). The page goes down to them, says « Il n’en reste que 2. »,
   and reads the amounts again; found at « Payer », it says to check them and tick again. It goes with the amounts read just after:
   once those are read again, whatever the reason, the page no longer says it, since places nobody paid for come free. Found
   while another page is over this one, it's shown and said on the way back. Nothing else ever shows how many are left.
5. **« Payer »** sends the quote that was read, whatever the page shows. An answer that was lost is sent again, the same (T54). Refused,
   its amounts leave the page, and nothing can be ticked or paid until new ones are read.
   A place begun on another phone for another number is said (« Tu as déjà commencé à payer 3 pièces de ce plan. », or « Tu as
   déjà réservé 3 pièces de ce plan. » once the partner has confirmed it, T34), and its payment is opened from the plan's page.
6. What else moved in the plan meanwhile is shown as before, each amount with what it was: a number chosen by the buyer isn't such a
   change, and is never shown as one.

## A plan published before

It keeps its minimum and one piece each: « dès 10 pièces réservées », « Encore 10 pièces pour débloquer le plan. », « Moins de 10 pièces
réservées à la fin : ton argent te revient. » A shop's draft from before opens without its minimum, on one piece each, and its first page
says so; « Refaire un plan » does the same from a plan that had one. One whose publication had no answer goes again as it was sent, and
says its minimum (T54). The plans kept on the phone before this can't say how many each buyer may
take, so they are read again (`BUSTER` 20).

## The shop's own words (T67)

A minimum said in the shop's words has no field: the first page answers « Ce plan n’a pas de minimum : il a lieu dès la première pièce
réservée. » A price said « à partir de 5 » with that minimum of 5 is the plan's first price.

## Words

« Acheteurs » is said where people are meant (whom the money goes back to, for how many buyers a plan's pieces are), « pièces » where
the plan counts. The plan's public page says the same sentences.

## Tests

- `tests/plan-pieces.test.tsx`, new: choosing, quick presses, another number's answer refused, fewer left before and at « Payer », and
  forgotten once read again, found while another page is over it, amounts refused or past their last instant, a place begun on another phone, a lost answer, no connection,
  and two pieces on every page after.
- `tests/plan-form.test.ts`, `tests/plan-editor.test.tsx`, `tests/plan-said.test.ts`, `tests/plan-guide.test.tsx`: the shop's form, its refusals, a
  draft from before, a minimum said.
- `tests/plan-words.test.ts`, `tests/shop-plan-words.test.ts`, `tests/outcome.test.tsx`, `tests/participation.test.tsx`, `tests/paying.test.tsx`,
  `tests/shop-plan.test.tsx`: pieces counted, with and without a minimum. `tests/shop-money.test.tsx`: a blocked sale's pieces.
- `tests/api-shapes.test.ts`: an answer whose figures don't hold is refused. `tests/screens.test.tsx`: every new state, at 390 and 320 points
  and at 200 %.

## Screens

In `design/reference/INVENTORY.md`: 18 new states of B16, B17, B20, B21, B23, B28, M13, M14, M15, M17 and M18, built from components after the
approved drawing.
