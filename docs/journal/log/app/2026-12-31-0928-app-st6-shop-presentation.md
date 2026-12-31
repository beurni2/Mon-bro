#### 2026-12-31 09:28 UTC · app · app/st6-shop-presentation · PR none

**Did:** « Photo et présentation » in Espace Pro (M20): the shop's first photo, a few words and 30 seconds of its voice, all optional, one button, one change of the branch (`src/pro/PresentationFlow.tsx`, `src/pro/voiceBox.ts`, `src/screens/Storefront.tsx`, `app/pro/boutique/presentation.tsx`). On the shop's page (B31) and « Aperçu public »: its words in quotation marks, « Écouter la boutique », « Signaler » (`src/screens/ShopSays.tsx`, `src/requests/ShopPageFlow.tsx`). `useSave` says what a page left too soon couldn't. The sentence for words Mon Bro took off a product is back: one key was twice in `strings/pro.json`. PR #595 merged as `ea4db056b` at 08:06 UTC on the founder's card of 08:01; `ci` 52928580184 and `deploy-dev` 52928580187 passed.

**Why:** the founder's « Mes boutiques », §9.1: what a merchant may change of its public page, « Logo and business photograph », « Business description », « Optional boutique voice presentation », with « no additional storefront builder ». An approved shop couldn't change the photo buyers now know it by.

**Verified:** 988 tests of every suite that touches a shop, a product, a photo or a voice, then 300 of the Lab's. Types, ESLint, Prettier and the copy lint pass. Twelve faults planted one at a time each failed a test. The new states were looked at in the session at 390 and 320 points and at 200 % text. A fresh reviewer's 12 findings, then 4 on the fixes, are fixed.

**Not verified:** on a phone and on `dev`, where the server's part (PR #599) was being deployed. The emulator's pictures, to come with this push. A save that fails after its page was left says so on the fiche alone.

**Decisions and questions:** ADR-102, FQ166 (300 characters, 30 seconds, no phone number, the first photo stands for the logo, the owner and a manager, nothing of a closed shop).

**Next:** `ci` and the `app` run on this commit, the PR, its pictures read against `app/st6-mes-boutiques/c41114a/app/`, the go for the merge.
