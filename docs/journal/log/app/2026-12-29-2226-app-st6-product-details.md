#### 2026-12-29 22:26 UTC · app · app/st6-product-details · PR #580

**Did:** Read the `app` run's pictures of the shop's details, and corrected the one fault they showed: at 200 % text « Enregistrement en cours » broke inside its first word, beside « 12 s sur 30 s ». At large text the seconds now stand under the words, in the recording (`apps/mobile/src/screens/OwnDetails.tsx` `Recording`) and in a voice being heard (`src/ui/VoiceNote.tsx`), by `useStacked`.

**Why:** T51: words stay whole at 200 %. Android shares the line between the two texts where the web version wraps it, so the session's own pictures hadn't shown it.

**Verified:** `app` run 52620028653 on `464858b0b` passed; 2,601 pictures against `app/st6-bigger-photos/7e3feac`'s: 48 new, 13 changed, all on M07's product page, nothing else. A new test in `tests/product-details.test.tsx` reads both lines at text ×1 and ×2. 2,272 tests of the suites that draw these pages passed (screens, daily, products, offers, requests, product-details), with types, lint and the copy lint.

**Not verified:** The corrected line on Android, until the next `app` run; the microphone and the sound on a phone.

**Decisions and questions:** None.

**Next:** The server's part on `main` (migration 0108), `holdsLink` in the note's check, a try on `dev` and the founder's card.
