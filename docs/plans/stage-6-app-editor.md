# Stage 6, app lane, slice 7: a shop creates a plan

Branch `app/st6-editor`. Screen M13 (handoff 8's F12 to F14; its check's D3, D11 to D13, D15). The plan it follows is `stage-6-app.md` (slice 7, approved on 26 December 2026). It needs the shop's part of the contract on `main` (`stage-6-contract.md`, part 2) and `app/st6-outcome`.

## What a shop sees

« Créer un Plan d'offre » is on a product in Mes produits, and in Offres, where a page asks which product first. Only for a role that may publish. Then three short pages:

1. **Créer un Plan d'offre**: the product and its photo as buyers will see them; « Garantie », « Pièces pour ce plan » with what is free in stock, « Nombre minimum d'acheteurs » and what happens below it, « Une pièce par acheteur. »
2. **Le prix**: the first buyer's price, then one to three lower ones, each « À partir de » a number of buyers; and what the buyer pays now, a deposit whose allowed sums are written under its field, or the maximum price.
3. **Vérifier et publier**: the day and the hour of the end; the first and the last day to collect, already filled in; then what buyers will read, the least a piece brings the shop, and « Publier ».

A shop that can't publish yet reads why, in place of the pages. So does one whose product has no photo from Mon Bro yet (FQ67).

## How it holds

- **The server checks, the app says it** (T31). Each page's « Continuer » sends the terms as they are typed; what's wrong is written under its own field, with how far it may go. The app holds no limit of its own: how many prices, how long, which deposit are read (FQ131 to FQ133, FQ141).
- **What's published is what was read.** The third page shows the server's own reading of the terms, and « Publier » sends the hash that names it. If the product, the stock, the hours or the date moved meanwhile, nothing is published: the page is checked again and says so.
- **No more pieces than the shop has free** (T23, A09): on the field, with the branch and what it has; and when the last ones go between the check and « Publier », M11's own page.
- **Published once** (T54). The key and the terms go into the draft on the phone before the first try. Until an answer to that key is read, even after the app was closed, the page only offers to send that same thing again, and says which plan it is. A refusal that judged nothing (no right, no such branch) after a lost answer keeps the key too. An answer that comes once the page is left, or for a branch no longer in front, is said the next time: the list of products shows « Publication à vérifier ».
- **The phone's note is never taken for empty** when it couldn't be read: no plan is written before it has been.
- **The draft stays its branch's** (T20, T52): one for each product of a branch, in the phone's secure storage, for the session that wrote it; the three newest, and every one already sent. Leaving the page keeps it, publishing deletes it, signing out deletes them all, and changing branch asks about it as for the other drafts, except for one already sent.
- **The server's clock** (T1): the days offered for the end are counted from the server's answer.
- **The account paid** is named to whoever may read it, the owner and the finance role (FQ129). A manager reads the sums alone.
- **Simulated money says so** (T44) on the two pages with prices.

## What isn't here

A plan that opens later, and an end to cancellations before the plan's: M13 asks neither. A photo of the shop's own (CAT-08). The plan's page once published, its cancellation and « Partager » (slices 8 and 11).

## New words

FQ138's ten are used as written there. New ones are listed in the pull request: the page that asks for the product, the refusals under the fields, why a shop can't publish yet, and « Votre plan est publié ».

## Tests

- `tests/plan-form.test.ts`: the fields to terms and back, the days offered, each refusal's words on its field.
- `tests/plan-drafts.test.ts`: what the phone keeps, and that only its own answer takes a key off.
- `tests/plan-editor.test.tsx`: the three pages, who may, what stops, the refusals, the draft after a restart and for another branch, a lost answer, a stale check, too few pieces at the last moment.
- `tests/api-shapes.test.ts`, `tests/storage.test.ts`, `tests/leaving.test.tsx`: the answers taken, the draft gone with the account.

## Review

Two independent reviews by fresh subagents, the second on money, access and publishing once. 27 points; all are fixed, each with a test.

- **Publishing twice:** « Réessayer » in the failure sent what the page was drawn with, not what the phone held; changing branch could drop a plan already sent; a refusal for rights after a lost answer let go of its key; a note the phone couldn't read was taken for an empty one; a fourth draft could push out a plan already sent; an answer that came late could settle another try.
- **Reading:** the edition shown could be the one from before a refusal; the end of the plan wasn't in it; a deposit's allowed sums could be those of the prices before; the earliest hour was said to the second, and a wrong day on the hour.
- **Use:** « Continuer » could move someone who had left the page; the focus went to the first wrong field before the answer said which; a plan ready to read, and one published, weren't announced; a fourth draft took the oldest's place without a word; the plan sent wasn't named.
