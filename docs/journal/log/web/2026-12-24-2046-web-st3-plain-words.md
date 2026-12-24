#### 2026-12-24 20:46 UTC · web · web/st3-plain-words · PR none

**Did:** Studio in plain words (ADR-073, `docs/plans/studio-plain-words.md`). About 200 texts of `apps/studio/strings/studio.json`: « Produit général » for a family, « Produit exact » for a variant, « Caractéristique » for an attribute, « Autres noms » for aliases, « Brouillon · pas encore visible » for a draft, « Mises en vente par les boutiques » for the registrations' count, « ajouté » for a shop's product, « Mots des acheteurs » for the vocabulary; a category's draft says « Caractéristiques pas encore publiées », since the category itself is visible. The tick « Brouillon prêt pour la revue » and the state and filter « En revue » are gone (`src/entries.ts`, `src/entry-form.ts`). A product's, a proposal's and a suggestion's id is the last line of its facts. Indexation moved to `/reglages/ia/indexation`, under « Technique » with the AI's three pages (`src/areas.ts`, `src/old-addresses.ts`).

**Why:** The founder wrote at 20:06 UTC on 2026-12-24 that « attribut », « famille » and « brouillon », "and many things", weren't clear; read a guide to Studio's pages and words; and chose "Rename and hide" on the decision card at 20:13 UTC.

**Verified:** `tsc`, `eslint`, the unit tests (1,236), the copy lint, `format:check`; Studio's browser suite, 731 passed in three parts, and the specs each later fix touched, run again after it. PR #345 (`91a732039`) and PR #346 (`60abb6f03`) are on `main`. Its `ci` (51622081499), `web` (51622081584) and `deploy-dev` (51622081566) are green on `main`, live on `dev` at 16:44 UTC.

**Not verified:** The pages signed in on `dev`: this session can't sign in.

**Decisions and questions:** ADR-073. The count of registrations says « Mises en vente par les boutiques » where the card had offered « Boutiques qui le vendent », since the API counts registrations, not shops. Asked of the api lane, with no hurry: that the list's `state=draft` answer the drafts marked for review too.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then the founder's guide with the new words.
