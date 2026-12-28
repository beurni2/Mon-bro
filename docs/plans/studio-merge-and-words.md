# Studio: a merge that says all that differs, and « d’Awa » everywhere

Branch `claude/merge-unlike-17984553085370`, repairs to what's built. Sources: spec §19, §26; ux §27; studio §14.1; T47, T59,
T64; S02, S03, W03. No route, no migration, no new package.

## 1. A merge says all that differs

A merge can't be undone, and a duplicate is the same product twice. Its page already says when the two aren't in the same
category, or when their brand or their pack isn't the same. Two telephones of one brand, one with 128 Go and the other with
256, went by without a word. It now also names, beside the three checks to tick:

- the grade (« Ces deux produits n’ont pas la même qualité : … »);
- each characteristic that both state and that isn't the same (« Stockage » n’est pas pareil : « 128 Go » et « 256 Go »).

What one of the two doesn't state says nothing: a duplicate often lacks it. Two values are one whatever their case, accents,
spaces and signs (« USB-C », « usb c »), not their figures: 1,5 L is 1.5 L, not 15 L. Between two categories, the category says it alone. As before, it warns and
the person decides: a duplicate may have been entered wrong, and a merge is the way to put it right.

## 2. « de » before a vowel is « d’ »

The app writes « Voir les droits d’Awa » since Espace Pro's words. Studio and the public pages have sentences of their own:
« Produits de {branch} », « Photo de {name} », « budget IA de {month} » (« d’août »). The rule moves to
`packages/domain/src/text/fill.ts`, and the three fill their sentences with it. A name that starts with « ou » and a vowel is said « w » and keeps « de »: « Zones de Ouagadougou ».

## 3. Tests

- `apps/studio/src/catalog.test.ts`: each difference, alone and together; what's stated once; a comma; two categories.
- `packages/domain/src/text/fill.test.ts`: vowels, accents, capitals, « œ », and what stays « de ».
- `apps/mobile/tests/aloud.test.tsx`, as before the move.

## 4. The review

A fresh reader, corrected: « Zones d’Ouagadougou » isn't how it's said; two page tests still expected « de Awa »; the same
value written with another sign (« USB-C », « 1.5 L ») was said to differ.
