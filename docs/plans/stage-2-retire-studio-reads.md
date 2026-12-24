# Stage 2: two Studio reads retired (`api/st2-retire-studio-reads`)

Studio's redesign reads every shop from `listStudioShops` (`docs/plans/stage-2-studio-shops.md`). Since the web lane's PR #315 (`739f6b3`, live on `dev` on 23 December 2026), no page asks for these two, and the web lane said so the same day:

| Retired | Was for | What answers it now |
| --- | --- | --- |
| `listStudioVerifications`, `GET /v1/studio/verifications` | S03's queue of files | `listStudioShops` with `status=submitted`, oldest submission first |
| `listStudioMerchants`, `GET /v1/studio/merchants` | S14's pick of a switch's scope, admin alone | `listStudioShops` with `q` |

A read that nothing asks is one more answer to keep private, so both go: the contract, the handlers, the whitelists, the matrix's rows and the tests. No migration. Studio is their only client, and no store build calls them.

## 1. What changes besides

- **The place among those waiting** moves from the queue (`studio-verification.ts` `positionOf`) into the list that still pages by it (`studio-shops.ts` `placeWaiting`, `cursorWaiting`): the last shop's submission, `0.` and its event's id, as before. The two other kinds of place, for files decided or never sent, went with the queue.
- **The overview's count of files waiting** is given to the roles that may list the shops (`studio.ts`), the same two as before: admin and support.
- **`getStudioVerification`, `createDocumentReadUrl` and `decideVerification` stay,** with their paths.

## 2. What the retired reads' tests proved, and where it's proved now

- **Oldest submission first; a place that doesn't move when its shop is decided or sends its file again; a cursor that names no submission:** `tests/src/studio/shops.test.ts`, the last two written here, with Studio's own decision among the cursors refused.
- **Names by their words, in French order, page by page, the same name twice:** there already.
- **Who may read:** there and in the privacy matrix, which gains the waiting list's foreign cursor.
- **No longer anywhere, on purpose:** every file in one queue, those decided and those never sent after those waiting. The shops' list gives them by status, by name.

## 3. Verified

The contract's document holds 210 operations, two fewer. The tests above, the API's and Studio's unit tests, the privacy matrix and the leak scanner.
