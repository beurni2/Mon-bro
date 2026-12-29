#### 2026-12-29 22:37 UTC · api · api/st6-shop-details · PR none

**Did:** Two corrections to tests, after `ci` 52626029619. `plainM4a` (`services/api/src/media/testing.ts`) makes one byte of sound for each frame that a length gives, no longer for each frame a header claims: `tests/src/requests/voice.test.ts` claims 200 million, and this branch had made it a file of 200 MB, which its route refused for its size. In the privacy matrix's planted world (`tests/src/privacy/world.ts`, `plantAlerts`), when a price was found to reach an alert is now two minutes to an hour before the world is made, no longer in its last minute.

**Why:** the second is no leak: the planted payments' own times are of the minute the world is made in, and the time planted for the alert was drawn at random from that same minute, to the millisecond. This once the two were the same, so a payment's own time read as the alert's, in four cells.

**Verified:** `tests/src/requests/voice.test.ts`, `price-guidance.test.ts` and `product-guidance.test.ts` (78 tests); `services/api/src/media` (42); the matrix's rows of `listMyPayments`, `getPaymentAttempt`, `searchStudioPayments` and `listPriceAlerts`; lint and format.

**Not verified:** nothing on `dev`, and no recording from a phone yet: the app's pages come next.

**Decisions and questions:** none. No check is loosened: the same time is still looked for in every answer.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then tell the app and the web lanes.
