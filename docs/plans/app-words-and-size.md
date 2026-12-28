# The app: amounts said in full, « d’Awa », and a lighter install

Branch `claude/espace-pro-words-179843968420142`, repairs to what's built, in both halves of the app. Sources: T47, T48,
T51; ux §22, §23; spec §33.

## The rules

1. **An amount shown is said as « 15000 francs CFA »** (T48, ux §22), never « F CFA », wherever it is: a text, a row, a
   button, a choice, a card that opens, a field's unit. The components say it by themselves (`apps/mobile/src/ui/aloud.ts`),
   so no page has to remember it. What a page already says in its own words stays as it is, amounts aside.
2. **« de » before a word that starts with a vowel is « d’ »** (T47): « Voir les droits d’Awa », « Réponse privée
   d’Alimentation Wend ». The one function that fills a sentence does it (`src/copy/index.ts` `fill`), for every sentence and
   both halves of the app; the second sentence written for one case is gone.
3. **Only the three weights in use are installed** (spec §33): each comes from its own file, not from the package's index,
   which brings sixteen.
4. **Two sentences.** A shop's offer the buyer declined is « Offre déclinée » on its page, as on its card and as the buyer
   reads it. The place of a photo that proves a problem reads « Photo de preuve », without a stand-in's « visuel non
   disponible » over a photo the buyer has just chosen.

No new page, no new package, nothing asked of the server.

## What stays as it was

- Names are never guessed at (T47): « de » changes with the letter, nothing else. A name that starts with « h » keeps « de ».
- An amount typed in a field is read as its figures, then its unit.

## Tests

`tests/aloud.test.tsx`: amounts of both written forms, the unit alone, what isn't an amount; a text, a row and a button; and
« de » before vowels, accents, capitals, figures and words that end in « de ». `tests/fonts.test.ts`: the three files, and
no import of the package's index. Every state of the Lab was read once as a screen reader hears it: no « F CFA » left.
