#### 2026-12-27 22:12 UTC · api · api/st6-partner-page · PR #483

**Did:** merged `main` at `617c1a5` (PR #478, PR #481 and PR #479) into the branch, alone. Two files needed a hand: `docs/journal/shared.md`, whose first line both sides wrote, and `tests/src/privacy/world.ts`, where this branch plants the partner's pages just above the list of a payment's readers that both sides had corrected in the same words. Both sides are kept whole.

**Why:** GitHub said the pull request could no longer be merged as it was, once PR #479 was on `main`.

**Verified:** in the session on the merged tree, by `packages/contracts`' tests, the server's unit tests, the type checks and `eslint`, and the money suites that both sides touch (the pull request's body gives the count).

**Not verified:** the whole of `ci`, which plays on this head.

**Decisions and questions:** the founder had approved the head before this one, `d442aea`; this one has a card of its own.

**Next:** `ci` on this head, the founder's card, then the coordinator's order: after PR #482.
