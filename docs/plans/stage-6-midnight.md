# Stage 6: a shop that closes at midnight says so

`claude/last-small-points-179849947625727`, on 28 December 2026. The app and the documents only: no migration, no route, no new package. Its sources: spec §14, §18; T17, T48; FQ29, FQ153.

## 1. What it gives

A shop's hours are periods of one day, whose closing comes after its opening (the contract's `OpeningHours`). So « 0 h » as a closing was read as the morning's midnight and refused, « 24 h » and « minuit » weren't read, and only « 23 h 59 » passed, which nothing said.

- **« minuit », « 0 h » and « 24 h » are read as a closing,** at the shop's registration (M01) and in « Horaires d’ouverture » (M20): recorded as 23:59, and shown so afterwards, to the shop and to buyers. As an opening, « 0 h » and « minuit » are the start of the day, so « 0 h » to « minuit » is a shop open all day.
- **A shop that closes later still is told what to write:** « La fermeture doit venir après l’ouverture. Si vous fermez après minuit, écrivez « minuit ». », when the closing typed is before 6 h, and the first sentence alone otherwise: somebody who meant 17 h by « 5 h » reads what's wrong too. Its buyers read hours that are true, and shorter than the shop's; one that wants to say the rest writes it as the next day's first period, 0 h to 1 h, which the page already took (FQ153's default).

Nothing changes in what's kept or sent: a time the server took before, 23:59, whoever types it. So a phone with the version before reads it, and the end of a reservation or of a plan's collection counts to 23:59 as it already did.

## 2. In the same pull request

- The comment atop `apps/mobile/src/api/session.ts` said that a renewal whose answer was lost is good for 30 seconds: ADR-080 (PR #507) lets the phone ask again later, for as long as nobody has used the tokens it gave. The code doesn't change.
- `docs/DECISIONS.md`: the update of `api/st6-purchase-ends` stood under ADR-080, which it isn't about: it's back under ADR-079, whose locks it speaks of, word for word.

## 3. Tests

`apps/mobile/tests/`: `pro-words.test.ts` (each way to write midnight, and what isn't one), `hours.test.ts` (« Horaires d’ouverture »: midnight, all day, after midnight, the hours after midnight as a period of their own, before the opening), `pro.test.tsx` (the registration: told, then taken).

No new screen and no new state: the refusal is the field's own.
