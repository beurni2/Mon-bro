#### 2026-12-27 02:42 UTC · api · api/st4-small-photos · PR none

**Did:** a private photo's small copy (`docs/plans/stage-4-small-photos.md`). The worker puts `small/<id>`, a JPEG of at most 640 pixels a side, beside `checked/<id>` for the photos of a request, an offer and a case (`services/api/src/upload-check.ts`); migration 0076 says which uploads have one; the retention job removes both. `PrivatePhoto` answers `small_url` beside `url`, signed together (`photos.ts` `signPrivatePhotos`): the whole photo's address for one checked before. PR #443's merge is recorded.

**Why:** a page that shows several private photos loaded each one whole. Spec §33 asks for additional photos on demand, and T52 for a useful page on a weak connection.

**Verified:** the uploads' tests (54), the offers' (111), the requests' and the leads' (55), the cases' (47), the leak scanner's (27), the privacy matrix's rows but the demand's, still being played when this was written (`ci` plays them all); contract, unit tests of the API, the domain, `tools/ops` and Studio; types, lint and copy. One photograph sent at three sizes: 374, 739 and 1 479 KB whole, 68, 67 and 65 KB small. A fresh reviewer read the diff: nothing to correct in what it does, tests added.

**Not verified:** on `dev`, until it's merged; on a phone, until the app's page shows it.

**Decisions and questions:** a photo checked before has no small copy and isn't made again: only `dev` holds any. A small copy that can't be made never refuses a good photo. `small_url` is optional in the contract until both apps read it, and always sent.

**Next:** its pull request and the founder's card; then Studio's check of a shop address by address (FQ146).
