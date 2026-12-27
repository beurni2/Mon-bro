#### 2026-12-27 06:14 UTC · app · app/st6-address-check · PR #455

**Did:** Read the pictures of `04e2dc6cd` (`evidence` `app/st6-address-check/04e2dc6/app/`) and corrected what they showed, all of it in the Lab's data (`apps/mobile/src/lab/registry.tsx`): three of the new states showed another shop or another role in the header than the one the page speaks to, and the added shop's address named another zone.

**Why:** A state is what a person would see (T50): the first line of Accueil to send a shop for its check is the owner's, and « Pour répondre, choisissez Maison Awa · Gounghin » is read from another shop.

**Verified:** The 2,061 pictures of before compared by pixels with `main`'s last run (`app/st6-send-again/e4612b1`): none differs. The 36 new ones read at 390 and 320 points and at 200 % text. Types and ESLint clean, the Lab's own tests passed.

**Not verified:** The corrected pictures: the next `app` run takes them.

**Decisions and questions:** None.

**Next:** After PR #451 is on `main`: merge `main` in, `ci`, the pictures, the founder's card, the coordinator's slot. If the api lane's check state for each shop in `GET /v1/me/pro` is on `main` by then, « Changer de boutique » says which shop isn't verified, in this PR.
