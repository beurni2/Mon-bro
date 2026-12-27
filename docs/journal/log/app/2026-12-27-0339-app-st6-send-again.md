#### 2026-12-27 03:39 UTC · app · app/st6-send-again · PR none

**Did:** M02 / Informations demandées answers whatever Studio asks a shop for, and « Renvoyer les éléments demandés » is always there (`apps/mobile/src/pro/ResendFlow.tsx`, `src/screens/Verification.tsx`): the name, the number and the categories, saved on the business (`src/api/pro.ts` `updateMerchant`); the address and the photo, on the branch; the hours, on their own page; the documents, with the file. A branch's zone is shown with who to ask. What the server says the file still lacks is offered too, and another branch that lacks something is named. The list of items « to be sent later » is gone.

**Why:** spec §18, ux §16, T53: a shop asked for something the page couldn't send had no way to send its file again. T20 and T54: the page reads the business and the branch before it writes, shows a change made elsewhere instead of writing over it, and sends nothing more once another branch or business is chosen.

**Verified:** 1,891 tests of the pages it touches pass (send-again, pro, screens, lab, storefront, copy, routes); types, lint, Prettier and the copy lint clean; the whole suite is `ci`'s. Two fresh reviews, their points fixed with a test each. 40 faults planted one at a time in the new code: each noticed by `tests/send-again.test.tsx` (59 tests).

**Not verified:** On a phone, or against `dev`. The `app` run of this commit takes the pictures of the two new states, `M02-informations-entreprise` and its foot.

**Decisions and questions:** None new. The zone's picker comes with the check of one address (FQ146).

**Next:** `ci` and the `app` run, the pull request, `main` merged in once PR #446 is on it, the founder's card; then the web lane is told, so that Studio asks for eight of the nine items. Then the app's third repair, `app/st6-photos`.
