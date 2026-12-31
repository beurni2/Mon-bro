#### 2026-12-31 19:41 UTC · app · app/st6-own-photos · PR none

**Did:** Adding a photo is one box, « Ajouter une photo », then « Prendre une photo » or « Choisir une photo » in a sheet; each photo has a cross in its corner (`apps/mobile/src/screens/OwnPhotos.tsx`; `src/pro/ownPhotos.ts` waits on iOS for the sheet to go before the phone's own window). « Optionnel » in place of « facultatif » in every string of the app. A Lab state more, `M07-photos-choix`. Merged `main` in at `b24f9b4f5` (PR #604, `app/st6-simple-boutique`).

**Why:** the founder, 31 December 2026 at 19:38 UTC, on the first drawing: « the photo adding by merchant is not falcultatif, it is optional, and make be much simpler and very easy ».

**Verified:** the typecheck, eslint, the copy lint, the whole app suite; the pages drawn in a browser from the Lab with real photos, and shown to the founder. Before this change, the Android pictures of the five states at 390, 320 and 200 % (`evidence` `app/st6-own-photos/baec86d/app/shots/`), nothing cut or covered.

**Not verified:** the new block on Android, and on an iPhone, where the phone's window opens after the sheet: the founder's try, once the server's part is on `dev`.

**Decisions and questions:** ADR-105 holds both.

**Next:** the `app` run's pictures of the new block; `ci`; the PR.
