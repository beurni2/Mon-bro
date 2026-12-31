#### 2026-12-31 07:30 UTC · app · app/st6-mes-boutiques · PR #595

**Did:** Opened PR #595 for « Mes boutiques », with `main` merged in (`c41114aaf`: the api lane's first part, PR #594, `fd2d4586d`, and the public page, PR #593, `c9d90061a`). Only the journal changes here.

**Why:** The api lane's contract and server for the shops, a shop's page and following are on `main` and on `dev`.

**Verified:** On `c41114aaf`: `ci` 52921364055 and `web` 52921364082 passed. `dev`'s own answers for Gounghin's six shops and for Debby Shop's page pass the app's guards (`isStorefrontPage`, `isShopCard`, `isPublicStorefront`), read at 07:24 UTC. The Expo Go preview is on `evidence`, `app/st6-mes-boutiques/c41114a/app/expo-go.md`, and the founder has its link.

**Not verified:** The pictures of the `app` run 52921364072. On a phone: TalkBack, VoiceOver, scanning the code. The news and the audience against a real server: their addresses answer 404 on `dev` until the api lane's next two PRs.

**Decisions and questions:** None.

**Next:** The pictures, the founder's card, the coordinator's go, the merge.
