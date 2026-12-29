#### 2026-12-29 18:38 UTC · app · app/st6-bigger-photos · PR none

**Did:** A product's photo fills its card, and « Photo non disponible » is said only for a photo that can't be loaded (`docs/plans/stage-6-app-bigger-photos.md`). `apps/mobile/src/ui/CatalogPhoto.tsx`: no image is mounted for one that waits its turn; one that fails is asked for again after 2 and 6 seconds, then once the network is back (`useTries`); the picture itself, whole, reaches its frame's edges once the server says its pixels (`squareIn`), in a frame of its own shape (`frameOf`). A plan's and a pack's photo go to their card's edges (`src/screens/PlanTile.tsx`, `PackTile.tsx`); one pack alone in Le Prix du Jour takes the whole width (Lab `B10-un-seul-produit`). The copies follow the phone's pixels (`src/api/requests.ts` `sizeFor`). Records PR #571's merge.

**Why:** The founder, 29 December 2026, 18:17 UTC, with three pictures of their iPhone: « Products images are small in the cards and some pictures show indisponible ». The missing ones were this lane's fault (PR #553): `<Image source={undefined}>` for a photo that waits, which iOS reports as an error (React Native 0.88.1, `Image.ios.js`, `RCTImageLoader`), kept for good. The four photos and their sixteen copies answer 200 on `dev`.

**Verified:** The app's suites of every page that shows a photo pass, with the Lab's and the screens' (38 suites), `tsc`, ESLint, Prettier and the copy lint too. Looked at with the photos of `dev` in the session's browser at 390 and 320 points and 200 % text, outside the repository; the founder has the picture. `main` at `98a53b43f` (PR #571): `ci` 52555122238 and `deploy-dev` 52555122383 passed.

**Not verified:** On a real iPhone: the founder's look in Expo Go. The emulator loads no photo. The larger picture needs the server's `width` and `height` (`api/st6-photo-shape`); until then the whole square is drawn, in the larger frames.

**Decisions and questions:** One test brought to the new behaviour (`tests/my-reservations.test.tsx`: offline it says so at once, online after two more tries). To the founder: the plan keeps the photo it was published with (T72); should Studio let them put another in its place when they withdraw it?

**Next:** A fresh review, `ci` and the `app` run, an Expo Go link for the founder, then the PR.
