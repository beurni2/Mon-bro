# The app: amounts said in full, « d’Awa », and a lighter install

Branch `claude/espace-pro-words-179843968420142`, repairs to what's built, in both halves of the app. Sources: T47, T48,
T51; ux §22, §23; spec §33.

## The rules

1. **An amount shown is said as « 15000 francs CFA »** (T48, ux §22), never « F CFA », wherever it is: a text, a row, a
   button, a link, a choice, a card's title, a card that opens, a field's unit, its help and its refusal, a line said when
   it appears. The shared components say it by themselves (`apps/mobile/src/ui/aloud.ts`); a page that writes a label of
   its own asks the same function. What a page already says in its own words stays as it is, amounts aside. A figure
   somebody typed another way (« 12 000 F » with plain spaces) is never read by halves: it stays as they wrote it.
2. **« de » before a word that starts with a vowel is « d’ »** (T47): « Voir les droits d’Awa », « Réponse privée
   d’Alimentation Wend ». The one function that fills a sentence does it (`src/copy/index.ts` `fill`), for every sentence and
   both halves of the app; the second sentence written for one case is gone. A product's name isn't put after « de »:
   « Disponibilité, Huile végétale ».
3. **Only the three weights in use are installed** (spec §33): each comes from its own file, not from the package's index,
   which brings sixteen.
4. **Two sentences.** A shop's offer the buyer declined is « Offre déclinée » on its page, as on its card and as the buyer
   reads it. The place of a photo that proves a problem reads « Photo de preuve », without a stand-in's « visuel non
   disponible » over a photo the buyer has just chosen.

No new page, no new package, nothing asked of the server.

## What stays as it was

- Names are never guessed at (T47): « de » changes with the letters, nothing else. A name that starts with « h » keeps
  « de », and so does one that starts with « ou » and a vowel, which is said « w »: « de Ouagadougou », « de Ouédraogo ».
- The public site and Studio have sentences of their own with « de {nom} »: their repairs come with Studio's.
- An amount typed in a field is read as its figures, then its unit.

## Tests

`tests/aloud.test.tsx`: amounts of both written forms, the unit alone, figures typed another way, what isn't an amount; each
shared component; and « de » before vowels, accents, « œ », capitals, figures and words that end in « de ».
`tests/fonts.test.ts`: the three files, and no import of the package's index anywhere in the app. `tests/screens.test.tsx`
reads every state of the Lab as a screen reader hears it: no « F CFA » left.

## The review

A fresh reader at `c469101d`, corrected: a figure somebody typed with other spaces could be said as another sum; a link, a
card's title, a help and a line said when it appears weren't covered; « œ » is a vowel too; a product's name after « de »;
the test on the type looked at one file alone. Another, reading the same rule for Studio: « d’Ouagadougou » isn't how it's
said.
