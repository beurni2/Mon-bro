# Stage 3, slice 10: searching Le Prix du Jour in one's own words, or aloud (B10)

Branch `app/st3-price-guidance`, from `main` once slice 9 (`app/st3-favourites-savings`) is on it, and once the server's routes and flags answer on `dev`: `docs/plans/stage-3-price-guidance.md`, the api lane's, sections 2 and 3. The plan of the stage: `docs/plans/stage-3-app.md`, section 4, row 10.

**Sources:** ai §4.2, §5.1, §8.1, §11, §12, §13, §16.2; ux §08 (B10); cat §9; T2, T14, T47, T51, T52, T54, T66 to T70; FQ22, FQ51, FQ60, FQ93, FQ98, FQ100; ADR-067. Frames: handoff 6's F02 for the field and its microphone. No frame draws the rest: built from B05's parts and the brand's components.

## What a buyer sees

- **Typing works as it did.** The list of products shortens on the phone and nothing leaves it.
- **When nothing in the list has those words** (« le prix du riz »), one button under the field: « Rechercher ». Only then do the words go to the server.
- **« Mon Bro lit ta recherche… »**, with « Annuler ».
- **The products found**, on the page's own lines, with the page's own prices.
- **One short question at most**, over the products it's about: « Quelle marque ? », « Quelle qualité ? », « Quel format ? », or a characteristic with the catalog's own label. A choice answers at once; « Je ne sais pas » moves on. The products stay under it, open to a tap, so nobody has to answer. A wrong choice is undone by « Changer mon choix », at the next question or over what's found, which asks the same words again.
- **Spoken words are checked once:** « C'est bien ça ? », what was understood on a line each, and one « Confirmer » for all (T70). With two or more, each has « Retirer ».
- **The microphone in the field**, only where it works: a signed-in buyer, connected, when the server says voice is served. It's Trouve-moi ça's (B05): « J'écoute… », the words shown and editable, « Continuer ».
- **Nothing like it is followed:** the page's own « Pas de produit » and « Proposer ce produit », which carries the product understood (« sucre », « riz 50 kg ») and not the whole sentence. Followed in other sizes: those, said so; when the phone can't name them, « Le Prix du Jour ne suit pas encore ce produit dans ce format. »
- **Not understood, or not answered:** « Mon Bro n'a pas pu lire ta recherche. Écris seulement le nom du produit, par exemple « riz ». », and « Rechercher » again. Nobody read the words, so nothing says that no product was found. The list and its own search are still there (T69).
- **A guest** sees no microphone and no « Rechercher »: the page is as slice 4a left it (ai §16.2).

## How it's built

- `src/api/dayGuidance.ts`: the session's seven operations, in its own mode alone (T66), its fields listed one by one (`src/api/shapes.ts`). Memory only: a session is never in the phone's copy (T14).
- `src/daily/useDayGuide.ts`: one session a search, made by the words sent or by the microphone, never by opening the page. One call at a time, in order; an answer is drawn only if the buyer did nothing since, and one that comes after « Annuler » is kept for the same words. One key a message until it's answered; `If-Match` on each message and tap (T54). A session that ended before the words reached it gives way to another, once. Each is discarded as the next one's words go, as the page closes or as its zones change.
- `src/daily/dayGuided.ts`: what's drawn from an answer. Every word is the app's, every name the catalog's (T67). A question without a choice the catalog backs isn't asked, and the products found are listed instead. A product found is the list's own line, or the search's when the server read it since; then the list is read again too. Its price leaves at its 24th hour as the others' (T2).
- `src/pro/guided.ts`: a category's question and a characteristic's, shared with Mes produits' search (M07), which draws the same steps as before.
- `src/requests/dictation.ts`: the voice opens its session at the first press of the microphone, where B05 and M07 have one already. Cut as it starts, it can be pressed again; not served, its line says so. **On B05, M07 and B10 alike, another page opened over this one ends the microphone's press:** nothing starts, records or speaks under it. Typing while it starts lets it go too.
- `src/daily/DayFlow.tsx`: whether words and voice are served comes with the list (`words_served`, `voice_served`), the same for everyone, so the page draws nothing that would fail on its first press. When the server can't answer after all, the list is read again, and its flags with it.

## Decided here

