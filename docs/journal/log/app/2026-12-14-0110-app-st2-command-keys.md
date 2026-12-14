#### 2026-12-14 01:10 UTC · app · app/st2-command-keys · PR none

**Did:** Recorded PR #139 (part 4d): approved by the founder by card at `c758723` at 00:36 UTC on 2026-12-14, squash-merged as `80d156f` at 00:37 UTC once the coordinator said no lane held `dev`; on `main` there `ci` 49186180040 and `deploy-dev` 49186180037 passed, `app` 49186180033 was still running at this commit; `app-preview` 49186241454 gave the founder's Expo Go link, sent with the steps to try it on `dev`. Then 4d's review's rule for every command (T54): `apps/mobile/src/api/commands.ts` `keepsKey(error)` (no answer, RATE_LIMITED, `signedOut`) keeps a command's key in `useCommand`; B07's publish (`src/requests/PublishFlow.tsx`), F11's suggestion and F27's answer (`src/requests/SuggestFlow.tsx`, its own `unjudged` gone) keep a held try's key after such a refusal and let a first try's go; B08's commands and zones (`src/requests/ManageFlow.tsx`) and edit (`src/requests/EditFlow.tsx`) keep what they hold. Plan: `docs/plans/stage-2-app-requests.md`, "After part 4d: a refusal that judged nothing".

**Why:** the server rolls a refusal back with its receipt (`services/api/src/command.ts`), so a 429 or an ended session judged nothing, and a try with no answer before it may have been applied under its key. Publish and B08's commands dropped that key on a 429: the next press could publish a second request, and B08's zones said « La recherche a changé » instead of reading the request.

**Verified:** `CI=1 npx jest`: 1 269 tests in 44 suites, all passed; typecheck, ESLint and Prettier clean. New: `tests/publish.test.tsx` "too many tries judge nothing…", `tests/manage.test.tsx`'s two "…too many tries…" tests, `tests/api-commands.test.ts`'s `keepsKey` test; `tests/suggest.test.tsx`'s two rate-limit tests rewritten for the new rule (a first try's key goes). Each checked by undoing its fix (publish twice, manage's two, edit, the suggestion's two, the answer, `useCommand`, `signedOut`): every one fails.

**Not verified:** `ci` on this push; the independent review; `main`'s `app` run on `80d156f`.

**Decisions and questions:** a first try refused for too many tries lets its key go in the flows that say « non confirmée » from what they hold, so an offline press later doesn't say a try may have gone; `useCommand`, which shows nothing of it, keeps it. No new FQ.

**Next:** push, `ci`, a fresh subagent's review, the PR and the founder's card (`docs/journal/app.md` section 1, "Next, in order", step 1).
