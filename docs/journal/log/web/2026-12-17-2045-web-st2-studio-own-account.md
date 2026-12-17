#### 2026-12-17 20:45 UTC · web · web/st2-studio-own-account · PR none
**Did:** Made the site's storefront smoke test "W03 / Introuvable: an unknown, an unpublished and a malformed id answer the site's one missing page" (`apps/site/e2e/storefront.spec.ts`) compare the ids that reach the API sorted, not in order.

**Why:** Its five requests go together (`Promise.all`), so the API may see the two well-formed ids in either order; `ci` on `4e02043` (50151374046, `node` job) failed there once, with the two ids swapped. What the test checks, which ids reach the API, is unchanged.

**Verified:** The site's typecheck, ESLint and Prettier; after a fresh build, `e2e/storefront.spec.ts` three times over (33 passed). `web` on `4e02043` (50151373788) green.

**Not verified:** `ci`, `web` and `app` on this commit.

**Decisions and questions:** None.

**Next:** Push; `ci`, `web` and `app` green; open the PR, then its journal-only commit; the founder's card.
