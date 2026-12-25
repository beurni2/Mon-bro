# Stage 3, web slice 5: Le Prix du Jour's guidance in Studio

The slice `web/st3-price-guidance` of `docs/plans/stage-3-web.md`, section 3, in two parts (PR #346, then `web/st3-guidance-switch`), because the API's part widens two lists that Studio types its pages on (`docs/plans/stage-3-web.md`, section 6, item 7).

## 1. The words, before the API's part (PR #346)

- **A fifth AI switch, `ai_price_guidance`** (ai §8.1; T66, T69), in its words: « Guidage du Prix du Jour »; turned off, « Le guidage du Prix du Jour sera suspendu. » and « Les acheteurs cherchent toujours un produit au clavier, par mots-clés, et voient les mêmes prix. » (the microphone needs the guidance too) It isn't offered in Fonctions yet: the API doesn't know it, so « Activer » would be refused (`apps/studio/src/switches.ts` `Coming`).
- **A fourth mode, `daily_price_search`** (ai §3), « Le Prix du Jour », in Usage IA and in Modèles et consignes, after Trouve-moi ça's. It shows once the API counts it.
- An AI workflow is now told by its key's « ai_ », so the switches' history reads right for one that Studio doesn't list.

No page changes today, and no route, contract or permission.

## 2. The switch, once the API serves it

Built by `web/st3-guidance-switch`, after the api lane's PR #360 (`bfe469974`, live on `dev` with the switch off).

- `ai_price_guidance` joins `AI_FEATURES` between Trouve-moi ça's guidance and the shops', and the type `Coming` goes: every key the contract names is one Studio lists, or typecheck fails. Its row in Fonctions is off until someone turns it on, through a preview, a reason and a confirmation, like the others. Turning it on on `dev` waits for the founder's own yes.
- What each guidance's switch stops now says what people lose, not that « le guidage sera suspendu »:
    - Trouve-moi ça: « Les acheteurs ne pourront plus chercher un produit en le décrivant avec leurs mots ou au micro. »
    - Le Prix du Jour: « Les acheteurs ne pourront plus chercher un prix en décrivant le produit avec leurs mots ou au micro. »
    - The shops: « Les boutiques ne pourront plus chercher un produit avec leurs mots ou au micro, ni préparer une offre avec leurs mots. » (the private offer takes no voice, `services/api/src/offer-guidance.ts`)

## 3. A refused send, while an earlier one had no answer (T54)

When a send gets no answer, it may have been recorded. If the next one is refused, the page used to be titled « Décision non enregistrée », « Fusion non faite » or « Compte non ouvert », over « Un envoi précédent est resté sans réponse : il a peut-être été enregistré. »: the title said what the line under it denied. In 26 of Studio's 37 forms.

- The title is now « Cet envoi n’a pas abouti » (`review.notTakenTitle`) everywhere, over the earlier send's line, said once. So is a field Studio refuses before sending anything: « Corrigez les champs signalés. » without « rien n’a été enregistré » (`common.fixFields`).
- With nothing in doubt, each page keeps its own title and « Rien n’a été modifié ». A new preview keeps its own title too: it records nothing.
- Checking a product's draft again while its publication is in doubt keeps saying so, whatever the checks answer (`catalogue/produits/[id]/steps.ts` `openPreview`, `checkAgain`).

## 4. Tests

- `src/switches.test.ts`: the words, and the switch not taken before the API knows it. `src/usage.test.ts` and `src/ai.test.ts`: the mode named and in its place.
- `e2e/ai-switches.spec.ts`: five rows, and Le Prix du Jour's guidance turned off and on through its preview.
- `e2e/resend.spec.ts`: each of the 37 forms, sent with no answer, then refused: the new title, the earlier send's line, and no « rien n’a été … ». On the pages as they were, 26 of them fail. `e2e/helpers.ts` `notTaken` checks the same wherever a spec reaches a refusal in doubt.
- By hand, for part 1: with the two lists widened in `packages/contracts` as the API's part will widen them, Studio's `tsc` and unit tests pass; without this branch, `tsc` fails in five files. The tests hold whether the contract's examples have the new mode yet or not.
