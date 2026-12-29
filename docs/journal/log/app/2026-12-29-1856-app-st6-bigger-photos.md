#### 2026-12-29 18:56 UTC · app · app/st6-bigger-photos · PR none

**Did:** The second version of the larger photos (`docs/plans/stage-6-app-bigger-photos.md`, ADR-091, FQ156). The product stands whole in the middle of its card, with air all round, about two thirds of its width, instead of reaching the card's edges (`apps/mobile/src/ui/CatalogPhoto.tsx` `ROOMS`, `frameOf`, `squareIn`). « exacte » is gone from the photo and from what a screen reader hears; « représentative » stays (`strings/buyer.json` and `pro.json` `photoLike`, `photoHeard`). A failed photo has its tries again each time the network is back or the app is in front (`useTries`). Every phone loads the 320 and 640 copies, as before the photos grew (`src/api/requests.ts` `sizeFor`).

**Why:** The founder, 29 December 2026, 18:44 UTC, on the first version's picture, with a picture of their mockup: « Do not make full filling the card, but something like this and also remove the word exacte ». The rest answers a fresh review of `18a3e7ab3`: no must-fix; Accueil's weight was wrong on phones of three pixels a point, where B15 and lines loaded the next copies too; a loss of network during a try could end the tries for good; and a label had no room in a pack's card.

**Verified:** Every suite of a page that shows a photo passes, with the Lab's and the screens' (3,420 tests). `tsc`, ESLint, Prettier and the copy lint pass. Looked at with the photos of `dev` in the session's browser at 390 and 320 points and 200 % text, beside the founder's mockup; the founder has the picture (18:52 UTC).

**Not verified:** On a real iPhone: the founder's look in Expo Go. The emulator loads no photo. The picture has a square one's room until the server says `width` and `height` (`api/st6-photo-shape`).

**Decisions and questions:** ADR-091: an exact photo bears no label. FQ156: « représentative » stays by default, since the founder named only « exacte ». Tests brought to the new words and places: ten suites; none loosened. Still asked of the founder: whether Studio should let them put another photo in the place of a plan's.

**Next:** A fresh review of this version, `ci` and the `app` run, an Expo Go link for the founder, then the PR.
