# Stage 6: money taken for another shop, and a day that can't be read

`claude/money-nobody-asked-17984627188927`, on 28 December 2026. Migration `0100_money_elsewhere.sql`; no route. Its sources: spec §15, §16, §17; T13, T34, T35, T38, T39, T56, T59; F13; S09, S12.

## 1. Money the partner took for another shop goes back

A payment we ask for names the shop it is for. When the partner's record says that it took the money under our reference for another shop, or doesn't say for which, the payment was « à vérifier » and stayed there: its money was in none of our accounts, nobody could give it back from Studio, and its buyer couldn't pay again.

Now:

- **Only its record says so, at each answer for a day** (`FOR_ANOTHER_AFTER_MS`, `services/api/src/money/payment-word.ts` `takeForAnother`): `app.payment_elsewhere` has since when it has said it of each movement, and one it says otherwise of goes from it, so its day begins again. If it names the right shop meanwhile, the payment is the one we asked for and pays for the sale, as before. A message never counts, and an answer that can't be read changes nothing.
- **It never takes the place of the one we asked for** while the record has that one under way too. That one pays, and the record is then asked again, so that the other is recorded beside it.
- **After that day it's recorded as what it is:** money of the partner's that nobody has explained (`unexplained_funds`), on the payment itself, or on one that repeats it when the sale's own payment was taken too. `payment.for_another_shop` says so and never changes.
- **It pays for nothing.** Nobody can propose to count it as the sale's payment (`corrections.ts`): it isn't at the shop's.
- **It can go back whole,** by « Rendre cet argent » on its difference (`give-back.ts`), as money nobody asked for does. The refund says `not_asked`, and names no shop to the partner, since the sale's would be wrong. Studio's words for that reason are now true of both: « Débit qui ne payait aucun achat ».
- **Its buyer may pay again** once it's on its way back, as after any other payment given back, and never before (T35). A place in a plan ends then, with `payment_failed`, which Studio calls « Paiement non abouti » instead of « Paiement refusé ».
- The day's statement agrees with it, whichever shop its line names (`differences.ts` `gapsOfPayments`).

Money in another currency, or another kind of movement than a payment, is never recorded: it stays to be checked.

## 2. A day's statement that can't be read says why

A statement of the partner's that came and couldn't be read was dropped. Its day was among the missing ones, as if nothing had come.

- `app.unread_statement` keeps its last text as evidence, with why: a line of another day or a statement of one, lines and balances that don't go together, a line that isn't one of a statement's, or a text that isn't one. No route reads the text (T13, T56). It is asked for again as before.
- `listStudioStatements` names those days in `unread_days`, with why. The field is optional: Studio reads an answer without it, so the two can go live one after the other.
- « Relevés » says it: « Le relevé du 5 décembre 2026 ne peut pas être lu. Il est daté d’un autre jour, ou une de ses lignes l’est. Demandez au partenaire de le corriger. »

Once a statement of that day can be read, it's compared, and the day is no longer named. When many days are missing, those come first in the list, since somebody has to ask the partner about them.

The migration also has the index that `docs/plans/stage-6-partner-heard.md` left for the next change to the money's tables: S09 counts the messages nobody understood at each visit.

## 3. Studio's page of the payment

« Réponse qui ne correspond pas à la demande » says, when its money is recorded, that the partner took it for another shop or without saying which, and leads to the difference where it goes back. « Montants » keeps saying it once it's given back: « Reçu pour · Une autre boutique, ou aucune » (`for_another_shop`, optional in the contract).

## 4. Tests first

- `tests/src/money/money-elsewhere.test.ts`: another shop named, and none named: a day later in the accounts, given back whole, and the buyer pays again; put right within the day, it pays; its day counts from its record's own word, and again once it said otherwise; the one we asked for, under way beside it, keeps its place; not given back while the record says something else of it since; a message alone, another currency and another kind record nothing; more than was asked goes back too; taken back by the partner; beside the payment that pays; a refund that isn't closed while one the partner made for that other shop may be it; the statement of its day agrees before and after; and a day that can't be read, until one comes that can. `simulated-partner.test.ts` has each way a day can't be read, and `tests/src/db/payments.test.ts` what the tables refuse.
- `tests/src/pro/campaign-admit.test.ts`: a place in a plan.
- `tests/src/money/payment-record.test.ts`: two debits that can't both be right are said once, within the day.
- `apps/studio/src/statements.test.ts`, `apps/studio/e2e/statements.spec.ts` and `payments.spec.ts`: the words, an answer without the field, and one that can't be read.

## 5. Not in it

- **A partner that says otherwise once that money is recorded** (refused, another sum, or nothing at all) contradicts itself: the payment is to be checked, nothing is given back and nobody pays again until its record says the same again. When the day's statement doesn't have that money, two people may also keep our side of it on the partner's written answer, and it can then go back; when the statement has it and the record doesn't, only the partner can end it. One of another sum than asked is treated so already (`wrong_amount`).
- **A payment that the partner makes anew for the right shop, after that day,** goes back by itself as any second one does (T35), and the buyer may pay again once a person has given the first one back too.
- **While the payment we asked for stays under way at the partner,** the other one isn't recorded, however long: as before, someone here asks the partner.
- **A statement the partner corrects later** is read once, as before (FQ21).
- **A refund the partner refuses for good** waits for a person, as before: what may be done then depends on the partner's contract (`stage-4-contract.md`).

## 6. The review

A fresh reader of the first version found no way for that money to pay for something, go back twice or reach a shop. Corrected: the day counted from any word of the partner's, a message's or of another currency, and not from its record's; the payment we asked for, under way beside the other, lost its place and went back; Studio's words for the refund's reason and for the place's end weren't true of this money, and nothing said whom it was taken for once it was given back; a statement of another day or currency passed for a text that can't be read; one day that couldn't be kept kept the next ones waiting.

The same reader read the corrections. Corrected: once a message had the right payment confirmed, the other one was forgotten, though the buyer had paid twice; the words of an unreadable day's reasons weren't true of each; and two rules had no test of their own.
