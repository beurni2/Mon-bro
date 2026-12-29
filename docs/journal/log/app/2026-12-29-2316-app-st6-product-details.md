#### 2026-12-29 23:16 UTC · app · app/st6-product-details · PR #580

**Did:** Had a fresh reviewer read the app's side of the shop's details against the server's code, now on `main`, and corrected the three things found:
- The words Mon Bro took off, typed again alone, are refused under the note, « Mon Bro a retiré ces mots. Écrivez autre chose. » (`apps/mobile/src/pro/ProductPageFlow.tsx` `save()`). The server changes nothing for them, and the page said « est à jour ».
- A recording under 1.5 seconds is too short (`src/pro/ownVoice.ts` `SHORTEST_MS`, 1 second before): the server refuses a file under a second, and it measures a little less than the press.
- Staff who report their own shop's details read « C’est ta boutique » and where to change them (`src/requests/reporting.ts`, `src/requests/detailsReport.ts`), since the server answers FORBIDDEN.

**Why:** The app had been built against the contract and a fake; the fake now changes nothing either when the same details are sent (`tests/fake-api.ts` `keepDetails`).

**Verified:** The reading found the rest in agreement: the upload's address, its headers and its key, the worker's check and how long the app waits for it, each refusal, a save sent again after a lost answer, who hears a recording and how long its address is good, the reports, and what a phone's recorder makes against what the server takes. 313 tests of the 12 suites that touch these files passed, three of them new or longer; types, lint and the copy lint passed.

**Not verified:** A file recorded by a real phone, saved and heard on `dev`: the server's tests use FFmpeg's.

**Decisions and questions:** None.

**Next:** `ci` and the `app` run on this head, an Expo Go link and the founder's card.
