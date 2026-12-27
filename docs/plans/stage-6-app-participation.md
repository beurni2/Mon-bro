# Stage 6, app lane, slice 5: following a plan you're in, and leaving it

Branch `app/st6-participation`. Screens B04 (handoff 8's F01), B15 and B20 (F06, F07). The plan it follows is `stage-6-app.md` (slice 5, approved on 26 December 2026). It needs `app/st6-pay` on `main`.

## What a buyer sees

1. **On Accueil**, « Les bons plans » once they take part in a plan that runs: two at most, the soonest to close first, and « Voir tout ». One whose payment is still being checked is said by Accueil's payment card alone. Each line says the product, its shop, « Tu participes », how many payments are confirmed and until when. The whole line opens the plan. Someone who takes part in none sees nothing about it.
2. **In « Bons plans »**, the same lines come first, all of them, whatever their zones are now. A plan they're in isn't listed a second time among the others. One read earlier says when, on both pages (T52). If theirs can't be read while the zones' can, « Impossible de charger tes participations » says so above the others, with « Réessayer », and nobody is told that there's no plan.
3. **On the plan's page**, « Annuler ma participation » at the foot, until the instant the plan's terms give. Pressing it asks first, in the page: « Tu perds ta place. Tes 3 000 F CFA reviennent sur ton moyen de paiement. », with « Garder ma place » under it. If they paid fees, « Les frais ne reviennent pas. » follows (spec §13). The question comes into view as it opens, and stays until the server has answered. Without a connection, one line says why it waits.
4. **Once they've left**, the page comes back up to where it's said, and a screen reader is told: « Ta participation est annulée. », « Remboursement à venir · 3 000 F CFA », and « Je participe » again while the plan takes someone. Before the partner has said whether it was paid: « Si ton paiement passe quand même, ton argent te revient. », and nothing to pay again (T35).

A plan that's decided leaves these lines: its result is slice 6's, and it's reached from its payment.

## How it holds

- **The sum that comes back is the server's** (`back_if_cancelled_xof`), said before the question is answered. None is promised before the partner has confirmed a payment (T34, F06). « Remboursé » is shown on the partner's word alone.
- **The last instant to leave is the server's** (T1): the button and the question close at it by themselves, and the server judges a press that comes too late.
- **Sent once** (T54): one key until the server has judged it, as long as the page stays open. Opened again, it reads the plan first, and the server refuses a place that has ended. After a lost answer the plan is read again, which says whether they left; a press after that sends the same command.
- **What a press came to is said by the plan's next read.** Lost or refused, « L’annulation n’est pas confirmée. » is all that's said until then, and their payment is still one press away. Then they're out; or still in with the button, and told to try again; or still in without it, and told that it can't be cancelled any more. It's said of the place it was about, never of another they took since. Too many tries judged nothing: the page stays as it was, and what's left to wait counts down.
- **What was read before no longer holds** once they press: the lists of plans and payments are forgotten at the press itself, and once it's answered the plan's page doesn't say they take part until it's read again. Nothing of the answer is written on the phone if someone signed out meanwhile (T14).
- **« Tu participes »** is only for a place the server calls confirmed with its payment (T34); any other says « Paiement en vérification ».
- **The phone's copy** of these lines has what they say and where the place stands: no payment, no sum, no place's id (T14).
- **Asked only as often as it's useful** (T53): with a plan to follow, Accueil and « Bons plans » read theirs again every 30 seconds; someone who takes part in none is read once, as the page opens. `ci`'s whole suite found this one: Accueil asked for everyone.
- **Three features apart** (T66): these lines come from the buyer's own places, never from what they searched.

## New words

| Where | Words |
|---|---|
| B04, B15 | « Tu participes », « Voir tout » (heard as « Voir tous les bons plans »), « Impossible de charger tes participations » |
| B20, the question | « Annuler ma participation ? », « Tu perds ta place. Tes {amount} reviennent sur ton moyen de paiement. », « Les frais ne reviennent pas. », « Tu perds ta place. Si ton paiement passe quand même, ton argent te revient. », « Garder ma place », « Annulation en cours… », « Tu pourras annuler quand la connexion reviendra. » |
| B20, after | « Si ton paiement passe quand même, ton argent te revient. », « L’annulation n’est pas confirmée. », « Ta participation ne peut plus être annulée. », « Ta participation n’a pas été annulée. Réessaie. » |

## Tests

- `tests/participation.test.tsx`: the question and what comes back, the last instant, a refusal, a lost answer in its three forms, a new place taken since, too many tries, two presses, the page left or the session closed meanwhile, Android's Back, offline, a guest, Accueil and « Bons plans », theirs that can't be read, the phone's copy.
- `tests/api-shapes.test.ts`: every example of the contract's two operations passes its guard; another plan's place is refused.
- `tests/api-cache.test.ts`: what may be kept on the phone.

## In the Lab

`B04-plan-en-cours`, `B15-je-participe`, `B15-participations-non-lues`, `B20-acompte-confirme-bas`, `B20-annuler-ma-participation`, `B20-annulation-non-confirmee`, `B20-apres-la-date-limite`, `B20-annulation-en-cours`.

## Difference from the frame

F01's line has no shop. Two shops may each have a plan for the same product, so each line says « Boutique · zone », as the plans under it do.

## Review

A fresh subagent read this slice's final state on 27 December 2026 and named twelve points; all are answered here.

- **Corrected, with a test each:** what a press came to is said of its own place alone; it's said once the plan has been read again; the question stays while it's sent; their own plans that can't be read say so; the fees that don't come back; the lists forgotten at the press; the shop on each line; the wait that counts down; the refund the server already gives while a payment is checked again; the place they've just given back isn't announced to them.
- **Corrected in words:** the plan said that one key was kept even once the page was left, which isn't so and needn't be; three comments about the phone's copy.
- **Also brought into view:** what a press came to, as the question is.
- **Left as it is:** when their plans were never read, Accueil says nothing of them, as it does for a payment it couldn't read; « Bons plans » says it.
