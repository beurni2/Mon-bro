#### 2026-12-28 01:59 UTC · web · web/st6-shop-words · PR none

**Did:** Studio's words about Plans d'offre on a shop's page and before they're turned off (S01, S03, S06, S14).
- S03: whether the shop can publish a plan, and what it lacks, in plain words (`apps/studio/src/verification.ts` `plansStanding`, `plansLack`); what an approval doesn't give; an activity left out can't be added later; a restricted shop publishes none.
- S14: what becomes of the plans already published when Plans d'offre or Participations payantes is turned off; that paying needs its own switch.
- S06: a plan closed to new buyers under its minimum says that money goes back if it isn't reached (`src/plans.ts` `keptKey`). S01: closing a zone or a locality stops its plans' new buyers.
- One new row and four notes in `design/reference/INVENTORY.md`.
- Records PR #491, merged on 2026-12-28 at 01:34 UTC (`3bd0ab6ae`) at `ce169a633`, on the founder's card of 01:32 UTC.

**Why:** The server on `dev` already answers what a shop lacks (`services/api/src/authz/campaigns.ts`), and Studio showed it with the contract's own labels (« Préparation opérationnelle »). The founder asked for plain words (ADR-073).

**Verified:** 1681 unit tests; `tsc`, ESLint, Prettier, the copy lint; in a browser, the specs of S01, S03, S06, S14 and the shops; the pictures looked at. A fresh review against the server's code: ten findings, each fixed but the limit below. **Against the api lane's prepared server, on one machine** (never `dev`): the shop's page in seven standings (two addresses, one address, just sent, approved without the activity, restricted, switched off by itself, suspended) and both switches' previews; each sentence was true.

**Not verified:** `ci` on this commit. On `dev`, signed in.

**Decisions and questions:** FQ34's « Identité de règlement », « Préparation opérationnelle » and « Activation du service » leave Studio's page, as ADR-073 asks; they stay in Espace Pro's M19. No running plan is spoken of before a restriction: Studio only restricts a shop never approved before, which has none (`docs/plans/stage-6-web.md` section 3 asked for it; it comes with Stage 8's restriction of an approved shop). A known limit: before an approval, the server counts any open address, so when only an address added since is open, the sentence can leave out that Plans d'offre must be opened.

**Next:** `ci` green, the PR, its approval.
