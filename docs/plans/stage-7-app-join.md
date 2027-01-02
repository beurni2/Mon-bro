# Stage 7, app lane, slice 3: joining a Plan d'achat

Screens B33 (its zones, its page) and B04 (one line). The plan it follows is `stage-7-app.md` (slice 3 there `app/st7-join`; section 3, items 5, 6, 8 and 9), approved by the founder on 2 January 2027 (ADR-114). Built on the contract's examples: the switch `buying_plans` stays off on `dev` until a plan's offer can be paid from it.

## What a buyer sees

1. **« Rejoindre le plan »**, in the bar at the foot of a plan's page, under « Aucun paiement pour rejoindre ce plan. »
2. **One question, on its own page:** « Où peux-tu retirer le produit ? », the plan's zones, ticked where they're also theirs, « Tout sélectionner », « Pour ce plan seulement. » The button says what it does: « Rejoindre avec ces 2 zones ». With no zone in common, nothing is ticked, it says so, and the button waits for one.
3. **Joined:** back on the plan, « Plan rejoint », their zones with « Modifier » beside them, the shops' offers in their zones first.
4. **« Quitter le plan »**, last and quiet, asks once: « Ce que tu as payé à une boutique ne change pas. »
5. **Accueil:** « Une boutique a répondu », with the product, when a shop answered a plan of theirs in a zone they accepted. It opens the plan, and leaves once the plan has been opened. Several answered: the last one, then the next.

A guest chooses the zones, signs in at the button, comes back to them as ticked, and presses again. Whoever started a plan has neither « Modifier » nor « Quitter le plan »: its zones are theirs for good (ADR-112).

## How it holds

- **For this plan alone** (T18): Mes zones never change, and the plan's page says « Tes zones pour ce plan ».
- **Changes name the version read** (T18). Changed on another phone meanwhile: the new zones are ticked, « Tes zones pour ce plan ont changé. Vérifie-les avant de continuer. », and they choose again. Someone who left since that read has no zones to compare: what they chose goes with the version read again. A zone closed since is taken out, and said.
- **A lost answer joins once** (T54): the plan is read again at once, then every half-minute, and as soon as it says they're in with those zones, that's the end of it. Sending again is safe: the same zones answer the same, so the contract asks for no key.
- **Mes zones that can't be read:** it's said, nothing is ticked, nor ticked by itself later. **No zone of the plan open any more:** nothing to change, and it's said.
- **An answer that comes while another page is open** takes nobody off it.
- **Nothing waits to be sent** (T52): without a connection, joining, changing and leaving are held, and say why.
- **Closed, full or removed while they chose** (T1, T9): nobody joins, and the page says what the plan says, with the way back to it. A member may change their zones once it has ended, since its offers go on, not once it's removed.
- **What a guest ticked** is in memory alone, for that plan, once (T19). To an account already in the plan, its own zones are shown instead.
- **An answer that comes after signing out** writes nothing (T14).
- **« Until when they've seen the answers »** is the server's time of the last read of the plan's offers, kept on the phone for the account with the lists, and emptied with them (T1, T14).
- **The saved lists' shape changed** (zones by id): what the phone kept before is dropped and read again (`BUSTER` 23).

## Left for later slices

Creating, closing, « Partager » and « Signaler » (slice 4); the zone asked before a payment (slice 5). A creator's zones past four are read as three and a count, and in full by a screen reader.

## Tests

`tests/buying-join.test.tsx` (31: the pages, each refusal, a lost answer, two phones, no connection, signing in, signing out, Accueil's line), `tests/buying-words.test.ts`, `tests/api-cache.test.ts`, `tests/mine.test.tsx` (what Accueil reads).

## Pictures

Four states more in the Lab, at 390 and 320 points and 200 % text: `B33-zones-du-plan`, `B33-aucune-zone-commune`, `B33-quitter`, `B04-plan-d-achat-repondu`; `B33-detail` and `B33-plan-rejoint` have their buttons. The Lab then holds 989 of its 1,000, so 11 are left for slices 4 to 6.

## Review

One fresh subagent, on 2 January 2027, on the first commit: 1 must-fix, 2 should-fix, 6 small, all fixed, each with its test.
- **Must-fix:** a join that went through was heard as « Tes zones pour ce plan ont changé… » just before « Plan rejoint ».
- **Should-fix:** a lost answer wasn't recognised when the read after it was lost too; a late answer took the buyer off another page opened meanwhile.
- **Small:** joining again just after leaving was refused once; Mes zones unread left the page silent; a plan with no open zone led to an empty list; « Enregistrer mes zones » read as Mes zones, now « Enregistrer ces zones »; the fake server answered a stranger zone unlike the contract; closing mid-choice, signing out mid-request and a creator signing in had no test.
