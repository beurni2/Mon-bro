# Stage 3: the checks of the day's prices, in Studio (`web/st3-price-checks`)

Slice 4 of `docs/plans/stage-3-web.md`. Each day the server draws a few of the prices shops confirmed (FQ118). Someone goes to the counter as a customer would (FQ119), and Studio records what they found (spec §19, §35). Built on the contract's part 2.

## 1. Where it is

Assistance, « Activité du marché », « Contrôle des prix » (studio §8.5). The page says what it does, in the plain words the founder asked for on 24 December 2026 (ADR-073), rather than the feature's name.

- **The list,** `/assistance/marche/prix-du-jour`: the prices to check today, one table by zone, shop and product, with the amount confirmed and until when: « avant le 4 décembre à 11 h », or « dès que possible » once that hour is past and the shop has confirmed the same amount again, since the check then stays a day. One filter, « Contrôles »: « À faire », or « Faits » (`?etat=faits`), the same table with the result and its time. Above the checks done, the last 30 days' figure: « Prix respectés · 17 sur 20 contrôles sur 30 jours », then the products that weren't there, counted apart (spec §35).
- **One price,** `…/<check>`: the exact product, the shop, the amount and when it was confirmed, until when it can be checked, the address, the landmark and the hours. Then « Résultat du contrôle », beside it on a computer:
    - **Three choices,** each with what it does: « Prix respecté », the price doesn't change; « Prix différent » and « Produit indisponible », it's taken down at once. A note, if there's something to add, for Studio alone. A closed shop gets no result.
    - **Before it's sent,** the result again: the reservations already made keep their price (T72), the words the shop will read, and that it may confirm a new price at once (FQ120).
    - **Recorded:** what was found, by whom and when, and whether the price was taken down or had already ended or changed.
- **A price that isn't the shop's any more** (its 24 hours ended, the shop changed it, or it was taken down): « Plus en cours », and why. The result of a visit made before is still kept. The page doesn't promise that nothing will be taken down: the shop may confirm the same amount again before the result is recorded, and the API then takes it down.
- **A price confirmed again after its 24 hours,** at the same amount: still « À contrôler », with no hour, and « La boutique a confirmé de nouveau ce prix depuis. » A result still takes it down.
- **The page speaks of the shop's price, never of what buyers read just now:** the API's `current` is true while the shop's last word is that amount, also when buyers don't read it for another reason (a pack stopped, no free unit; the api lane's `docs/plans/stage-3-price-checks.md`, section 3).
- **Support reads** the list and each price (FQ121). An administrator records.
- **The list can name a price that isn't the shop's any more.** The API keeps a price the shop has changed since on the day's list until its 24 hours end, and the list doesn't say it: only the price's own page does (« Plus en cours »), which is opened before a visit. Asked of the api lane, with no hurry: `current` in the list too.

## 2. Choices

- **What a result did comes from the API alone.** The shop may change its price while the page is open, so the page never says « Le prix a été retiré du Prix du Jour » before reading the price again.
- **The words the shop reads** are the app's own, quoted, so the operator knows them: M08's `withdrawn` lines, on `main` since the app lane's PR #335, which replace the first draft in `docs/plans/stage-3-web.md` (R3). They follow the result, never the note.
- **No phone number, and no link to call:** FQ119's default. The address and the hours are what the visit needs.
- **No count in À traiter:** a check is never late. One nobody made leaves the list with its price's 24 hours, or a day after the draw when the shop confirmed the same amount again, and counts nowhere (FQ118).
- **The figure is shown with the checks done only,** and never « 0 sur 0 ».
- **A check opened from a list keeps its way back,** the filter and the page included.
- **The opening hours** are the shop page's own component, moved to `app/(studio)/hours.tsx`. Its line may now break after the dash without a stray space at the start of the next one, on both pages.
- **Recording takes two presses,** choosing then confirming, as the decisions on reports do: a result can't be recorded twice or changed.

## 3. Tests first

- `src/price-checks.test.ts`: only the shown fields are kept (T9), from the contract's own examples; an answer that can't be read whole is refused; where a price stands, to the second (T2); the figure; the result's body.
- `src/check-steps.test.ts`: one key per result while its words are the same, the attempt in doubt, each refusal, nothing sent before the check is confirmed (T54).
- `e2e/price-checks.spec.ts`, and the lists every page is in (`pages.ts`, `resend.spec.ts`, `navigation.spec.ts`): each state at 1280, 390, 320 and 200 %, with axe and the keyboard, before and after the scripts run, and sent again after a cut.

## 4. States

`design/reference/INVENTORY.md`: the ten S05 rows of this slice. No frame to wait for (ADR-066).

## 5. On `dev`

It merges once `api/st3-price-checks` answers there. Recording a result that takes a price down changes what testers see and can't be undone, so I ask first.
