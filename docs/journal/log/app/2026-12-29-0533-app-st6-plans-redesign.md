#### 2026-12-29 05:33 UTC · app · app/st6-plans-redesign · PR #553

**Did:** One test corrected so that this branch and the server's starting price (PR #552) pass together: in `apps/mobile/tests/api-shapes.test.ts`, « a plan's steps start at one buyer… » builds plans over the contract's example and now leaves the example's own `starting_xof` out. PR #552's example has 15 000 F CFA, above its own first price; the test's plans start at 15 000, which the app rightly refuses beside a starting price of 15 000 (it must be above the maximum, ADR-087).

**Why:** The two pull requests merge without a conflict and each is green alone, but `main` would have failed with both. The check of the two together, before either merges, found it.

**Verified:** The two together, in a scratch copy never pushed (this branch at `5c897f11d` with `d8fe1bf78`, plus the shop's own field being prepared): the app's whole suite, 5,680 tests, passes with this correction, and types and copy lint pass. On this branch alone the corrected file passes too (68 tests).

**Not verified:** The pictures: the `app` run on `357d4fd25` (52453552062) is under way. The starting price from the server, until PR #552 is on `dev`.

**Decisions and questions:** None.

**Next:** The pictures read and shown to the founder, then the founder's approval at the head and the coordinator's slot. After both pull requests: the shop's field « Prix de départ · facultatif » in its form, in a branch of its own.
