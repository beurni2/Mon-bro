#### 2026-12-16 22:21 UTC · app · app/st2-lead-thread · PR none

**Did:** By the lead, M06 / Conversation's field reads « Écrire au sujet de cette demande… » (`apps/mobile/strings/pro.json` `thread.placeholderLead`; `src/pro/ThreadFlow.tsx`, `src/lab/registry.tsx` `proThread`), « Écrire au sujet de cette offre… » staying for the offer's conversation; tested both ways in `tests/lead-thread.test.tsx`. Recorded the first commit's shots and `main`'s re-runs after Docker Hub's outage.

**Why:** The first commit's shots (`app` 49907411875 on `b71bb15`) showed the offer's placeholder on a conversation with no offer.

**Verified:** `ci` 49907411847 on `b71bb15` passed after its postgres job's re-run; `app` 49907411875 (re-run once after an `apt` 403) passed with all 891 shots, `M06-conversation-sans-offre` and the M05 states whole at 390 and 320 points and at 200 % (`evidence` `app/st2-lead-thread/b71bb15/app/`). In `apps/mobile`, `npx tsc --noEmit -p .`, eslint, the copy lint and `CI=1 npx jest tests/lead-thread.test.tsx tests/threads.test.tsx tests/lab.test.ts` pass. On `main` at `f015c51`, `ci` 49899450028's attempt 2 passed at 22:12 UTC.

**Not verified:** This commit's shots; `main`'s `deploy-dev` 49899449727 attempt 2 (its Supabase probe running at this commit); `openLeadThread` on `dev` from the app.

**Decisions and questions:** « Écrire au sujet de cette demande… » is FQ34's default for words no frame draws. No new FQ.

**Next:** `ci` and the shots of this commit; then the PR and the founder's card.
