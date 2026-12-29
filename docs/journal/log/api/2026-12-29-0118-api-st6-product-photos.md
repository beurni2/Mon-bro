#### 2026-12-29 01:18 UTC · api · api/st6-product-photos · PR none

**Did:** a version of a product names up to four photographs after its main one (`more_image_ids`, migration 0103), under the trigger that already checks and locks the main one (ADR-054); `app.images_shown` says what a version shows now, a replacement in its place and a withdrawn one gone. A save takes the whole list, `image_ids`; one that names no photograph keeps those shown. `images` is answered by `getCatalogEntry`, the publication's preview, `getCampaign`, `getMyCampaign`, `compareDailyPrices` and Studio's versions; every card keeps `image`. The privacy scanner knows it. ADR-084 and `docs/plans/stage-6-product-photos.md` say it. Also: PR #546's merge, and the five sample buyers who joined the founder's first plan on `dev` (`ops` 52422171128).

**Why:** the founder, 29 December 2026: « also make it be a product can take 1-5 photos ». The shapes were agreed with the web and app lanes before the code.

**Verified:** in the session, on Postgres: 46 files, 880 tests: the catalogue's (photographs, entries, publication, search, seeds, shops' products, suggestions), the requests, offers, prices and guidance that show a photograph, a plan's drafts, page, joins and purchases, and the database's own. The whole privacy step; lint, types and the contract's checks. A fresh reader found seven points, none serious, all corrected, with a test for each claim that had none: a draft naming one withdrawn since, a plan's page after a withdrawal, the order of the locks, a suggestion's card. With 2,000 products of three versions naming five of 12,000 photographs, 20 cards' take 2.4 ms and a library page of 50 takes 9 ms.

**Not verified:** on `dev`: nothing names a list until Studio's page sends one. The pages that show several, in the app, Studio and the public site.

**Decisions and questions:** ADR-084, proposed, approved with this pull request. A resolved suggestion's product shows its main photograph alone, like any card.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go; the web and app lanes build on its contract meanwhile.
