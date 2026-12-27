# Stage 4: money that changes at the partner with no line (`claude/off-statement-179839686418913`)

A day's statement has two sums and the lines between them, and it's read only if they add up (`stage-4-reconciliation.md`, section 2). Nothing compared a day's first sum with the last one of the day before. Money that came in or left between the two showed in `opening_gap_xof`, on each day's page, with no difference to settle: nobody had it to look into, and the days after said « Tout concorde ». Each line of a statement already had to be explained; now each change of what the partner holds has to be.

Its sources: spec §15, §16, §19, §32; ux S12; T1, T9, T13, T24, T34, T38, T40, T41, T42, T43; F13; FQ21, FQ127; ADR-077. One migration, which widens the checks of `app.difference` and adds two rules; no route; one new value and two new fields in the contract.

## 1. What's found

- **A new movement, `off_statement`,** in the contract's `MovementKind`: money that came in or left the account at the partner with no line on any statement. It's a difference like the others (S12, « Différences avec le partenaire »): listed, counted, followed, settled.
- **When.** A day begins with another sum than the day before ended with: that's money in, or money out, for what's between the two. The account's first day is expected to begin with nothing: money that was there before Mon Bro's first payment is found too.
- **Only when both days are known.** While the statement of the day before misses, nothing is said, and nothing that was said changes. Whichever of the two statements comes last finds it, so each comparison looks at every day the partner has given, in one question (`services/api/src/money/partner-account.ts`, `changesOf`).
- **The first day may turn out not to be the first,** when the partner tells late of a debit of an earlier one: the account is then followed from that day on, its statement is asked for, and what had been said of the later one ends by itself if the two agree.
- **What's kept of it.** `partner_only`: ours is nothing. Its day is the one that began with another sum, at midnight, and that day's statement is the one that shows it. The partner gave no reference for it, so Studio reads none; the database keeps the day in its place, and so has one at most for each day that isn't settled (`difference_one_open`).
- **How large.** What the partner says it holds is read up to 500 billion F CFA either way: what a night changed it by then fits our tables too. A statement past that can't be read, and its day stays missing, for a person (`partner.ts`, `isHeld`).

## 2. What ends it

- **Each night's change is a difference of its own, and only two people settle it (FQ127).** The same sum the other way, another night, ends nothing by itself: in a campaign everyone pays the same price, so what leaves one night and comes back another may be two people's money. A difference ends by itself only when it was never one: the first day wasn't the first.
- **For money that left:** our side is right, a fee the partner kept, or a loss that Mon Bro bears. The last two are posted in our books, once, outside any payment (T40), and the two sides then begin the next days alike.
- **Each rests on the partner's written answer** (T34), attached to the difference first (`needs_proof`): no line says what that money was, so nothing else does. The database refuses an approval without it.
- **A fee or a loss is offered only when our books miss all of it** (`lacksIt`): at the end of the last day the partner gave, it holds less than our books by that sum at least, past what the other open differences explain. So writing one off never leaves our books below what the partner holds, and money already counted as gone, by a refund that was on no statement for example, isn't written off a second time. Not either while another open difference says that the partner holds more than we count, which may be this very money; nor while the statement of a day misses, from the account's first to the last one given, or isn't compared yet: it may explain some of it.
- **Nor while it may still be one of ours:** a refund or a payout that left before that day and whose answer hasn't come, or that ended and of which the partner says something else since: one refused that may have left after all, one confirmed that may have left twice. One it refused has its answer. One it has no trace of isn't waited for: that one waits for this very difference (section 3), and neither would ever end.
- **Until then our side alone can be proposed,** and Studio says why.
- **For money that came in:** our side is right, on the partner's written answer, and nothing else yet. What Mon Bro itself puts at the partner has no name in our books until the slice about the losses it bears.
- **What they settled stands.** Compared again, that day opens nothing more. Money written off is out of our books: if it comes back, that's money in, and a new difference.
- **An approval reads the statements that are here,** compared or not: a loss is never posted for money that a statement already here puts back.

## 3. What else changes

