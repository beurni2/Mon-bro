#### 2026-12-11 18:14 UTC · app · app/st2-mes-produits-catalog · PR none
**Did:** Compared the `app` run 48837159132 on `6c0d4eb` with the frames: F05 ("Marque · Toutes", "Page 1 sur 2" at its foot), F06 ("Disponibilité" under the chips) and F07 (each row's availability) match; the open brand list and the list not read with "Réessayer" read as built; nothing cut at 200 %. The Lab's `M07-variante-deja-enregistree` showed only its top, with the held line below the fold, so it now opens at its foot (`src/lab/registry.tsx`, `atEnd`). `ci` 48837159106 passed on `6c0d4eb`.
**Why:** A Lab state's shot should show what the state is about (CLAUDE.md, "Snapshot every state").
**Verified:** `tests/lab.test.ts` and `tests/screens.test.tsx` (351), typecheck, eslint and prettier on the registry; the pairs built from the run's shots beside their frames (`-resize 390x`, frame top-cropped to 390×844).
**Not verified:** The held state's new shot (this push's `app` run).
**Decisions and questions:** None.
**Next:** `ci` on this commit; the PR and a journal-only commit with its number; the held state's shot; the founder's card.
