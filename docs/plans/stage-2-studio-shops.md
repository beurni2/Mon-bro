# Stage 2: the shops in Studio, listed and opened (`api/st2-studio-shops`)

The web lane's ask 2 for Founder Studio's redesign (`docs/plans/studio-redesign.md` section 6; `docs/mon-bro-studio-redesign-spec-v1.md` §7.1, §7.3), its shapes agreed on 23 December 2026. No migration: three reads over what the API already holds.

## 1. Three reads beside today's (`services/api/src/studio-shops.ts`)

| Operation | Answers | Who |
| --- | --- | --- |
| `listStudioShops`, `GET /v1/studio/shops` | The shops: branches, localities, where the verification stands, the last change | admin, support |
| `getStudioShop`, `GET /v1/studio/shops/{merchant_id}` | One shop: its details, its verification, each branch with its public page, its products counted and its team | admin, support |
| `listStudioBranchProducts`, `GET /v1/studio/branches/{branch_id}/products` | A branch's registered products, as its own staff list them | admin, support |

- **The same two roles as a verification** (`getStudioVerification`), which already shows them a shop's branches and documents' facts. Finance is refused.
- **`listStudioMerchants` stays as it is,** for S14's pick of a switch's scope, admin alone. Widening it would fail Studio's own checks on `main` (`apps/studio/src/roles.test.ts`, and the page that picks a shop) until the web lane's next pull request. It can go once S14 reads the new list. **Update, 23 December 2026:** it does since the web lane's PR #315, so `listStudioMerchants` and the verification queue's `listStudioVerifications` are retired (`docs/plans/stage-2-retire-studio-reads.md`), and the queue's cursor below is now this list's own, `placeWaiting`.

## 2. The list

- **`q`:** each word starts a word of the business name or of one of the branches' names, folded as the catalog folds text. A merchant's or a branch's whole id finds its shop; a part of one finds nothing.
- **`status`, `locality_id`, `zone_id`:** the last two ask for one branch in both.
- **Order:** by business name, then id. With `status=submitted`, oldest submission first, as the verification queue: by name alone, the longest wait would be hidden.
- **The cursor** names a place that never moves: the last shop's name as the page read it, with its id, or, for those waiting, the queue's own cursor (`studio-verification.ts` `positionOf`). So a shop renamed or decided between two pages hides nobody. A cursor of the other order is refused (`INVALID_REQUEST`, `param: cursor`).

## 3. One shop

- **`published`, `public_id` and `standing`** come from the storefront's own rule (`authz/decide.ts` `storefrontPublished`), the one guests' pages ask. The last two are absent while guests can't open the page, so Studio links none that would answer « introuvable ».
- **The team** is who has access now: active, then invited, each by role, what the role allows, the number's last two digits and the end, if it has one. A grant revoked, expired or not started yet isn't there. The owner has every branch, so they're said once.
- **Never a staff member's or the owner's name (T13), nor a whole number.** Studio's specification asks for "granted branch roles and effective access, not secrets" (§7.3), and an operator reads masked identifiers by default (T13).
- **Never a price, a stock quantity, an offer, a buyer, a document or the verification's history** (§7.3: no private offers in the general record). The page links to the verification for the last two.

## 4. Tests first

- `tests/src/studio/shops.test.ts`: who may, on a shop that exists and one that doesn't; the list's words, ids, places, status and both orders, French letters among them; a decision, and a new name, between two pages; the other order's cursors; when a shop last changed. One shop whole, before and after its approval, with a branch added since and a zone closed; what Studio asked for; the team masked, with a revoked, an expired and an invited member, and no name or number anywhere in the answer. A branch's products equal to what its staff read, for each state and page.
- The privacy matrix: each read as every role, with its missing object and its foreign cursor. Its world says where Studio's support and admin may read each shop value: branch names and ids in the list and the page, a landmark, a photo and a team's grants in the page alone, registrations in the products' list alone (`tests/src/privacy/world.ts` `inShops`). A revoked grant, the owner's own and any staff name stay findings.
- `packages/contracts/src/contract.test.ts`: the examples.
