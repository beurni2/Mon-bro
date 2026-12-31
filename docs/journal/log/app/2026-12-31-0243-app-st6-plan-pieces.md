#### 2026-12-31 02:43 UTC · app · app/st6-plan-pieces · PR #592

**Did:** The findings of a third fresh review, and the pieces of a blocked sale:
- « Il n’en reste que 2. » goes with the amounts read just after it was said, and leaves once they're read again, whatever the reason; found while another page is over « Confirmer ma participation », it's shown and said on the way back, never over that page (`apps/mobile/src/plans/JoinFlow.tsx` `fewer`, `src/ui/Stepper.tsx` `inFront`).
- The box can't be ticked over amounts that no longer hold (`src/screens/Join.tsx` `held`). A place already there for another number is « réservé » once the partner has confirmed it (`joinWords.ts` `alreadySaid`). The list of a buyer's plans refuses a place its plan doesn't allow, as the plan's page does (`src/api/shapes.ts`).
- With `main` at `8d7368f99` (PR #591) merged in: M18 / Bloqué says « · 2 pièces » (`src/api/shopMoney.ts`, `src/pro/moneyWords.ts` `soldTitle`), with its Lab state, inventory row and guard.
- The journal records the pull request's number and `main`'s runs on PR #590.

**Why:** The review reproduced two faults in how « fewer left » is told (T23); the server's PR #591 sends the pieces of each sale's money (ADR-095).

**Verified:** The suites that touch the changed pages pass: 442 tests, and 152 of the Lab's screens of M13, M18 and B17. Types, lint and copy lint clean. Each correction taken out makes its test fail. `ci` 52884421962 passed at `cecb8f5a5`.

**Not verified:** On the emulator, on a phone and on `dev`; TalkBack and VoiceOver.

**Decisions and questions:** None new. The review found no way to be charged for a number that wasn't accepted, nor twice.

**Next:** `ci`, `web` and the `app` run on this head, the pictures read, the founder's card.
