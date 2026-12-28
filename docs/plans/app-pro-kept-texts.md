# The app: what a shop typed is there when it comes back

Branch `claude/espace-pro-kept-texts-17984678344301`, repairs to what's built in Espace Pro. Sources: spec §5, §18; ux §16; T7, T10, T14, T20, T52, T54.

A shop's page already kept what was typed on « Fiche de la boutique » (handoff 4's part 6), and an offer or a proposal is
kept on the phone by « Garder le brouillon ». Four other texts were gone as soon as the page was left: a message to a
buyer, the opening hours, a product proposal, and an answer to the catalogue's team.

## The rules

1. **What's typed and not sent is there on return,** without a question on the way out: the words of a conversation, the
   week's hours with a day set apart or a time not finished, every field of « Ajouter un produit non répertorié », the answer to
   « Une précision est demandée ».
2. **In the phone's memory only (T14),** under its shop: it goes at sign-out, when the app is closed, and as soon as the
   right to the page is lost there (T20; `src/api/cache.ts` `NEEDS`). A conversation that isn't there any more takes its
   own words with it, and no other's (T7), once its request or its offer, read since the page opened, says so: an answer kept
   from before may be about a request that has opened again. « Garder le brouillon » stays the way to find a proposal after a restart.
3. **Each text for what it was written about.** A conversation's words are the same one's by the request or by its offer,
   for that shop alone. A proposal's are kept by the way it was opened: a search's words open their own form, never an
   earlier one. An answer is for the question it answers: once the proposal has another version, it isn't shown. What was
   changed over the shop's draft goes with the draft, sent or deleted, and a proposal sent deletes the draft it came from,
   never one kept in its place since. « Garder le brouillon » takes the place of what was
   typed in the plain form, as of an earlier draft, but never of a send in doubt.
4. **A send nobody knows the end of is still said on return (T10, T54).** A message or a proposal whose answer was lost
   shows « Réessayer », holds its words, and goes again as the same one: one message, one proposal, with the photo it
   had. A refusal that judged nothing leaves it so, whichever visit sent it; once every try was refused, or one of them on its
   merits, the form is free. A message's words can't be changed
   while it's in doubt, as on a buyer's page (F34): other words would be a second message. A first message counts as on its
   way from the moment its conversation starts to open, on a buyer's page too: whoever comes back meanwhile can't send it
   twice.
5. **Hours changed from another phone meanwhile are said,** as after a refused save: the days typed here stay, the others
   show what's saved now, and nothing is sent before the person looks. When nothing is left to save, nothing is said.
6. **An answer opens nothing over the page in front.** With another tab in front, the proposal's page opens when the
   person comes back to the form, which can't go twice. The end of an earlier visit's send changes nothing of what was
   typed since. A proposal left while its photo goes up isn't sent: what was typed is there, and its photo is chosen
   again.

No new page, no new sentence, no new package, nothing asked of the server.

## What stays as it was

- Changing shop asks about the drafts kept on the phone, as before; what's in memory waits under its own shop.
- A stock count left is given up: a written choice (`docs/plans/stage-1-app-pro-catalog-stock.md`).
- A photo chosen and not sent isn't kept.
- What's typed on « Fiche » or in the hours during a second visit, while the first one's save is on its way, stays typed
  after it.

## How

`src/requests/keptWords.ts` (a buyer's messages already use it) for the conversation and the answer; `StorefrontFlow.tsx`
`typedWeekKey` and `hours.ts` `mergeWeek`, which now works on the cards as typed; `ProposalsFlow.tsx`
`typedProposalKey`.

## Tests

`tests/lead-thread.test.tsx`, `threads.test.tsx`, `storefront.test.tsx`, `hours.test.ts`, `proposals.test.tsx` and
`api-cache.test.ts`: each rule, the page left and opened again, by Back and by another tab. Each was broken on purpose,
57 ways, and a test fails each time.

## The review

A fresh reader of the first version, corrected: a proposal answered while another tab was in front left its form there,
ready to go a second time; a first message could go twice when the page was left while its conversation opened; one
conversation that ended took every other's words; « Garder le brouillon » from a search dropped another proposal's send in
doubt; the late end of an earlier send put its words back; hours refused after the page was left weren't said to have
changed, and a day typed on a second visit could go; a draft deleted could come back.

The same reader, on the corrected version: a proposal sent from the plain form could delete a draft kept in the meantime; an
old answer that said a request was gone erased the words of one that had opened again; a save's end took what a second
visit had typed; one try refused as too many cleared another's doubt; and what was written after a draft was deleted could
be lost.
