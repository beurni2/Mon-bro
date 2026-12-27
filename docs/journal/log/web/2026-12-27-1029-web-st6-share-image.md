#### 2026-12-27 10:29 UTC · web · web/st6-share-image · PR none

**Did:** The picture a messenger shows with a Plan d'offre's link, at `/plan-offre/<public_id>/image`, from the founder's template.
- `apps/site/src/plan-image.ts`: its words, from the page's own model: the provisional price never without the maximum and what is paid now, the outcome once decided, the hour of the reading always.
- `app/plan-offre/[public_id]/image/`: drawn on the site's server with the brand's own font files, one picture at a time; `no-store`; 404 where the page is missing, 503 while the service is down or too many wait.
- `page.tsx` names the picture in its Open Graph tags, by the address the visitor used (`src/own-address.ts`); no price in the title or the description.
- `app/robots.ts` and `src/headers.ts`: messengers may read the shared pages, and no search engine lists any.
- `docs/plans/stage-6-web.md`: the two changes to the template that the plan didn't have.
- Records PR #461: merged on 2026-12-27 at `4e2b31d87` on the founder's message of 09:19 UTC, which lets recommended merges go without a card until 17:00 UTC; main's `ci` (52095047314) and `deploy-dev` (52095047335) were running at this branch's first commit.

**Why:** Slice 3 of `docs/plans/stage-6-web.md`: most people will meet a plan in a WhatsApp conversation.

**Verified:** 93 unit tests; 38 browser tests, 13 pictures looked at; `tsc`, ESLint, Prettier, the copy lint. The server built for `dev` draws the same picture on its own. One fresh review. Corrected: a shop's name whose letter (ẽ) the fonts lacked, a long title that cut its pack, capitals that overlapped, no limit to the pictures waiting, a plan nobody can join that looked open, a font that failed to load kept as failed.

**Not verified:** In WhatsApp itself: that needs a plan on `dev`, then the founder's phone.

**Decisions and questions:** The founder approves the picture on this slice's card.

**Next:** `ci` green, the PR, the founder's decision card and the coordinator's go.
