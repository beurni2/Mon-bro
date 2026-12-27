# Stage 4: money that changes at the partner with no line (`claude/off-statement-179839686418913`)

A day's statement has two sums and the lines between them, and it's read only if they add up (`stage-4-reconciliation.md`, section 2). Nothing compared a day's first sum with the last one of the day before. Money that came in or left between the two showed in `opening_gap_xof`, on each day's page, with no difference to settle: nobody had it to look into, and the days after said « Tout concorde ». Each line of a statement already had to be explained; now each change of what the partner holds has to be.

Its sources: spec §15, §16, §19, §32; ux S12; T1, T9, T13, T24, T34, T38, T40, T42, T43; F13; FQ21, FQ127; ADR-077. One migration, which widens the checks of `app.difference`; no route; one new value and one new field in the contract.

## 1. What's found

- **A new movement, `off_statement`,** in the contract's `MovementKind`: money that came in or left the account at the partner with no line on any statement. It's a difference like the others (S12, « Différences avec le partenaire »): listed, counted, followed, settled.
- **When.** A day begins with another sum than the day before ended with: that's money in, or money out, for what's between the two. The account's first day is expected to begin with nothing: money that was there before Mon Bro's first payment is found too.
- **Only when both days are known.** While the statement of the day before misses, nothing is said, and nothing that was said changes. Whichever of the two statements comes last finds it, so each comparison looks at every day the partner has given, in one question (`services/api/src/money/partner-account.ts`, `changesOf`).
- **The first day may turn out not to be the first,** when the partner tells late of a debit of an earlier one: the account is then followed from that day on, its statement is asked for, and what had been said of the later one ends by itself if the two agree.
- **What's kept of it.** `partner_only`: ours is nothing. Its day is the one that began with another sum, at midnight, and that day's statement is the one that shows it. The partner gave no reference for it, so Studio reads none; the database keeps the day in its place, and so has one at most for each day that isn't settled (`difference_one_open`).

## 2. What ends it

- **The same sum, the other way, later** (`standing`). What the partner took and puts back, to the franc, are one mistake: it's settled by the partner, « Le partenaire et nos comptes disent maintenant la même chose. », and the way back opens nothing. Each ends the earliest that still stands. When the statements of both days come together, there was never anything to settle, and nothing opens. A sum that isn't the same ends nothing: a person looks at both.
- **Two people, as for any other difference (FQ127).** For money that left: our side is right, on the partner's written answer; a fee the partner kept; or a loss that Mon Bro bears. The last two are posted in our books, once, outside any payment (T40), and the two sides then begin the next days alike. For money that came in: our side is right, on the partner's written answer, and nothing else yet. What Mon Bro itself puts at the partner has no name in our books until the slice about the losses it bears.
- **What they settled stands.** Compared again, that day opens nothing more. When our side was kept and the money then goes back the way it came, nothing opens either: that's what the partner wrote. Money written off is out of our books: if it comes back, that's money in, and a new difference.
- **What waited for an approval lapses** when the money comes back first. An approval reads the statements that are here, compared or not, so a loss is never posted for money that's back.

## 3. What else changes

- **A refund or a payout that the partner has no trace of** (`stage-4-never-had.md`) doesn't leave again by itself, and isn't closed, while money that left with no line may be its: at least its sum, on a day that began after it first left. Studio already says which difference keeps it, with the way to it.
- **It holds no sale's money** (F13): it's about none.
- **The state of a day.** One that begins with another sum has a difference: « 1 différence à régler » in the list, instead of « Tout concorde ».
- **Its page.** It gains `off_statement_xof`, what the day began with more than the one before had ended with, or less, absent for as much: `opening_gap_xof` counts it beside what earlier days left. So Studio says « Elle vient des jours d'avant. » under the gap at its start only when none of it is that day's own.
- **The lock.** Two comparisons, and a comparison with a correction, take the account's own lock first, the one that closing a day already takes (`closeDays`), then the differences, and read the clock after (T1, T24).

## 4. What only the partner can say (FQ21)

- Whether a day always begins with the sum the day before ended with. One that restates its days, or moves a movement to a day it had already given, will show here each time, and its adapter has to say so.
- Whether it charges fees with no line, and on which day.

## 5. Tests first

- `services/api/src/money/partner-account.test.ts`: which changes still stand, alone: the same sum back, another sum, twice the same, in either order; then every list of up to five days of a few sums: what stands adds up to what changed, and no two of what stands are opposite.
- `tests/src/money/off-statement.test.ts`, on Postgres with a fake clock: money gone and money more between two days; the first day, and one before it told late; either of the two statements that comes last; put back the next day, or another sum; two comparisons at once; a day with a difference of its own beside; each correction and the days after it; the money that comes back after a loss, and after our side was kept; both statements that come at once; a loss approved while the statement that puts the money back is here and not compared yet.
- `tests/src/money/never-had-statements.test.ts`: a refund or a payout that may be the money that left isn't sent again nor closed, then goes on once that's settled; a smaller sum, money that came in, or a day that began before it left, holds nothing.
- `tests/src/money/statement-random.test.ts`: made-up days where the partner's sum also changes at night, and back: what's open explains every gap, to the franc.
- `tests/src/db/statements.test.ts`: what the table refuses of it.
- The contract's examples: one such difference, open and settled, and « one day begins as the day before ended » in `studio-settlements.test.ts`. Studio: the words in `src/differences.test.ts`, the field in `src/statements.test.ts`, the day's statement and the difference's page in `e2e/statements.spec.ts`, at 320, 390 and 1280 points and at 200 %.
