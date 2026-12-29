#### 2026-12-29 11:59 UTC · web · web/st6-small-photos · PR none

**Did:** A shop's public page (W03 / Photos) loads `StorefrontPhoto.small_url`, the small copy the API names since PR #566, on a phone whose screen shows two pixels a point or fewer; a sharper phone, a screen of 480 points or more, and a photo without a small copy load the large one, as before. `apps/site/app/boutique/[public_id]/parts.tsx` `Photos` says it with `picture` and pixel densities; `apps/site/src/storefront.ts` `photoOf` reads the address under the same Storage prefix as the large one's, and leaves it out for a photo more upright than 3:4. `docs/plans/stage-6-web.md`, section 13. Also recorded: PR #565 merged at 11:56 UTC as `c2d7cba76`.

**Why:** T52: the page loaded every photo at up to 1,200 pixels on any phone. By the copies' widths, Chrome gives a 360-point phone of two pixels a point the large one, so the densities are said outright. `dev`'s one public photo, 555 by 1,200, is 296 pixels wide in small and looked blurred at a phone's width, for 32 KB saved.

**Verified:** `apps/site`: 108 unit tests, `tsc`, eslint, prettier; the whole browser suite, 41 passed, then `storefront.spec.ts` again after the 3:4 rule, 19 passed; which copy is asked for at five sizes and densities in Chromium; the two copies of `dev`'s photo side by side. A fresh subagent's read: three points, each fixed.

**Not verified:** `ci`; a real phone; Safari, whose rule the review read in WebKit's source; `dev` with this change.

**Decisions and questions:** The 3:4 limit is this lane's choice, in the plan.

**Next:** `ci` green, its PR, its merge after the app lane's Espace Pro change.
