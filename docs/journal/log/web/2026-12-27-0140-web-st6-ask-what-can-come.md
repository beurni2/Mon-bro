#### 2026-12-27 01:40 UTC · web · web/st6-ask-what-can-come · PR none

**Did:** « Demander des informations » on a shop's file (S03) offers only what Espace Pro has a field to send again: « Adresse de retrait », « Photo de la façade », « Pièce d’identité », « Justificatif de la boutique » (`apps/studio/src/verification.ts` `ITEMS`, which the form, the draft and the body all read). A line under « Éléments à compléter » names the others (`strings/studio.json` `verification.decide.itemsHelp`), and the refusal's check page names what can still be asked for. The contract keeps its nine items, and files that name them read as before.

**Why:** The founder put a few corrections before Stage 6's building (01:21 UTC on 2026-12-27). A shop asked for something must have a way to answer (T53). The other items come back once the app sends them.

**Verified:** 1,578 unit tests, the new ones seen failing on the code before; the browser tests of a shop's file, and of every form and its sending again; `tsc`, ESLint, Prettier, the copy lint; the form looked at in 390 points. A fresh review: nothing blocking; the refusal's check page still said that anything missing could be asked for, and now names what can; « Le nom commercial » in place of « Le nom »; the inventory's row; a comment that promised too much.

**Not verified:** On `dev`, where a decision can't be undone.

**Decisions and questions:** None. For the app lane: the list to widen with its `RESENDABLE`.

**Next:** `ci` green, the PR, the founder's decision card and the coordinator's go.