- **The phone's list first, a model only when it has nothing.** « riz » or « huile 5 L » costs no call, no wait and no word sent (T68, T69).
- **« Rechercher » is pressed, never guessed:** nothing is sent while the buyer types.
- **Each search starts afresh.** The server never replaces what a buyer chose, so a brand tapped for the search before would narrow the next one unseen. What's in the field is what's looked for, and nothing else. It costs a session a search, of the twenty an account may start in ten minutes (FQ98).
- **No page of a session's own:** one page, one thing asked at a time, and the products always under it.
- **More than fifty zones compared** keep the page's own search: the contract's most (200 zones since ADR-113, and the app compares no more).
- **A value alone has no « Retirer »:** it's changed in the field, right above.
- « 20 produits affichés » says when the search holds more than its most.
- B10 / Marque à préciser, which slice 4a had retired, is back as this question.

## Words not in the frames

« Quelle marque ? », « Quelle qualité ? », « Quel format ? », « C'est bien ça ? », « Ouverture du micro… », « Changer mon choix », « Le Prix du Jour ne suit pas encore ce produit dans ce format. », « L'enregistrement n'a pas pu commencer. Tu peux réessayer ou écrire. », « 1 produit trouvé » and « 3 produits trouvés » (said aloud, never drawn), « Mon Bro n'a pas pu lire ta recherche. Écris seulement le nom du produit, par exemple « riz ». » The others are B05's.

## Tests

- `tests/day-guide.test.tsx`: the whole flow over the fake API: what's sent and when, and that a guest's words never are; each question; the confirmation; a cancelled, late, lost, limited or refused answer; a session that ended or ran out; a model that didn't answer in time; the switch off; other zones, also while an answer is on its way; what a screen reader hears; the discard; the microphone.
- `tests/day-guided.test.ts`: what's drawn from each step.
- `tests/api-shapes.test.ts`: the contract's examples; another mode's session refused; the two flags required.

## The Lab

Six states: B10 / Recherche, B10 / Recherche non lue, B10 / Analyse en cours, B10 / À confirmer, B10 / Marque à préciser, B10 / Choix fait. B10's list gains the microphone F02 draws.

## Review

One fresh subagent read the slice and ran it on 24 December 2026, with 43 mutations: 3 must-fix, 5 should-fix, 9 small.

- **Must-fix:** a brand tapped by mistake stayed in the search, unseen, and no later words could undo it; an answer that landed after the zones changed became the new zones' search, and the microphone then recorded in a session already discarded; « La transcription vocale n'est pas disponible » showed on every typed search where voice isn't served.
- **Should-fix:** one failed start took the microphone away for the visit; words nobody read said « Aucun produit trouvé » and offered to propose them; a proposal dropped the brand and the size; a tap could act on another search; a screen reader heard nothing as « Rechercher » appeared.
- **Small, fixed:** a recording whose session expired went unsaid; « Annuler » then « Rechercher » read the same words twice; « Rechercher » pressed as the microphone starts; a question that waited for its catalog offline; « Ce format n'est pas suivi » said when a characteristic was what's missing; « 20 produits affichés » over the list's own; a price found that the list hadn't read outlived its 24th hour by half a minute; a number's question said twice.
- **Kept:** a session that expired or isn't there isn't discarded: the server has nothing left to end.
- Each fix has its test, and 30 mutations of the new code were then run: 19 caught at once, 9 once a test was added, and 2 were lines that did nothing and are gone.
- **On 25 December,** on the server's final contract (PR 356, the draft it was built on, word for word): what a search came to is no longer said aloud over another page; it's said once B10 is back in front.
- **A second fresh subagent, on 25 December,** beside price alerts, favourites and that contract: 2 must-fix, 4 should-fix, 5 small.
    - **Must-fix:** a product opened while the microphone was starting left it to record, unseen, under that page, 30 seconds sent and transcribed (Trouve-moi ça's and Mes produits' microphones share the hook, and the fix); words said and then sent again by « Rechercher » went as typed ones, so nothing heard was asked to be confirmed.
    - **Should-fix:** an amount the list read earlier hid the one the search had just read; a microphone queued behind a cancelled search started for the zones before; « ne suit pas encore ce produit » when only the size asked wasn't followed; a choice that didn't go took away the products found.
    - **Small, fixed:** no « Changer mon choix » at a second question; « Aucun produit trouvé » for words nobody read, once offline; that hint again for words read since; « La transcription n'a pas pu aboutir » when nothing had been recorded.
    - **Kept:** once the server said voice isn't available, the microphone's line stays for the visit: read again at once, it would come and go under the finger. « Changer mon choix » and a search whose session ended send the words without their recording, which belongs to the session it was made in (the contract's): the buyer had read them before « Continuer ».
    - Each fix has its test; 20 faults were then put back, one a run.

## Not verified before the branch is pushed

The real server and a real model, a real microphone, and the Android shots at 390 and 320 points and 200 %.
