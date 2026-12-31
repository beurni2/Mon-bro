#### 2026-12-31 00:16 UTC · app · app/st6-listed-first · PR none

**Did:** The new Trouve-moi ça (`docs/plans/stage-6-app-listed-first.md`, ADR-097, FQ161), over the server's PR #584 and PR #587:
- « Que cherches-tu ? » asks for the product and « Ton prix maximum » on one page (`src/requests/FindFlow.tsx`).
- « Chercher » shows what shops list: « Trouvé à ton prix », each product at its shop, with « Réserver »; « Pas encore à ton prix »; or « Aucune boutique ne l’affiche » (`src/requests/ListedFlow.tsx`, `listedWords.ts`, `src/api/listed.ts`). A request leaves only on « Envoyer ma demande », in the last two.
- « Précise ta demande » is optional, B07's review page is gone, and a try with no answer keeps a page of its own (`usePublish.ts`).
- A shop reads that the buyer looks for cheaper, never the price; a request sent to its category is answered from a product it sells there, or after adding the one asked for (`src/pro/LeadsFlow.tsx`, `leadWords.ts`, `OffersFlow.tsx`).
- 41 new Lab states and 16 retired, with their inventory rows; four audit rows. The journal records PR #586's merge and what the founder heard on a real phone (« Yes I hear it », 21:04 UTC, PR #580's recordings).

**Why:** The founder's words of 30 December 2026 (21:09 UTC) and their « Build it this way » at 21:21 on the drawing.

**Verified:** The whole app suite on this code, 5,909 of 5,909, before `main` moved; since, over `main` at `4b6551916`, 2,313 tests of the suites these pages touch, then 518 of their neighbours, all passed. Types, lint, copy lint, no unused string. Two fresh reviews by subagents that hadn't seen the work, one of them on privacy and lost answers: every finding corrected. The new pages looked at in the session at 390 points, and at 320 with text at 200 %.

**Not verified:** On the emulator, on a phone and on `dev`; TalkBack and VoiceOver.

**Decisions and questions:** ADR-097. FQ161: the buyer's price is asked for; default stands until the founder answers.

**Next:** `ci`, `web` and the `app` run on this head, the PR, the pictures read, the founder's card.
