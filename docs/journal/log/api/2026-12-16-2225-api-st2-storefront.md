#### 2026-12-16 22:25 UTC · api · api/st2-storefront · PR #174

**Did:** Opened [PR #174](https://github.com/beurni2/Mon-bro/pull/174) at 22:24 UTC and assigned it to `beurni2`; recorded its number in section 1, the PR table and the progress file. Recorded `42f1bd7`'s `ci` (run 49897110659): attempts 1 to 3 failed only because Docker Hub refused GitHub's runners (`toomanyrequests: too many failed login attempts for username or IP address`, pulling `postgres:17.11` and the API image's Node base), as `main`'s `ci` and `deploy-dev` on `f015c51` failed then; attempt 4 passed every job but the privacy matrix's part 2, where the scanner found a planted six-digit sign-in code in a `publishCategorySchema` 404 (its body holds only `code`, `message` and `request_id`), its `x-request-id` header and its log line; attempt 5 passed every job.

**Why:** The PR's number goes in the journal before the founder's card. The part 2 finding is the API's own random request id (`req_` and 22 base64url characters, `services/api/src/ids.ts` `newId`) holding the code's six digits by chance, in a row this branch doesn't touch.

**Verified:** `ci` attempt 5 green on `42f1bd7`; the journal checks on this commit.

**Not verified:** `ci` on this commit (journal only); the reads on `dev` (after the merge).

**Decisions and questions:** None new. Follow-up (section 1, Next step 3): the scanner could skip the server's own request id before looking for planted digits, a change to a check to raise as its own PR, not made here.

**Next:** `ci` on this commit, `mergeable_state` and a trial merge with `main`, then the founder's card at this head, naming FQ88's default.
