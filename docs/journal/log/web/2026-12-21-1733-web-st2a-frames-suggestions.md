#### 2026-12-21 17:33 UTC · web · web/st2a-frames-suggestions · PR none

**Did:** Slice 6.3b of `docs/plans/stage-2a-web-frames.md` (new section), on the mock: handoff 4's part 7 F15 to F22 with R01 and R02 for S02's buyers' suggestions and the queue's rows. The suggestion's head with its status badge and "Dernière actualisation" (`app/(studio)/catalogue/suggestions/[id]/flow.tsx` `SuggestionHead`); the description's rows and the buyer's card (`DescribedCard`, `AnonymousCard`); the review's three decisions as F15 draws them (`ReviewCard`); the decision's cards and the entry's box (`DecidedCards`, `EntryCard`); each step's problem over it, F17's boxes with the entry's kind (`ChoiceGroup`, `steps.ts` `Choice.kind`), F18's waiting card, the exchanges in view once the buyer answered (`ResolveView`, `AskView`, `RejectView`); F20's and F22's layouts (`RecordedView`, `ConflictView`); the queue's rows with badges and named buttons (`catalogue/page.tsx`); `app/globals.css`; one key (`catalog.queue.sourceBuyerBadge`), two unused removed; eight inventory rows `built`. Also records PR #250's merge (`f7e9fcf`) and `main`'s runs on it (`ci`, `web`, `deploy-dev` and `app`, all green).

**Why:** The plan's slice 6: this lane's states rebuilt from handoff 4's frames, the founder's "ok" at 23:42 UTC on 2026-12-20.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,163; the changed specs (submissions, suggestion decisions, catalog) 32 of 32 after the review's fixes; the whole smoke suite 465 of 465 (9.8 min) after the review's fixes; `pnpm run format:check`; the shots read beside the frames (`/tmp` side-by-sides).

**Not verified:** On `dev` (a suggestion's decision there can't be undone: the founder's own yes and a `dev` claim). `web`'s and `app`'s runs come with the push.

**Decisions and questions:** Kept differences in the plan's section and each inventory row: the queue's chips, a suggestion's row named by its product, the head's badge where F15 to F21 draw none, "Reçue" a row, no "Variante exacte" or "Version publiée" (the API's entry names neither), F20's resolution note (not in the API's answer), untitled panels where a title would be new words, F22's card words, slice 6.4's operator line. The exchanges come into view on F17 and F19 once the buyer answered meanwhile (the review's must-fix). No new words.

**Next:** Push; `ci`, `web` and `app` green; open the PR, assign it, record its number; then the founder's card.
