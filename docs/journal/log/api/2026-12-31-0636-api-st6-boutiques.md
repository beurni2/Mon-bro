#### 2026-12-31 06:36 UTC · api · api/st6-boutiques · PR none

**Did:** `tests/src/pro/storefront.test.ts` (« carries the public storefront's fields and nothing else ») names the storefront's new field, `categories`, and checks it whole: each category's id and the name buyers read, in `category_ids`' order.

**Why:** the branch's first `ci` (52915062937, at `2ae90a2`) failed on that test alone, in `database-3`: it pins the public fields, as it should, and this file hadn't been run in the session. A field added to a public answer is added there on purpose (T9).

**Verified:** the file's four tests on Postgres in the session; every other job of that `ci` run passed. The app lane laid this branch's contract over its own: its types, lint and suites over the changed pages pass, and `main`'s app passes on this branch (`mobile`).

**Not verified:** nothing on `dev`.

**Decisions and questions:** None.

**Next:** `ci` again, the pull request, the founder's card, the coordinator's slot. Then `api/st6-boutiques-news`.
