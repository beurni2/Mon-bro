#### 2026-12-29 08:55 UTC · api · api/st6-list-with-price-contract · PR none

**Did:** `listBranchProducts`'s new answer, `BranchListedProductPage`, is named in the privacy scanner's own list for a branch's staff (`tests/src/privacy/scanner.ts`), with the fields it sends today. It replaces `BranchProductPage`, which only Studio still reads.

**Why:** `ci` 52484032059's `privacy` job failed at `0c0a81d`: the scanner refuses a shape its list doesn't name, and the last commit named the new one only in the server's own list. Nothing more was sent to anyone: the page's fields are the same, with the server's time. The session hadn't played the privacy matrix before that push.

**Verified:** in the session, the matrix's rows of `listBranchProducts`, `registerBranchProducts` and `updateBranchProducts`, for every role: nothing found.

**Not verified:** the whole matrix, which `ci` plays at this commit.

**Decisions and questions:** a product's price and count stay out of the scanner's list until the server sends them, so either found before is a leak.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go; then the server.
