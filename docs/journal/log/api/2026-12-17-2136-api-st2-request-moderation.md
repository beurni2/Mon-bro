#### 2026-12-17 21:36 UTC · api · api/st2-request-moderation · PR #190

**Did:** Fixed a test the clock could fail: `services/api/src/app.test.ts` "answers 503 with no body when the database doesn't, and logs only the failure's kind (T13)" refused `/monbro_app|127\.0\.0\.1|5432/` anywhere in the log, and pino's own `time` field (1797543269198, on the app lane's PR #191, `ci` run 50162288288) or `pid` can hold the digits 5432. It now refuses the planted error message's parts: `connect ECONNREFUSED`, `monbro_app`, `127.0.0.1` and `:5432`.

**Why:** The app lane found it failing on its branch (2026-12-17 21:35 UTC); any lane's `ci` could fail when the millisecond clock read …5432…. The test still catches the message leaking: each of its parts is refused.

**Verified:** `services/api/src/app.test.ts` 11 of 11; the old pattern matches a clean line with `"time":1797543269198`, the new one doesn't, and the new one matches the planted message and each of its parts (a node check in the session); prettier and eslint on the file.

**Not verified:** None.

**Decisions and questions:** None. Kept in PR #190 rather than a PR of its own, so the api lane's journal meets in two open PRs, not three.

**Next:** `ci` on this commit, `mergeable_state` and a trial merge with `main`, then the founder's card (`docs/journal/api.md` section 1, Next 2).
