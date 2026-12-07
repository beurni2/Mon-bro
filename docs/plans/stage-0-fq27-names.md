# Stage 0: the product names always capitalised (FQ27)

Branch `api/st0-fq27-names`, from `main` at `1907ee1` (PR #4 merged).

## Goal

The founder answered FQ27 on 7 December 2026 in the api thread: always capitalise. "Plan d’achat", "Plan d’offre" and "Prix du Jour" are always capitalised in copy, even where the specs write them in lower case ("Créer un plan d’offre" and "Confirmer mes prix du jour" in M04 and spec §18, "Créer un plan d’achat" and "Publier le plan d’achat" in B15 and B32, "Les plans d’offre" in B15 and T53). The copy lint drops the lower-case forms its default accepted, so strings that passed under the default now fail: a stricter rule, which T58 allows.

Sources: T47, T53; spec §3, §18, §41 and ADR-017 (a later explicit decision of the founder beats the sources); ux §16 (M04), B15, B32, ux §15; `docs/QUESTIONS.md` FQ27; ADR-028; the renders in `design/reference/ux-v1/`.

## What changes

1. `packages/domain/src/copy/rules.ts`: the exact forms of the three names are only the capitalised ones (`/^Prix du Jour$/u`, `/^Plans? d['’]achat$/u`, `/^Plans? d['’]offre$/u`). "bons plans" keeps sentence case: lower case mid-sentence, capitalised at the start of a string, a line or a sentence.
2. ADR-030 records the answer; ADR-028's product-name line points to it; FQ27 moves to "Decided" in `docs/QUESTIONS.md`; the journal's §0.7 and §0.8 say so.
3. `design/reference/INVENTORY.md`: KD15 lists the eleven renders (and the cover picture) that write the names in lower case, each of those states cites it, and the five that were `render` become `render · differs`.
4. Handoff 0's brief (`docs/design/handoff-0/brief.md`), not yet sent to Claude Design, asks for the capitals in its rules and item 3b.

## Tests first

`packages/domain/src/copy/rules.test.ts`:
- the UI/UX spec's lower-case strings ("Créer un plan d’offre", "Confirmer mes prix du jour", "Publier le plan d’achat", "Les plans d’offre", "Une boutique a proposé un plan d’offre") each fail with one `product-name` finding;
- the same strings capitalised pass, for buyers and for shops;
- the capitalised names pass anywhere in a sentence, after a colon and after a placeholder;
- "bons plans" passes in either case mid-sentence and fails in lower case at a sentence's start.

## Done when

`pnpm -r run test`, `lint`, `typecheck`, `format:check` and `lint:copy` pass; `ci` is green; a fresh subagent's review is answered; the founder approves.
