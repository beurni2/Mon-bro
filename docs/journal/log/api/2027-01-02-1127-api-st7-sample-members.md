#### 2027-01-02 11:27 UTC · api · api/st7-sample-members · PR #641

**Did:** the tests' stand-in for Supabase Storage signs its addresses with letters q to z alone (`fakeToken`, `services/api/src/storage/testing.ts`), and a guard holds it to that (`tests/src/privacy/harness.test.ts`, « the fake Storage's signed addresses »).

**Why:** `main`'s `privacy` step failed once on #640 (`4471d8f`, `ci` 53288153962, first attempt) with one finding: a planted final price in `createIntent`'s answer to the one who had just made the request. It wasn't a leak. That answer shows a photo's address, whose random word had digits 0 to 5, and a planted price is eight digits of 1 to 5.

**Verified:** in the demand part played with a counter on every text scanned (300,000 when stopped), eight such digits in a row stood nowhere in a request's answer but in its own budget, which is never drawn holding a price; the address's word is what's left. Some 370 addresses in that part against 81 prices of eight digits, then up to 981, make it one run in one to four thousand. The harness's and scanner's tests (65), the uploads' and branch photos' (61), the API's own on Storage (22), types and lint.

**Not verified:** the word itself: the scanner rightly prints no value. The whole matrix with the new addresses is `ci`'s to play.

**Decisions and questions:** none. No check changes. A plan's `terms_hash`, 64 hexadecimal digits the server works out, can still hold a price by chance, about as rarely.

**Next:** `ci` on this head, then #641's merge in its turn.
