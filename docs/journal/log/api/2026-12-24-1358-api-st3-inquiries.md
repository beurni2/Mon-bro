#### 2026-12-24 13:58 UTC · api · api/st3-inquiries · PR none

**Did:** Stage 3's slice 5 (`docs/plans/stage-3-inquiries.md`), « Demander le prix »: `countPriceInquiryShops`, `createPriceInquiry`, `listMyPriceInquiries`, `getPriceInquiry` (`services/api/src/price-inquiries.ts`); `listBranchPriceInquiries`, `answerPriceInquiry`, `withdrawPriceAnswer` (`services/api/src/branch-inquiries.ts`); migration 0051 (five tables; `app.eligible` and `app.matching_registrations` take a feature and are now plpgsql). `price_inquiries` on a shop's dashboard and on Studio's page of a followed pack. Recorded the merge of PR #342.

**Why:** spec §6, ai §8.2, ux §08 (B12, M09): a buyer with no current price asks for one, and only a shop that registered the pack in a zone they chose answers, privately, for 24 hours (T65). The predicate stays one function for both features.

**Verified:** `tests/src/requests/price-inquiries.test.ts`, `tests/src/pro/branch-inquiries.test.ts`, `tests/src/db/price-inquiries.test.ts`, the eligibility, dashboard and followed packs' suites, and the whole privacy matrix; 143 tests of the slice's own files on this commit, and the leak scanner's 50; `ci` runs the rest. Three fresh reviews (the slice, privacy, then the whole again): no leak; each point fixed. Twenty rules were broken one at a time, and a test failed each time (one needed a new test first). Speed at p95 with 25 600 questions and 42 000 answers: a shop's list 70 ms, a buyer's 54, one question 28 (target 600).

**Not verified:** Nobody has asked on `dev`: Le Prix du Jour's switch is off there until the founder opens it, and no screen calls these yet. No push is sent before Stage 5: `price_inquiry.opened` waits in the outbox.

**Decisions and questions:** T24's list gains one row, the notice to a branch that a pack's price is asked (ADR-071's new line); T54 names one exception, a retry of asking, which reads the question again. Both go to the founder with the PR. A daily ceiling on the count of shops is theirs to decide before the pilot.

**Next:** `ci`, the PR, the founder's card, the squash; then slice 6, a reservation at a daily price or a private answer (`docs/plans/stage-3-api.md` section 9), which the contract's part 3 declares.
