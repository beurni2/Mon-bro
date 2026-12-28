#### 2026-12-27 21:01 UTC · api · api/st6-partner-page · PR none

**Did:** the privacy world's list of who may read an unpaid place's payment names the page of the money's measures too (`tests/src/privacy/world.ts` `plantWorld`, the places of a plan). Nothing of the server changes.

**Why:** `ci`'s `privacy` job failed twice on `f5517b21e` (run 52167383664) with one finding: `getStudioMoneyHealth` shows the id and the reference of a payment planted for a buyer's place, to Finance and to an admin. That page names the oldest payment not settled (spec §33), and Finance and an admin already read every payment to check: they're its rightful readers. The planted payment is the oldest one still waiting, now that this branch says when it was sent. The list of readers left that page out. No other role, route or value is added: a paid place's payment stays out of that page.

**Verified:** in the session, the rows of `getStudioMoneyHealth`, `listStudioPayments` and `getStudioPayment` for each role: the same finding before the correction, none after.

**Not verified:** the whole privacy matrix, which `ci` plays on this head.

**Decisions and questions:** PR #479 makes the same correction, word for word, so the two merge in either order.

**Next:** `ci`, then the pull request.