- **A refund or a payout that the partner has no trace of** (`stage-4-never-had.md`) doesn't leave again by itself, and isn't closed, while a difference of this kind is open on a day after the one it first left on, whichever its way and its sum: a night's change is all that moved with no line, its money and others' together. « First left » is read an hour early, for the two clocks. Closing it also asks for the statement of each day from that one on. Studio already says which difference keeps it, with the way to it. Meanwhile its buyer or its shop reads what they already read of one the partner hasn't answered about; nothing tells them of a difference (T9).
- **It holds no sale's money** (F13): it's about none.
- **The state of a day.** One that begins with another sum has a difference: « 1 différence à régler » in the list, instead of « Tout concorde ».
- **Its page.** It gains `off_statement_xof`, what the day began with more than the one before had ended with, or less, absent for as much: `opening_gap_xof` counts it beside what earlier days left. Studio says « Elle vient des jours d'avant. » under the gap at its start when none of it is that day's own, and « Elle compte aussi ce qu'ont laissé les jours d'avant. » when a part of it is.
- **A difference's page** says what the account began with more or less than the evening before; or, with `first_day`, what it already had, or already lacked. Where neither a fee nor a loss is offered yet for money that left, it says that this money may be counted already, or have left with a refund or a payout that still waits for its answer.
- **« Corriger nos comptes »** says once that the partner's written answer is needed, with one way to attach it, where each choice needs it.
- **The lock.** Two comparisons, and a comparison with a correction, take the account's own lock first, the one that closing a day already takes (`closeDays`), then the differences, and read the clock after (T1, T24).

## 4. What it doesn't do

- **Part of a night's change.** When some of it is booked already and the rest is a fee, no part of it can be written off alone: it stays open, or our side is kept.
- **Money that came in and that nobody can explain,** on a line or on none. While such a difference is open, no fee and no loss of this kind can be written off, however sure two people are of it: what left may be that very money, which our books never had. Kept as our side, it leaves the partner holding more than our books: later money that leaves can't be written off past that, and money that comes back after it was written off stays open or is kept. Both last until our books can name what Mon Bro itself puts in (the slice about the losses it bears); meanwhile such money is kept as our side, or its difference stays open.
- **A sum kept beside our books.** What they miss is worked out from every entry not yet on a closed day, each time somebody opens such a difference: measured at 0.3 s with 365 000 entries.
- **An older release after this one.** One without this movement can't read such a difference: if the API were put back while one is open, comparing the days that follow would fail, and wait, until the newer one returns. Likewise, in the few minutes between the API's deployment and Studio's, Studio's list says « indisponible » if one is there already.
- **The way between them.** Such a difference names neither the refund or the payout it may be, nor those that wait for it. Each of those that wait names it.

## 5. What only the partner can say (FQ21)

- Whether a day always begins with the sum the day before ended with. One that restates its days, or moves a movement to a day it had already given, will show here each time, and its adapter has to say so.
- Whether it charges fees with no line, and on which day.

## 6. Tests first

- `tests/src/money/off-statement.test.ts`, on Postgres with a fake clock: money gone and money more between two days; the first day, and one before it told late; either of the two statements that comes last; the same sum back another night, or another sum: each stays until two people settle it; two comparisons at once; a day with a difference of its own beside; each correction and the days after it; a fee or a loss offered only when our books miss all of it: money already counted as gone, more held elsewhere, several nights at once, a statement that misses or isn't compared yet; not while a refund or a payout waits for its answer, one that ended and is under way again included, refused or confirmed, and at once for one refused, never had, or of which there's no trace any more, which then ends too; none proposed without the partner's written answer; a loss approved while the statement that puts the money back is here and not compared yet. In `tests/src/money/statements.test.ts`, balances too far apart to be read.
- `tests/src/money/never-had-statements.test.ts`: a refund or a payout that may be the money that left, whatever its sum or its way, isn't sent again nor closed, then goes on once that's settled; the day it first left holds nothing, and one that left soon after midnight waits for that day too.
- `tests/src/money/statement-random.test.ts`: made-up days where the partner's sum also changes at night, and back: what's open explains every gap, to the franc, and nothing written off leaves our books below what the partner holds.
- `tests/src/db/statements.test.ts`: what the table refuses of it, another day's statement included; `tests/src/db/corrections.test.ts`: nothing approved of it without the partner's written answer.
- The privacy matrix plants two, the account's first day's and one between two days, with their pages, their corrections and the day's statement (`tests/src/privacy/world.ts`, `plantDifferences`): only Studio's finance and administration read them.
- The contract's examples: one open, one of money that may already be counted, one of money that came in, one of the first day; and « one day begins as the day before ended » in `studio-settlements.test.ts`. Studio: the words in `src/differences.test.ts` and `src/statements.test.ts`, the day's statement and the difference's page in `e2e/statements.spec.ts`, and its correction's in `e2e/corrections.spec.ts`, at 320, 390 and 1280 points and at 200 %.
