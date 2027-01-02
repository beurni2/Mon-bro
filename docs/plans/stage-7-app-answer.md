# Stage 7, app lane, slice 6: the shop's answer to a Plan d'achat

Screens M04 (its part « Plans d'achat ») and M23, and M13's two pages when they answer one. The plan it follows is `stage-7-app.md` (section 3, « A shop »), approved by the founder on 2 January 2027 with its drawings 9 and 10 (ADR-114). Built on the contract's examples and a fake server that answers as the api lane's #634 does (`listBranchBuyingPlans`, `getBranchBuyingPlan`, `proposeBranchCampaign`, and `publishBranchCampaign` with `buying_plan_id`).

## What a shop sees

1. **Accueil**, under « Demandes de clients », a part of its own (T66): the product, its condition, « Prix souhaité », « 38 acheteurs à Gounghin ». Nothing when there are none. One it has answered comes after the others and says « Votre boutique a répondu ».
2. **The plan** (M23): what people want, « Plan lancé par Ben », « Prix souhaité » on pale coral, « 38 acheteurs peuvent retirer à Gounghin, sur 47 intéressés », « Chaque acheteur décidera seul de payer ou non. » « Voir les autres zones » opens each zone's count, with « Le même acheteur peut compter dans plusieurs zones. »
3. **One button**, for who may publish (T20):
   - « Créer un Plan d'offre » opens the two pages that exist, for that product. Both say which Plan d'achat they answer, with « Publier sans y répondre » beside it: a draft the shop had already is never tied to one for good.
   - « Proposer mon plan en cours », when that product has one that runs (FQ185). Its terms don't change (T31).
   - Neither while that plan is stopped: the page says why, with the way to it.
   - Several products that fit are a choice, and the button says what the chosen one does.
4. **Answered**, the page says so first and leads to the Plan d'offre.

## How it holds

- **Who sees it is the server's** (T65): the app asks for the list and shows what comes. One that isn't there for this shop, that ended or that Mon Bro removed is said in the same words (T7).
- **Nobody is named** but by the first name the creator agreed to show, and no zone's count is added to another's (T12).
- **One command publishes and answers** (T54): the Plan d'achat goes in the publication's body, kept on the phone with its key, so a second try sends the same, even after the app was closed and the Plan d'achat ended: the server finds the key before it judges anything, and says it was published. A publication whose fate isn't known says that it answers one. Receipts last 30 days (T54): one tried again later than that is said as « Rien n'est publié », as for any other refusal there.
- **The shop can't answer it any more** (it ended, or the shop has answered it already): both pages say so and the Plan d'offre can be published without it. Refused at « Publier », nothing is published, it's said, and the next press is another command, without it.
- **« Proposer » lost on the way** goes again under the same key, and the page, read again, says what became of it, alone.
- **Over at its last moment** by the server's clock (T1). Without a connection it's read as it was, and nothing is sent (T52). The list is kept on the phone; one plan's page isn't.

- **Pressed while the phone couldn't read its plans**, « Créer un Plan d'offre » still counts once it can.

## Left for later

A product proposed from a plan (`SuggestionFeature`'s `buying_plans`, `docs/LIMITATIONS.md`, 2027-01-02).

## Tests

`tests/shop-wanted.test.tsx` (29), `tests/plan-drafts.test.ts`, with M13's, M04's and the Lab's own.

## Pictures

Three states more in the Lab, its last: `M23-repondre`, `M23-demande-par-zone`, `M23-proposition-publiee`. `M04-tableau-de-bord-complet-bas` shows Accueil's part (M23 / Demandes). At 390 and 320 points and 200 % text.

## Review

One fresh reviewer, before the first commit: nothing that must be fixed, eight that should, eight small ones.

- Fixed, with a test each: « Créer » pressed while the phone couldn't read its plans; a draft that could no longer be freed from a Plan d'achat; a publication in doubt that didn't say it answers one; two announcements that said the contrary of each other after a lost answer; two failure panels on Accueil; a second try after the server had done the first, the app closed and the plan ended in between.
- Fixed in words: « ne prend plus de réponse » was wrong for a shop that had answered already; it now says « Votre boutique ne peut plus répondre à ce Plan d'achat ».
- Fixed in the fake server: it judges the Plan d'achat before the stock and the terms, leaves out closed plans, and answers 404 for a Plan d'offre that isn't the branch's.
- Small ones fixed: the list drawn part by part, one read less after a refusal, a page left during the sending read again when it opens, « Rien à traiter » beside Plans d'achat already answered.
- Left: while the Plans d'achat load, « Aucune demande » may show for an instant before « Rien à traiter ».
