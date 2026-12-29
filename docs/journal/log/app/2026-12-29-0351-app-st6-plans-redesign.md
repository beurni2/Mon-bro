#### 2026-12-29 03:51 UTC · app · app/st6-plans-redesign · PR none

**Did:** A shop's form for a Plan d'offre (M13) says its first price from the plan's minimum: « À partir de 3 » where it wrote « 1 », « Prix à partir de 3 acheteurs » by ear (`firstRowWords` in `src/pro/planForm.ts`, `src/screens/PlanEditor.tsx`). A first price said in words from no more buyers than the minimum is the first price (`rowsOf` in `src/pro/planSaid.ts`). « Refaire un plan avec ces prix » leaves out an older plan's price for fewer buyers than its minimum (`fieldsOfPlan` in `src/pro/shopPlanWords.ts`). The form's example and Boutique A's own plans have a minimum of 5, so that their prices agree.

**Why:** the founder's « important correction » of 29 December 2026: a price for one or two buyers contradicts a minimum of three. The server's part is the api lane's ADR-085: the first price is the one from the minimum, still sent « from 1 »; T31, T36, T48.

**Verified:** The tests of the form, of a plan said in words, of a shop's own plans and of every state in the Lab pass: 2,300 or so, run in five parts. Types, ESLint, Prettier and the copy lint are clean.

**Not verified:** The form's pictures: the next `app` run takes them. On `dev`, which refuses a second price at or under the minimum only once ADR-085 is there.

**Decisions and questions:** It was to be a small branch after this one: it's the same correction, so it's here. None else.

**Next:** `main` taken in, with the product's photos (PR #549, merged at 03:38 UTC as `c0b648226`); the pictures of the whole read and shown to the founder; the server's highest price on `main`.
