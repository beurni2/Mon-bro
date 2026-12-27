#### 2026-12-27 04:37 UTC · app · app/st6-send-again · PR #448

**Did:** One more test on this pull request, for the crossing with #446: signed out while the photo of the façade or the identity document is on its way, M02 / Informations demandées closes and nothing more goes for it (`apps/mobile/tests/send-again.test.tsx`, "signed out while the file is being sent"). `main` was merged in just before (`c09f19553`), with #446 (`e72256597`) in the state, the audit's rows and the PR table.

**Why:** T13, T20: a page of Espace Pro that's writing in several steps must stop with its session, as it stops when another branch is chosen.

**Verified:** The 61 tests of `tests/send-again.test.tsx` pass, and on the merged tree 1,947 of the pages both pull requests touch; types, lint, Prettier and the copy lint clean. #446 merged at 2026-12-27 04:34 UTC on the founder's decision card; `main`'s runs were still going when this was written. With the page's own guard taken away (`left` in `ResendFlow.tsx`), the test still passes: the end of the session stops the upload's answer too, so two guards hold it.

**Not verified:** On a phone, or against `dev`. The pictures of the two new states were read on `b0a56f770` (2,061 pictures, the earlier pages of M02 unchanged); this commit changes no page.

**Decisions and questions:** None.

**Next:** `ci` green on this push, the founder's card, the coordinator's slot, the merge; then the message to the web lane, which lets Studio ask for eight of the nine items.
