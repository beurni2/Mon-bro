# Stage 6, app lane, slice 12: a shop says its plan's terms in one sentence

Branch `app/st6-guided-terms`. Screen M13 (ai §10.1). The plan it follows is `stage-6-app.md` (slice 12, approved on 26 December 2026). It needs `createCampaignGuidance` and its three companions in the contract and on `dev` (`stage-6-api.md`, slice 10).

## What a shop sees

On « Créer un Plan d'offre », under the product: « Dire mes conditions avec mes mots ». It opens one page with one field, an example (« 30 pièces, 15 000 F CFA au début, 12 000 F CFA à partir de 10 acheteurs… ») and « Remplir le plan ».

Then the plan's first page comes back with its fields filled, and one line: « Rempli d'après vos mots : garantie, pièces, prix et acompte. À vérifier. » What the shop said without one value (« 20 ou 30 pièces », « la semaine prochaine ») is named too: « À préciser vous-même : jour de fin. » The two other pages say the same of their own fields. « Continuer » is the check: once past it, a page says it no more.

« Remplir moi-même » and Back leave the page as it was.

## How it holds

- **The words fill, the shop decides** (T67). The fields are the ones the shop types in, and nothing is sent from them but by the pages' own buttons: the server checks every term again, the last page shows what buyers will read, and only « Publier » publishes.
- **Nothing is made up, nothing is dropped in silence.** A field the words don't speak of keeps what it had. One that has no single value, or that the page can't hold, is named for the shop to write (`src/pro/planSaid.ts`).
- **Prices.** Two or more said from the first buyer on are all the plan's. Otherwise each joins those on the page, in the place of the price already there for that number of buyers: « 14 000 au début » alone changes the first price and leaves the others. This is the contract's rule. « Le prix maximum » said for what is paid now clears a deposit typed before.
- **The days to collect** already on the page stay as they are when another end is said, as the contract has it: one that no longer fits is still shown, and the server's check says so on it. With no last day of the plan yet, they are left to the shop.
- **A second sentence corrects the first.** « Acompte 3 000 », then « finalement, tout payé d'avance »: the deposit goes, and the line speaks of the payment alone.
- **One message, one key** (T54). A try without an answer goes again with the same key; a session still reading is read again until it's done, ten seconds at most; one that expired gives way to a new one, once.
- **An answer that comes too late changes nothing** (T67): the shop went back to its page or closed it, or is looking at another tab. In that last case its words wait for it, and the same ones sent again get the same answer.
- **Another branch chosen meanwhile** (T20): nothing more is sent to the first one, its session is discarded at once, and what it answers is written nowhere, though the page is still open under its tab.
- **Without the guidance, the plan is written as before** (T69). Switched off, the shop is told before it writes a sentence for nothing.
- **Kept nowhere** (T20, T68). The words and the session live in the page's memory. The session is discarded when M13 closes. Which fields came from the words is kept beside the draft in memory, not on the phone.

## What isn't here

The microphone: the contract offers no voice for a plan's terms. Questions back to the shop: each message stands by itself, and a second sentence adds to the first. The line then speaks of both, on each page the shop hasn't gone past.

No frame draws this step: it's built from M06 / Décrire l'offre's parts (F26 of handoff 4) and the notice of M13's own pages.

## New words

« Dire mes conditions avec mes mots » · « Dites vos conditions » · « Vos conditions, avec vos mots » · « Par exemple : 30 pièces, … au début, … à partir de 10 acheteurs, acompte de …, fin vendredi à 18 h. » · « Remplir le plan » · « Remplir moi-même » · « Mon Bro lit vos conditions… » · « Vos mots n'ont pas pu être envoyés. Ils sont conservés. » · « Vous êtes hors connexion. Vos mots sont conservés. » · « Cette aide n'est pas disponible pour le moment. Remplissez le plan vous-même. » · « Mon Bro n'a trouvé aucune condition dans vos mots. Remplissez le plan vous-même. » · « Rempli d'après vos mots : … À vérifier. » · « À préciser vous-même : … »

## Review

Two fresh reviews, one of the whole and one of privacy alone (28 December 2026). Corrected: a branch changed while the words are read (both found it: the first branch's terms could have been written in the second one's draft); an answer that comes while the shop is on another tab; what a first sentence left to write, forgotten after a second one; the days to collect named as filled and as left at once; the words still editable while they were read; the line that says the help isn't there, kept after « Continuer »; a session replaced without being discarded. Kept: the first page names every field the words filled, on the other pages too, because that is the only place that says at once what was understood.

A third fresh review, of the whole slice on `main`'s contract (28 December 2026), found two faults in how a second sentence joins the first, and both are corrected with their tests: the line still said « acompte » after « tout payé d'avance »; the days to collect said before were emptied by another end, and still named as filled. Corrected too: the page of the words, left waiting for an answer nobody would give after a trip to another branch and back; and four guards that no test held (another branch's answer, a reading that failed, the line held back on another tab, a deposit asked for beside a full payment). Left as is: the waiting and failure lines are said by TalkBack and not by VoiceOver, as on M06 / Décrire l'offre, for one follow-up on both; the line isn't rewritten while the shop corrects a field by hand, because it stands above that field.

Found on the first pictures, at 320 points and at 200 % text (28 December 2026): when a try fails, the line that says so was under the page's bar, so nothing seemed to have happened. It's now brought into view each time, as the buyer's pages do it (`src/ui/News.tsx`), here and on M06's page of the words, which had the same fault. A fresh review of that correction found one point more: M06's words could still be edited while they were read, so the page could move as the shop typed. They're held still now, as M13's are.

## Tests

- `tests/plan-said.test.ts`: each field heard, to the page and back to the same terms; every extreme the contract allows is written or named; the prices joined; a sentence that undoes an earlier one; each page's line.
- `tests/plan-guide.test.tsx`: the three pages filled, a second sentence, nothing found, switched off before and after, a lost answer, a session still reading, expired or refused twice, too many tries, Back, a late answer, another tab, another branch and back, offline, and the session discarded.
- `tests/api-shapes.test.ts`: the session read as the contract gives it, in its own mode (T66).
