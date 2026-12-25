#### 2026-12-25 09:17 UTC · app · app/st4-payout-account · PR none

**Did:** Stage 4's app slice 5 (`docs/plans/stage-4-app-payout-account.md`): the account that receives a shop's payouts (M18 / Compte de versement). The account with its network, its last two digits and what its payouts wait for; « Changer de numéro » for an owner alone: the network, the number and whose it is, then a code sent to the owner's own number, over the new account written in full. `apps/mobile/src/api/payoutAccount.ts`, guards in `src/api/shapes.ts`, `src/api/cache.ts` (`NEEDS`), `src/pro/accountWords.ts`, `src/pro/AccountFlow.tsx`, `src/screens/PayoutAccount.tsx`, `app/pro/ventes/compte/`; the way in from « Argent de la boutique »; 16 Lab states and their inventory rows. The journal records PR #380's merge and `main`'s runs on it.

**Why:** the founder started Stage 4 (03:46 UTC); ux §16; spec §18, §32; T1, T6, T7, T13, T14, T20, T21, T34, T42, T44, T47 to T54; FQ129's default; handoff 7's F10.

**Verified:** The 187 tests of the files this slice touches pass in the session over `f8337fde9`, with `tsc`, ESLint, Prettier and the copy lint; the whole app's 4,087 passed at 09:13 on the tree that also holds the next two slices, and `ci` runs them all on this one. Deliberate faults in the read, the words and the flow: each that no test caught at first has a test since. One fresh subagent, privacy and money included: 2 must-fix (another number could be typed over one the server may already have; a late read could bring the last account back), 6 should-fix, 10 small, all fixed or answered (the plan's "After the independent review").

**Not verified:** its screenshots, until the `app` run; `dev`, which answers none of its calls until the api lane's payout account; the SMS; TalkBack and VoiceOver on a phone.

**Decisions and questions:** no new question; FQ129 stands on its default. Words no source gives are in the plan and the pull request.

**Next:** `ci`, the shots beside F10, the pull request, its approval and its merge; then `app/st4-shop-disputes`.
