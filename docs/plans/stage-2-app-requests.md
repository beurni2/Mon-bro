# Stage 2, app lane, slice 4: the buyer's request, catalog first (B05 to B08)

Branch `app/st2-requests`, from `main` at `9a5702d` (11 December 2026), fast-forwarded to `3d8af21` (PR #107) before its first commit. This is row 4 of the app lane's Stage 2 plan (`docs/plans/stage-2-app.md`). It is split into lettered parts, as that plan allows (section 2: "A slice too large for one review splits into lettered parts").

**Sources:**
- ai §7.1 to §7.3; cat §6.3, §7 and §15; spec §4 ("Guest to account": publishing a request needs a verified account), §28 (extra zones); ux §04 (B05 to B08, the restored search).
- Handoff 3's part 1 frames F02 to F28 (`design/reference/screens/B05-*.png` to `B08-*.png`) and handoff 2's F06 (B08 / Aucune recherche, built).
- T8, T14, T15, T17, T26, T54, T64, T66, T71, T73.
- FQ40, FQ49, FQ51, FQ52, FQ55 and FQ66.

## The parts

Each part is one PR. None draws an action that leads nowhere: Home's search field, which starts Trouve-moi ça (T66, FQ52), opens B05 only once a request can be published (part 4c). Until then the screens are reached in the Lab and by their routes.

- **4a, `app/st2-requests`: B05, choosing the product.** The search of the published catalog, typed (voice is Stage 2A's). The family and its models, each with its labelled photo or placeholder (T71), its distinguishing attributes and, for a signed-in buyer, the honest count of branches in Mes zones that registered it (`countCatalogRegistrations`; ai §7.3; T73). "Un modèle précis ou toutes marques ?" for a family (cat §2.2). No match, kept as a draft. Offline, kept as a draft with its time. The query and scroll restored on return (ux §04). The choice is kept in the request's draft on the phone.
- **4b, `app/st2-requests-composer`: B06, the composer.** The chosen product with "Changer de produit". The category schema's attributes (`getCategorySchema`), required or preferred, with "Je ne sais pas" for a preference, never turned into a requirement (ai §5.2). Condition, quantity, warranty and alternatives (spec §4, §5). The description (FQ66). "Budget total pour cette quantité" with "Ton budget reste privé." (T8). A reference photo through the signed upload URL (`createMyUpload`, T14, T15), its picked copy deleted, asked again when its upload lapsed (FQ40). No private note (FQ49). The draft on the phone per account and per feature (T66), cleared at sign-out and on an account switch.
- **4c, `app/st2-requests-publish`: B07, B08's reads, and Home's search field.** Zones from Mes zones with additions for this request only (T17), the count again with the added zones. "Vérifie ta recherche" with "Visible uniquement par toi" apart (T8). None eligible (ai §7.2). The contact-details warning (spec §4, T14). "Publier ma recherche" under one key across retries (T54; `previewIntent`, `createIntent`). Sign-in before publishing for a guest, the draft and its destination kept (spec §4, "Guest to account"). B08: the buyer's requests and a request's detail in each of its states, read (`listMyIntents`, `getIntent`; T1, T26). Home's search field and "Trouve-moi ça" open B05, or B06's kept draft.
- **4e, `app/st2-requests-manage`: B08's commands.** Close, extend, reopen (`closeIntent`, `renewIntent`; B08 / Rouverte) and zones added to a published request (`updateIntent` with `If-Match`, zones only). Split from 4c when 4c was planned (12 December), so each part stays one review.
- **4f, `app/st2-requests-edit`: "Modifier ma recherche".** The composer opened on a published request's terms, its preview, and `updateIntent` with `If-Match`: a material edit makes a new revision, and the offers it names wait "À reconfirmer" (T26) or are withdrawn (FQ69). Split from 4e when 4e was planned (12 December): it reuses B06 and B07 in an edit mode of their own, which is a review of its own. Until it lands, B08 draws no "Modifier ma recherche".
- **4g, `app/st2-requests-product`: a published request's product changed.** "Changer de produit" in the edit opens B05 for the edit alone (its words and choice kept apart from Trouve-moi ça's draft), and the edit sends the new product with its terms (`updateIntent`'s `product`, a material edit): the way to revise a request whose product was archived since (cat §2.3; the contract's `IntentProduct.archived`). Split from 4f when 4f was planned (13 December), so each part stays one review.
- **4d, `app/st2-requests-suggestions`, after the api lane's slice 2d puts buyer suggestions in the contract:** "Proposer ce produit" on B05 / Aucun résultat, B06 / Produit à suggérer and Suggestion envoyée, and B08's Suggestion en revue, Informations demandées and Produit ajouté (cat §6.3; FQ55).

## Part 4a in detail

### What the endpoints give

All three are in the contract and its mock (api PR #90). They reach `dev` with the api lane's slices:
- `searchCatalog` and `getCatalogEntry`: public. `getCatalogEntry` is live on `dev` since the api lane's PR #104 (`9a5702d`); `searchCatalog` comes with its slice 2b, part 3.
- `countCatalogRegistrations`: a signed-in read, sent as a `POST` with at most 20 entry ids; comes with its slice 2c.

Until then part 4a runs on the fake API (`tests/fake-api.ts`) and the Lab's fixtures, as slice 3a did.

### Routes and data

- Routes under the buyer's stack, outside the tabs, as Mes préférences is: `app/trouve-moi-ca/index.tsx` (B05) and `app/trouve-moi-ca/famille.tsx` (B05 / Modèle à préciser). Neither is linked from Home until part 4c.
- `src/api/requests.ts`: the buyer's search (`searchCatalog` with `q`, families and variants together, best match first, each card from its checked fields), a family read alone (`getCatalogEntry`) and the counts (`countCatalogRegistrations`, one `POST` per page of results, never for a guest). The answers (searches, families, counts) are kept in memory only, like slice 3a's, never in the persisted cache; the words the buyer searched are kept in the draft alone (below), per session, for 7 days at most, deleted at sign-out.
- `src/requests/draft.ts`: the request's draft on the phone, per account (or the guest) and for Trouve-moi ça alone (T66): the query, the chosen entry (kind, id, title, and its version when the read gave one; no photo, which part 4b reads again with the entry, T71: a model listed in its family's read has none, so the composer reads the entry it names before the request is sent, part 4b) and the time it was kept. Cleared at sign-out and on an account switch, as slice 3a's selection is. Part 4b adds the composer's fields to it.

### Choices made while building

- The search goes when the buyer asks, from the keyboard's search key, never as the words change: one request per search on a weak connection, and each search kept in the draft with its time (B05 / Brouillon hors ligne).
- Until part 4b, choosing a model, or a family with "Garder toutes les marques", keeps it in the draft and closes Trouve-moi ça (`router.dismissTo("/accueil")`); part 4b opens the composer there instead. A new search keeps the entry chosen only if its words are the same.
- A model's card shows its brand and the attributes its card states (`on_card`). F02's "Résolution · Non renseignée" (an attribute the model doesn't state) needs the category's schema, which part 4b reads; until then it isn't drawn. Without a photo, the placeholder's badge says the kind it would have: a family's representative, a model's exact (cat §4).
- The counts are read by Mes zones and the page's ids together, so a change of Mes zones reads them again; nothing is drawn while they're unread or failed, never a guessed count. The family's page (F03) draws none, as its frame.
- The kept time is the phone's (nothing else knows when an offline search was kept), written in branch time; no rule depends on it (T1 governs expiry, holds and cutoffs).

### After the independent review

One fresh review of `abad38c` (no must-fix, 9 should-fix, nits). Fixed: leaving B05 by any back (Android's, a swipe, the chevron) keeps the words typed (the screen's unmount, not the chevron alone; not over a choice, nor into another session); an entry the counts' answer leaves out draws no count (never a guessed zero), the note "Les nombres ne s'additionnent pas" only once two counts show; the counts keyed by Mes zones' ids and read once the profile is, drawn only as last answered (none once a refresh failed, none offline); "Réessayer" shows the search being read; each photo fetched at the size it's drawn (`PixelRatio`), the draft keeps no photo (part 4b reads the entry again, T71); the offline panel claims a kept search only when the words were kept; a draft older than 7 days is deleted when read (a shared phone); the offline panel and the results are announced politely; a photo's badge isn't read twice, an empty alternative text reads "Photo du catalogue, exacte"; "Obligatoire" only for a feature the family requires; a title longer than 200 characters isn't trusted; words typed before the draft is read aren't searched under the draft's. Tests added for each. Answered: the choose and see buttons name their product in their hint, as M07's do; there's no visible search button (the frames draw none; for the next handoff); more than 20 results aren't paged (B05's frames draw no paging; for the next handoff, with the api lane's `total`); the scroll is kept while B05 stays open, not after Trouve-moi ça closes.

### States (the Lab)

- `B05-resultats` and `B05-resultats-bas` beside F02: a family and its models, the count card for the family ("3 boutiques ont enregistré un produit correspondant dans tes zones."), each model's "2 boutiques dans tes zones" and "Une boutique peut proposer plusieurs modèles. Les nombres ne s'additionnent pas."
- `B05-modele-a-preciser` and its "-bas" beside F03: the family's models, each "Choisir ce modèle", and the family with its required attributes and "Garder toutes les marques".
- `B05-aucun-resultat` beside F04: "Aucun produit trouvé" and "Garder mon brouillon". Until part 4d, F04's privacy card and "Proposer ce produit" aren't drawn: the card says the buyer can suggest the product, which nothing offers yet. Its row in `design/reference/INVENTORY.md` says so.
- `B05-brouillon-hors-ligne` beside F05: the query kept, "Recherche conservée sur ce téléphone", its time in branch time (T48) and "Réessayer".
- Built from components, with no frame: `B05-recherche-invite` (a guest: no counts, since the count is a signed-in read and counts only Mes zones), `B05-chargement` and `B05-erreur` (the search failed; "Réessayer").
- 200 % text and 320 points for each, by the `app` workflow.

### Tests first

- B05's results hold only catalog entries: no quote, plan, shop or price (T66, FQ52), and each photo says "exacte" or "représentative", or shows the labelled placeholder (T71).
- The counts come from one `countCatalogRegistrations` per page, with at most 20 ids; a guest's search sends none and shows none; zero shows as zero, never as a shop.
- Choosing a model or "Garder toutes les marques" keeps that entry and its version in the draft; returning to B05 restores the query.
- Offline: the query kept on the phone with its time, nothing sent; "Réessayer" searches again.
- The draft is cleared at sign-out and isn't read by another account.
- The search's words are never in a persisted query (tests/api-cache.test.ts).

### Not in 4a

The composer, zones, publishing, B08 and Home's search field (4b, 4c); suggestions (4d); AI guidance and voice (Stage 2A).

## Part 4b in detail

### What the endpoints give

- `getCatalogEntry` and `getCategorySchema`: public, live on `dev` (the api lane's PRs #100 and #104). The composer reads the entry the draft names again (its version, photo, category, attributes and, for a model, the conditions a request may ask for; T64, T71), then its category's schema.
- `createMyUpload` and `getMyUpload` (`POST /v1/me/uploads`, `GET /v1/me/uploads/{id}`): in the contract and its mock, built with the api lane's requests slice (slice 3). Until then the photo runs on the fake API and the Lab.

### Routes and data

- `app/trouve-moi-ca/composer.tsx`: B06 / Étape 1. B05's "Choisir ce modèle" and "Garder toutes les marques" keep the entry in the draft and open it (part 4a closed Trouve-moi ça there). Opened with `reprendre=1` (Home's search does so from part 4c when a composed draft is kept), it shows B06 / Brouillon enregistré first: "Continuer mon brouillon" or "Supprimer le brouillon".
- `src/api/requests.ts` gains the composer's reads: the entry with its typed values (`composeEntryQuery`) and the schema (`categorySchemaQuery`), both kept in memory only.
- `src/api/uploads.ts`: one engine for a merchant's file and the buyer's own photo (`sendMyUpload`: `createMyUpload` with `request_photo`, the `PUT` to the signed URL, `getMyUpload` until ready), the ticket and its URL never leaving the function (T14, T15).
- `src/requests/terms.ts`: the composer's rules, apart from its screen so they're tested alone: what the product fixes, the buyer's choices on the other attributes, the requirements they make, the amounts and counts typed, and the checks before going on.
- `src/requests/draft.ts`: the draft gains the composer's fields (`terms`): each open attribute's answer and whether it's required, the condition, quantity, warranty, alternatives, description, budget, and the photo's upload once ready, by its id alone. Per account (or the guest) and for Trouve-moi ça alone (T66), on the phone only, deleted at sign-out, on an account switch, and 7 days after it was kept. The budget stays on this phone and in no answer a shop reads (T8).

### Choices made while building

- What the product fixes isn't asked: a family's required attributes are drawn fixed ("43 pouces · fixée par le produit", a feature ticked "· obligatoire" and not changeable) and sent as required with their family's value (source `default`); every attribute a model states is fixed and none is sent. "Marque" reads "Toutes marques" for a family, the brand for a model.
- Every other attribute of the category's schema is a preference, "Je ne sais pas" first and chosen until the buyer picks: a choice's values, "Oui" or "Non" for a feature, a number in its unit. "Je ne sais pas" sends nothing (ai §5.2). A value picked is sent as preferred; "Obligatoire" under it makes it a requirement (F16's "Résolution 4K obligatoire"), for a family only: a model's unstated value can never meet a requirement (cat §8.1), so a model takes preferences alone.
- État offers what the product allows: a model's conditions, with "Peu importe" when both are; Neuf first.
- Garantie minimale: "Non précisée", "Souhaitée" or "Obligatoire" (the contract's `not_needed`, `preferred`, `required`), as chips; "Non précisée" first, as F06.
- The budget is typed in whole F CFA, grouped as it's typed ("150 000 F CFA"), at most a billion; the quantity from 1 to 1 000. Under the budget, "Pour N articles au total.", with "Le montant ne change pas automatiquement." once the quantity changes after the budget was typed (F08). Zero or nothing is refused when going on (F09).
- The description is the buyer's own, empty at first (FQ66: shops read it; part 4c warns before contact details are published).
- The photo: one, from the gallery ("Ajouter une photo privée") or the camera ("Prendre une photo"). It's sent at once, to the signed URL only; once the server has it, the picked copy is deleted (as after a refusal, a removal or leaving the composer). No preview: the buyer's upload has no read URL (T14), so the frame's labelled box stands for it. A failed send keeps the copy and the other fields (F10: "Renvoyer cette photo", "Retirer la photo"). A guest adds no photo (an upload needs an account). A draft whose upload the server no longer has (24 hours unattached, FQ40) asks for the photo again.
- The draft is kept as the buyer types (half a second after the last change) and when leaving by either back, Android's included ("Retour Android · enregistrer le brouillon et revenir"). Choosing another product keeps the fields that aren't the product's; the open attributes' answers are the product's alone.
- Until part 4c, "Continuer vers les zones" checks the fields (the first refused takes the focus, ux §03), keeps the draft and closes Trouve-moi ça.

### States (the Lab)

- `B06-etape-1` and `B06-etape-1-bas` beside F06 (with F60 for 200 % text): Ben's family, "Tes caractéristiques", "Résolution · préférence" with "Je ne sais pas", Neuf, 1, "Non précisée", alternatives yes, his description, 150 000 F CFA and the photo button.
- `B06-quantite-modifiee` (F08), `B06-montant-invalide` (F09) and `B06-photo-a-renvoyer` (F10), each opened at its end, where the frame's change is.
- `B06-brouillon-enregistre` beside F07.
- Built from components, with no frame: `B06-modele` (a model chosen: its brand, its stated attributes fixed, preferences only), `B06-photo-envoyee` (the photo kept), `B06-invite` (a guest: no photo), `B06-chargement`, `B06-erreur` and `B06-produit-retire` (the entry no longer in the catalog, "Changer de produit").
- 200 % text and 320 points for each, by the `app` workflow.

### Tests first

- "Je ne sais pas" is never sent; a family's required attributes always are, with its values; a model sends none of its own; a requirement only on a family.
- The budget: whole F CFA only, grouped; zero, nothing and more than a billion refused; never in a query key, a log or any request but the buyer's own draft on the phone (T8).
- The draft keeps every field across a restart, per account; deleted at sign-out and by another account; the open attributes reset with another product.
- The photo: one `createMyUpload`, the `PUT` to its URL alone, the copy deleted once ready, after a refusal and on leaving; a failed send retried alone under the same key; a lapsed upload asked again; a guest offered none.
- "Continuer vers les zones" focuses the first refused field and sends nothing to any shop.

### Not in 4b

Zones, the preview, publishing and the contact-details warning (4c); suggestions (4d).

### After the independent review

One fresh review of `541f2d1` (2 must-fix, 6 should-fix, nits). Fixed:

- A photo arriving after the buyer typed on (a weak connection gives it minutes) undid what was typed, and could write the draft after leaving or a sign-out: it now builds on the terms as last changed (`termsNow`), and once the screen is gone or the session changed it keeps nothing (the draft kept on leaving stands, the upload lapses unattached, FQ40). Every write of the draft carries the session it was typed in and is dropped if the session changed; the draft is also kept when the app leaves the foreground.
- "Continuer vers les zones" could let B05, still under the composer, write its unsearched words over the draft with no product: a choice now marks Trouve-moi ça closed (reset each time B05 is shown again), B05's leaving keeps the product the draft names, and `keep` shows the draft before writing it (taking it back if the write fails), so a keep that follows builds on it. Two quick taps open one composer.
- F08's line went away once the draft was kept: the quantity the budget was typed for is now a field of the draft (`budgetFor`).
- A decimal amount or count was joined into a whole one ("150 000,50" read 15 000 050): its decimal part is kept as typed and refused, "Saisis un montant entier en F CFA." (`budgetWhole`).
- A family's required attribute it doesn't state was offered as "Je ne sais pas", though every request for the family states it (the contract's `required_attribute_keys`, `IntentCreate.requirements`): it's asked with no "Je ne sais pas" and no "Obligatoire" box, sent as required, and refused on "Continuer" when unanswered (`neededOf`, `B06-taille-a-choisir`).
- An answer the schema read now no longer takes is "Je ne sais pas" again (`termsFor` with the open attributes).
- Any failure of the photo's send is F10 (none left unhandled); one still being checked after a minute says so with "Réessayer" (`B06-photo-en-verification`).
- The first refused field takes the focus on every press, a number's error already shown included (`useFocusOnError`'s `attempt`); the tests check which input asked for it.
- Nits: État's chips from `conditionsOf`; no "Pour  articles" for a count that can't be one, "1 000" grouped; a field's unit heard with it, not apart; erasing the space the grouping puts back erases the figure before it.

Answered, not changed: the caret goes to the end when the budget is regrouped mid-number (React Native's controlled field; typing at the end, the usual case, is unaffected); a variant merged into another reads as "Produit retiré" with "Changer de produit" rather than becoming the other silently (cat §11.1: a merge goes "via versioned mapping, audit and revalidation", and the buyer chose the old one); the entry's `schema_version` isn't compared with the schema read, since part 4c's preview (`previewIntent`) checks the requirements on the server before anything is published.

## Part 4c in detail

Branch `app/st2-requests-publish`, from `main` at `9754d19` (PR #116, 12 December 2026).

### What the endpoints give

- `previewIntent` (`POST /v1/intent-previews`): the branches the eligibility predicate admits for a draft's terms now, in Mes zones and the zones added, naming none (T65, T73); nothing kept. `createIntent` (`POST /v1/intents`, idempotent): the request published, or NO_ELIGIBLE_BRANCH with nothing sent (ai §7.2), ZONE_NOT_ACTIVE, MEDIA_NOT_READY, or INVALID_REQUEST naming `version` when the catalog moved on (T64). `listMyIntents` and `getIntent`: the buyer's own requests, the detail with its private budget, its photos through short-lived URLs (T14) and `server_time` (T1). All need an account, so a guest signs in before B07.
- None is on `dev` yet: they come with the api lane's requests slice (`api/st2-requests`). Until then the part runs on the fake API and the Lab, like 4b's photo.
- The contract names a request by its `id` alone (FQ48): no short reference like the frames' "RCH-4827". The api lane plans none for now (12 December); the screens say "Version N" alone and INVENTORY records the difference. (Superseded on 14 December: the api lane's PR #148 serves a short `reference`, and "The request's short reference", below, shows it.)

### Routes and data

- `app/trouve-moi-ca/zones.tsx`: B07 · Étape 2 sur 3, "Où chercher ?". B06's "Continuer vers les zones" opens it once the fields pass (part 4b's checks). A guest goes through sign-in first, `next=/trouve-moi-ca/zones` (a new destination, `src/nav/destination.ts`), the draft carried into the account (below).
- `app/trouve-moi-ca/apercu.tsx`: B07 · Étape 3 sur 3, "Vérifie ta recherche", its contact-details warning, the refusal of none eligible, and "Publier ma recherche".
- `app/trouve-moi-ca/publiee.tsx`: B07 / Recherche publiée, or Envoi en double when the answer came to a retry of the same key.
- `app/(acheteur)/recherches/`: Recherches becomes a stack in its tab, as Moi: `index.tsx` the list, `[id].tsx` a request's detail (B08), both under the tab bar as F20 to F25 draw them.
- `src/api/intents.ts`: the body of a request from the draft (`intentBody`: the product by entry and version, `requirementsOf`, the condition, quantity, budget, description, warranty, alternatives, the photo's upload, the zones added), the preview's read, the publish command, the list and the detail. The preview and the detail are kept in memory only (the detail holds the budget and signed URLs, T8, T14); the list, which holds neither, is kept on the phone for reading offline (T52), its fields whitelisted (`ownIntent`).
- `src/requests/draft.ts`: the draft gains `extraZones`, the zones added to this request only, by id and name (T17). Mes zones never change here (spec §28).
- A guest's draft and sign-in: "Continuer vers les zones" marks the guest's draft to carry, for 15 minutes (`PENDING_MAX_MS`, a code's life). Only the sign-in B06 opened (`next` is B07's zones) takes it into the account, once signed in (`settleGuestDraft`, called by B02); any other sign-in deletes it, and an account's read while the sign-in settles neither takes nor deletes it. Any other keep of the draft drops the mark. A draft not marked, or marked too long ago, is never carried, so a shared phone doesn't hand one person's words to the next account (the review's finding: the first version let any account signing in within the 15 minutes take it).

### Choices made while building

- **Zones.** "Tes zones par défaut" lists Mes zones ticked and fixed: the contract publishes to Mes zones with the zones added, so none is unticked here (the frame's boxes stay drawn; INVENTORY says so). "Ajouter des zones à cette recherche" opens the city's other open zones under it (B03's boxes and search); a zone ticked joins "Pour cette recherche", "Ajoutée à cette recherche uniquement.", and is kept in the draft. "Mes zones ne change pas. Tes prochaines recherches garderont …" says what stays.
- **The count.** Read again whenever the terms or zones change: "3 boutiques ont enregistré un produit correspondant dans tes zones." with "Les boutiques confirmeront le prix, la garantie et la disponibilité.", one branch in the singular. Zero is B07 / Aucune boutique (F16): the product, "Tes critères actuels", "Aucun produit correspondant n’a encore été trouvé dans tes zones." (ai §7.3), "Modifier mes exigences", "Ajouter des zones à cette recherche" and "Garder mon brouillon"; nothing is published or sent (ai §7.2; T65). "Voir l’aperçu boutique" waits for a count above zero.
- **The preview** shows what shops will read, apart from what only the buyer sees (T8, T14; ux §06): the product with its labelled photo, what it fixes, "Exigences" (the features it requires and the buyer's requirements), each preference as answered or "Je ne sais pas · aucune exigence", État, Quantité, Garantie minimale, Alternatives, the description, the private photo's box ("Visible uniquement par les boutiques autorisées à répondre."), the zones; then "Visible uniquement par toi" with the budget; the count; "Expire le …", seven days from the server's time of the count (T1; the server fixes it at publishing); "Modifier ma recherche" back to B06.
- **Contact details.** Pressing "Publier ma recherche" with a description that looks like a phone number or an email address shows B07 / Coordonnées détectées first (F17): "Modifier ma description" back to B06, or "Publier tel quel". The rule is `holdsPhoneNumber` from `@monbro/domain/text` with an email check in `src/requests/contact.ts`, until the api lane's `holdsContactDetails` lands there (its slice 3; T14's warning and T68's stripping share it).
- **Publishing.** One `Idempotency-Key` for "Publier ma recherche" and every retry of it (T54), kept with the draft (`pending`: the key and a mark of the body, `bodyMark`) before the request leaves, so a try after leaving B07 or restarting the app sends the same key while the request is unchanged; a changed request, or an answer on its merits, takes a new one. A second press while one is out sends nothing (a ref, not the button's state). The answer clears the draft and opens Recherche publiée; an answer under a kept key opens Envoi en double ("Une seule recherche créée", F18). NO_ELIGIBLE_BRANCH is F16 again, nothing published; ZONE_NOT_ACTIVE says an added zone closed, with "Modifier les zones de cette recherche" back to the zones; MEDIA_NOT_READY says the photo must be added again, with "Modifier ma recherche" back to B06; a stale version reads the product again. Offline before sending says nothing was sent; a try sent with no answer (offline or unavailable after sending, or offline again with its key kept) says it may have published ("Publication non confirmée") and keeps the key for "Réessayer". A failure after "Publier tel quel" shows on the preview, whose retry doesn't warn again for the same description. The count refused with ZONE_NOT_ACTIVE says an added zone closed, on B07's zones (untick it there) and on the preview (with the way back to them).
- **B08's list.** "En cours" (active and reserved) and "Historique" (closed, expired, fulfilled, removed) as chips; each request a card with its status, title, quantity, "N offres" and its date ("Expire le …", "Expirée le …", "Fermée le …"), opening its detail. "Mes alertes" is Stage 3's (Le Prix du Jour's alerts) and isn't drawn. No request at all keeps B08 / Aucune recherche, which gains "Créer une recherche". Offline, the list kept with the time of its last refresh.
- **B08's detail.** The title, "Version N", the brand or "Toutes marques", the condition and quantity, the status, "Visible uniquement par toi" with the budget, the expiry, the zones, and the state's card: "Aucune offre pour le moment" with the branches that can still answer (F20); "N offres reçues" (comparing them is slice 5's B09); reserved, "Nouvelles offres en pause" (F22; the reservation's card is slice 7's); closed, "Fermée par toi le …" (F23); expired, "Ta recherche a expiré" (F24); fulfilled, "Terminée"; removed by Mon Bro (FQ74), "Retirée par Mon Bro" with "Contacter l’aide" and never a reason. A request still "active" past its expiry by the answer's `server_time` reads as expired (T1, T26). The commands are part 4e's.
- **Status words** for fulfilled ("Terminée") and removed ("Retirée par Mon Bro") have no frame; they follow FQ34's rule (one set of words per status, flagged in the PR).
- **Home.** F19's search field ("Qu’est-ce que tu cherches ?") and the hero's "Trouve-moi ça" open B05 (FQ52); with a composed draft kept, B06's Brouillon enregistré first (`reprendre=1`, F07). B08's "Créer une recherche" does the same (`src/requests/open.ts`).
- **The Lab's cap.** `lab:states` and `tests/lab.test.ts` still capped the Lab at 150 states after PR #94 raised the workflow's own cap to 300 (`tools/ci/app_steps.py` `MAX_STATES`); both now read it from there, as 4c's states take the Lab to 170.

### States (the Lab)

- Beside their frames: `B07-zones-par-defaut` (F13), `B07-zones-ajoutees` (F14), `B07-apercu-boutique` and `B07-apercu-boutique-bas` (F15), `B07-aucune-boutique` (F16), `B07-coordonnees-detectees` (F17), `B07-envoi-en-double` (F18), `B07-recherche-publiee` (F19); `B08-aucune-reponse` (F20), `B08-en-pause-ou-reservee` (F22), `B08-fermee` (F23), `B08-expiree` (F24); `B08-aucune-recherche` with "Créer une recherche" (handoff 2's F06). Home's three states (`B04-peu-d-offres`, its `-bas` and `B04-donnees-anciennes`) gain the search field and "Trouve-moi ça" beside handoff 1's F19 and F20, so no separate `B04-recherche`.
- Built from components: `B07-ajouter-des-zones` (the city's zones open), `B07-comptage` (the count being read), `B07-zone-fermee` (an added zone closed since), `B07-publication-impossible` (offline), `B07-publication-non-confirmee` (sent, no answer), `B08-detail-hors-connexion` (one request from memory, offline), `B08-liste` (the list), `B08-historique`, `B08-offres-recues`, `B08-terminee`, `B08-retiree`, `B08-chargement`, `B08-hors-connexion`, `B08-introuvable` (not there, or not the buyer's, T7).
- 200 % text and 320 points for each, by the `app` workflow.

### Tests first

- The body: the product by entry and version, `requirementsOf`'s requirements (never "Je ne sais pas"), the budget as whole F CFA, the zones added and only those; no field a request doesn't take.
- One key across "Publier ma recherche"'s retries, kept with the draft across a restart, a new one once answered or once the request changes; a retry's answer reads as Envoi en double; a second press while one is out sends nothing; NO_ELIGIBLE_BRANCH publishes nothing and shows F16; the draft deleted only on success.
- The preview's count read again when a zone is added; zero shows F16 and no way to publish.
- The warning for a phone number or an email in the description; "Publier tel quel" publishes the same body under the same key.
- The budget: in the buyer's own preview, publish body and detail only; never in a query key, the list or anything kept on the phone but the draft (T8). The detail and the preview never persisted; the list persisted with its whitelisted fields alone.
- A guest's draft carried into the account only by the sign-in B06 opened, when marked and within 15 minutes; deleted otherwise, also when the guest went back and signed in from elsewhere.
- B08: the chips' states, the expiry by `server_time`, each state's card, a removed request with no reason.
- Home's field opens B05, or B06 to resume a composed draft.

### Not in 4c

B08's commands (part 4e); comparing offers and threads (slice 5, B09); the reservation's card in B08 / En pause ou réservée (slice 7); suggestions (4d); Mes alertes (Stage 3).

## Part 4e in detail

Branch `app/st2-requests-manage`, from `main` at `786e56b` (PR #119, 12 December 2026).

### What the endpoints give

- `renewIntent` (`POST /v1/intents/{id}/renewal`, idempotent, `If-Match`): seven more days from now by the server's clock, eligibility checked again (spec §4; T1, T26). An active or expired request is extended; a fulfilled one opens again for another unit as a new revision, so every earlier offer needs its shop's reconfirmation. Reserved, closed or removed: STATE_CONFLICT. None eligible now: NO_ELIGIBLE_BRANCH, nothing changes.
- `closeIntent` (`POST /v1/intents/{id}/closure`, idempotent, `If-Match`): no new lead or offer from now, its threads read-only (spec §4). Reserved: STATE_CONFLICT until its reservation ends; removed: always. A closed request can't be opened again (`renewIntent` refuses it).
- `updateIntent` (`PATCH /v1/intents/{id}`, `If-Match`), here with `extra_zone_ids` alone: zones are only added, reaching new branches without touching compatible offers (spec §28). Expired: INTENT_EXPIRED; reserved, closed, fulfilled or removed: STATE_CONFLICT; a zone not active: ZONE_NOT_ACTIVE; none eligible: NO_ELIGIBLE_BRANCH. Its answer is `IntentRevision` (`intent`, `material`, the offers to reconfirm or withdrawn, `server_time`).
- A stale `If-Match` is VERSION_CONFLICT with the current version. None of the three is on `dev` until the api lane's requests slice.

### Routes and data

- B08's detail (`app/(acheteur)/recherches/[id]/index.tsx`, moved from `[id].tsx` so that the zones screen sits beside it; `src/requests/MineFlow.tsx`) gains the commands its state allows, as F20 and F24 draw them: active and not reserved, "Ajouter des zones à cette recherche", "Prolonger ma recherche" and "Fermer ma recherche" (F20; "Modifier ma recherche" waits for 4f); expired, "Rouvrir ma recherche" (F24); fulfilled, "Rouvrir pour un autre article", then F25's "Recherche rouverte pour un autre article". Closed, removed and reserved requests have none (the contract refuses them).
- `app/(acheteur)/recherches/[id]/zones.tsx`: the published request's zones, ticked and fixed, and the city's other open zones to add (B07's `ZonesForm` parts), then "Ajouter ces zones". No count before sending: `previewIntent` counts Mes zones as they are now, which may not be the request's, so a count there could be wrong (T73's honest count); the answer's `eligible_branches` shows on the detail after.
- "Fermer ta recherche ?" before `closeIntent`, since nothing opens a closed request again: "Les boutiques ne pourront plus t’envoyer de nouvelles offres. Les offres déjà reçues restent consultables." with "Fermer ma recherche" and "Garder ma recherche" (new copy, built from components). Built on the detail itself (`src/screens/Manage.tsx` `ManageAsk`), not on a route of its own: the command's progress and answer stay with the request they change; Android's Back closes the question and iOS's swipe is off while it shows.
- Reopening a fulfilled request asks first too ("Rouvrir pour un autre article ?": the offers received will need their shop's confirmation again); extending and reopening an expired one don't, as both only add days.
- `src/api/intents.ts`: `renewIntent`, `closeIntent` (each with its key, `useCommand`, T54) and `addIntentZones` (no key: the operation takes none), each with `If-Match` and the version read; the commands' state in `src/requests/ManageFlow.tsx`; the answer replaces the request in memory (`keys.intent`) and the list is read again (`keys.myIntents`). `INTENT_EXPIRED` joins the rule codes.

### Failures

- VERSION_CONFLICT or STATE_CONFLICT: the request changed elsewhere (another phone, a reservation, Mon Bro): it's read again and the detail says "Ta recherche a changé. Vérifie-la avant de continuer." with what it now allows.
- NO_ELIGIBLE_BRANCH: "Aucune boutique ne peut répondre à cette recherche maintenant. Rien n’a changé." INTENT_EXPIRED on adding zones: the request is read again, now expired, with "Rouvrir ma recherche". ZONE_NOT_ACTIVE: the zone closed, untick it.
- Offline before sending: nothing sent. Sent with no answer (offline or unavailable after sending): "Action non confirmée", "Réessayer" under the same key and `If-Match`; a retry that finds the request already changed by the first try gets VERSION_CONFLICT and reads it again, which shows the result.

### States (the Lab)

- Beside their frames: `B08-aucune-reponse` (F20, now with its commands but "Modifier ma recherche"), `B08-expiree` (F24, with "Rouvrir ma recherche"), `B08-rouverte` (F25).
- Built from components: `B08-ajouter-des-zones`, `B08-fermer` (the question), `B08-rouvrir-terminee` (the question), `B08-prolongee` (the new expiry said), `B08-recherche-changee` (a conflict), `B08-action-non-confirmee`, `B08-aucune-boutique-maintenant` (NO_ELIGIBLE_BRANCH).

### Tests first

- Each command sends its key and `If-Match` with the version read; a retry after no answer sends the same; the answer replaces the request and the list is read again.
- Close asks first and sends nothing on "Garder ma recherche"; a closed request offers nothing.
- Extend and reopen show the new expiry by `server_time`; a fulfilled one asks first, then shows F25.
- Adding zones sends `extra_zone_ids` alone, never the budget or terms; Mes zones unchanged (T17); the new count on the detail.
- VERSION_CONFLICT and STATE_CONFLICT read the request again; NO_ELIGIBLE_BRANCH changes nothing; INTENT_EXPIRED shows the expired request.
- The commands only in the states the contract allows them.

### Not in 4e

"Modifier ma recherche" (4f); the offers and conversations behind "Consulter les anciennes offres", "Consulter les offres et conversations" and "Consulter l’historique précédent" (slice 5, B09), not drawn until then; the reservation's card (slice 7).

### As built (first commit)

- The api lane confirmed (06:20 UTC, 12 December) that `extra_zone_ids` on `updateIntent` holds only the zones to add, an id already in the request changes nothing, the extras stay at 50 at most after the union (INVALID_REQUEST past it), adding zones makes no new revision, and nothing in `Intent` marks a request reopened: F25 shows right after the reopen, for as long as the detail stays open.
- Added to the states: `B08-rouverte-apres-expiration` ("Ta recherche est rouverte", after F24's "Rouvrir ma recherche") and `B08-zones-ajoutees` (the zones screen's answer).
- A try with no answer then VERSION_CONFLICT on adding zones reads the request: if it holds every zone sent, the zones were added.
- After the independent review: a try with no answer is held as it was sent (its key and version) and only ever sent again as that; a question sends the version it was asked about; a read still out is cancelled before a command's answer is kept; each result is said to a screen reader and focus returns to the button that opened a question; RATE_LIMITED and too many zones have their own words.

## Part 4f in detail

Branch `app/st2-requests-edit`, from `main` at `1235bfd` (PR #122, 13 December 2026).

### What the endpoint gives

- `updateIntent` (`PATCH /v1/intents/{id}`, `If-Match`, no idempotency key) with any of `product`, `requirements`, `condition`, `quantity`, `max_total_xof`, `description`, `accepts_alternatives`, `warranty` and `photo_upload_ids` (the list replaces the old one), at least one (4e sends `extra_zone_ids` alone).
- A material edit (the product, requirements, condition or quantity, spec §4; the warranty or alternatives, which decide which offers comply) makes a new revision: the offers the buyer can see wait "À reconfirmer" (`reconfirm_offer_ids`, T26), or are withdrawn when their branch isn't eligible for the new terms (`withdrawn_offer_ids`, FQ69). An offer above the budget is never named (T8). The description, photos and budget aren't material; a lower budget recomputes the buyer's matches and tells no shop (T8).
- NO_ELIGIBLE_BRANCH changes nothing; INTENT_EXPIRED; STATE_CONFLICT (reserved, closed, fulfilled, removed); ZONE_NOT_ACTIVE; MEDIA_NOT_READY (a photo still being checked); a stale `If-Match`, VERSION_CONFLICT; a product version no longer current, INVALID_REQUEST naming `version`. Not on `dev` until the api lane's requests slice.

### Routes and data

- B08's detail: an active request gains F20's "Modifier ma recherche", first of its commands, which opens `app/(acheteur)/recherches/[id]/modifier.tsx`. Reserved, closed, expired, fulfilled and removed requests have none (the contract refuses them); nor has one whose product was archived since: its entry can't be read to edit, and changing a published request's product (B05 opened from the edit, cat §2.3) is part 4g's.
- One screen in three steps (`src/requests/EditFlow.tsx`, drawn by `src/screens/Edit.tsx`):
    1. B06's form in an edit mode (`ComposeForm`: titled "Modifier ma recherche", no step line, no "Changer de produit"), opened on the request as last read: its product read again with its schema (T64), the buyer's answers from its explicit and confirmed requirements, the condition, quantity, warranty, alternatives, description, budget (T8) and photo. A new photo goes through `createMyUpload` as in B06 (T14, T15); the request's photo shows as kept, to remove or replace; a photo on its way or still checked holds "Vérifier mes modifications" and counts as a change before leaving.
    2. "Vérifie tes modifications": what changes, field by field, the budget apart under "Visible uniquement par toi" (T8), and any requirement the catalog no longer allows, which an edit of the requirements drops ("Retiré : le catalogue ne le propose plus"); whether the offers received will need their shop's confirmation again (material) or stay as they are, neither said when no offer came; a lower budget hides offers above it from the buyer alone (T8). The contact-details warning when the new description seems to hold some (T14). "Enregistrer les modifications".
    3. "Ta recherche est modifiée": the revision as B08 says it ("Version N"), how many offers wait for their shop and how many were withdrawn (the answer's lists, T8), and "Voir ma recherche".
- Only what the buyer changed is sent, compared with the form as it opened: a field left as it was never goes, so an edit is material only when a material field changed. The requirements go whole when any changed, with the product's current version when the catalog moved since (T64). Nothing changed: "Tu n’as rien modifié."
- `If-Match` with the version the form opened on, so an edit never replaces a change made on another phone meanwhile (spec §4).
- The edit lives in memory while its screen is open, not as a draft on the phone: the request as published stays its source. Leaving with changes asks first ("Abandonner tes modifications ?"), and iOS's swipe is off then.
- The answer replaces the request in memory and Recherches is read again (4e's `keepAnswer`).
- No count before saving: `previewIntent` counts Mes zones as they are now, which may not be the request's (4e's reason, T73); NO_ELIGIBLE_BRANCH answers an edit no shop could take.

### Failures

- Offline before sending: nothing sent, the edit kept on the screen.
- Sent with no answer: "Modification non confirmée"; the try is held as sent and the form stays shut ("Réessayer" sends that same edit at the same version, whatever is read meanwhile; back returns to the request, read again with Recherches). If the first went through, VERSION_CONFLICT, and the request read again (any read already out cancelled first): holding every field sent, a photo checked against the one the edit opened on, the edit is done (step 3, without counts, material when the revision rose); otherwise it changed. RATE_LIMITED keeps the try held.
- VERSION_CONFLICT with no try outstanding, STATE_CONFLICT, NOT_FOUND: "Ta recherche a changé entre-temps", nothing saved, "Voir ma recherche" (read again); no way back into the form.
- NO_ELIGIBLE_BRANCH: nothing changed; back to the form to change the terms. INTENT_EXPIRED: nothing saved; the detail shows "Rouvrir ma recherche". MEDIA_NOT_READY: the photo is still being checked; "Réessayer". INVALID_REQUEST naming `version`: the product moved in the catalog; the entry is read again. RATE_LIMITED: wait. Anything else: "La modification n’a pas abouti. Rien n’a changé."

### States (the Lab)

- Beside its frame: `B08-aucune-reponse` (F20, now with "Modifier ma recherche").
- Built from components: `B08-modifier` (the form on the request's terms), `B08-verifier-modifications` (material, offers to reconfirm), `B08-verifier-budget` (a lower budget, nothing material), `B08-modification-coordonnees` (the contact warning), `B08-recherche-modifiee` (step 3), `B08-modification-non-confirmee`, `B08-modification-sans-boutique` (NO_ELIGIBLE_BRANCH), `B08-abandonner-modifications`; after the review, `B08-modification-recherche-changee`, `B08-modification-recherche-expiree`, `B08-modification-impossible` (a request no longer active) and `B08-modification-produit-retire` (its product no longer served).

### Tests first

- The form opens on the request's terms, budget included; nothing changed sends nothing.
- Only the changed fields go, with `If-Match` at the version opened; requirements whole when one changed; the product's version only when the catalog moved.
- Material or not, as the review says, from what changed; the answer's counts on step 3; the request replaced and the list read again.
- A try with no answer: "Réessayer" sends the same; VERSION_CONFLICT then a read holding the edit is done; one not holding it is "changed".
- Each failure's words; NO_ELIGIBLE_BRANCH back to the form with the edit kept.
- Leaving with changes asks; leaving without changes doesn't.
- "Modifier ma recherche" only on an active request whose product isn't archived.

### Not in 4f

Changing a published request's product (4g); the offers behind the counts (slice 5, B09's "À reconfirmer" and "Offre retirée").

## Part 4g in detail

Branch `app/st2-requests-product`, from `main` at `ab4922f` (PR #125, 13 December 2026).

### What the endpoint gives

- `updateIntent`'s `product` (`IntentProductInput`: `entry_id` and `version`, the entry's current published version): a material edit, a new revision, whose offers wait for their shop or are withdrawn when their branch isn't eligible for the new product (FQ69). A family's required attributes must each be in `requirements`, so the requirements always go whole with a new product. An entry no longer published answers NOT_FOUND naming `entry_id` (the contract's `IntentProductInput`); a version no longer current, INVALID_REQUEST naming `version`.
- `IntentProduct.archived`: the entry was archived since; the request stays open with its offers, but no branch becomes eligible for it: "revise it to another product or close it" (cat §2.3).

### Routes and data

- B06's form in the edit gains "Changer de produit" under its product, as in Trouve-moi ça.
- It opens B05 inside the edit, on the same screen (`src/requests/EditFlow.tsx`, a `product` step and a `family` step drawn by `FindResults` and `FindFamily` in an edit mode): its words and its choice live in memory with the edit, never in Trouve-moi ça's draft on the phone (T66). The request's zones show where Mes zones would; no count of branches, for the same reason as 4f (Mes zones may not be the request's; NO_ELIGIBLE_BRANCH answers at saving). No "Garder mon brouillon": back returns to the form with the edit as it was.
- A model chosen, or a family with "Garder toutes les marques", returns to the form on the new product, read with its schema (T64): the condition, quantity, budget, warranty, alternatives, description and photo kept; each answer kept only where the new product asks the same attribute and allows the value, the rest dropped (the review lists them).
- The edit sends `product` with the new entry and its version, the requirements whole, and the other fields changed. "Vérifie tes modifications" names the new product and the request's product before it, and says it's material.
- A request whose product was archived since: "Modifier ma recherche" shows again on its detail. The edit can't read that product, so it opens on "Le produit de ta recherche n’est plus proposé" with "Choisir un autre produit" (B05 inside the edit) and "Voir ma recherche".
- `holds` checks the product's entry as well as its version.

### Failures

As 4f's; and NOT_FOUND naming `entry_id` (the new product was archived meanwhile): nothing saved, "Ce produit n’est plus proposé" with "Choisir un autre produit" and saving off; back from the review, the form's place says the product is gone (never the form again on it); choosing again drops that product from the edit, so back from B05 returns to the request's own product, with the request's answers under those carried. A product chosen that can't be read (gone, offline, failed) says so, with "Choisir un autre produit".

### States (the Lab)

- Built from components: `B08-produit-plus-propose` (the detail of a request whose product was archived, "Modifier ma recherche" kept), `B08-modifier-choisir-produit` (B05 inside the edit, with results), `B08-modifier-choisir-modele` (a family's models inside the edit), `B08-verifier-nouveau-produit` (the review of a new product), `B08-modification-nouveau-produit-retire` (the product chosen archived before saving), and `B08-modification-produit-retire` now with "Choisir un autre produit". 197 Lab states in all.

### Tests first

- "Changer de produit" opens B05 inside the edit; a model chosen returns to the form on it, the answers it can't take dropped; the review names both products; one PATCH with `product`, the whole requirements and nothing unchanged; step 3 material.
- A family's "Garder toutes les marques" from inside the edit.
- Back from B05 inside the edit keeps the edit as it was; Trouve-moi ça's draft on the phone is untouched.
- An archived product's request: "Modifier ma recherche" shows; the edit opens on "Choisir un autre produit"; the new product saved.
- NOT_FOUND naming `entry_id`: back to choosing; back from the review, the form's place says the product is gone, with no way to save it again.
- A product chosen that can't be read: said, and choosing again returns to the request's own product; the request's answers come back on it.
- `holds` with a new product's entry.

### Not in 4g

The offers behind the counts (slice 5); B05's counts inside the edit (with the request's own zones, once `previewIntent` is on `dev` in the api lane's slice 3).

## Part 4d in detail

Branch `app/st2-requests-suggestions`, from `main` at `f4cfdc9` (PR #137; the api lane's PR #135, slice 2d part 2, on `dev` with migration 0021; 13 December 2026).

### What the endpoints give

- `suggestCatalogProduct` (`POST /v1/catalog/suggestions`, idempotent): `product_name` (80), `brand` (60), `details` (500), optionally `category_id` with `attributes`. No budget, zone, phone or photo (a photo waits for the api lane's slice 3, the buyer's uploads). An email address or a messaging link in a text answers INVALID_REQUEST naming its field; a phone number is kept as written, after the app's warning (FQ80).
- `listMyCatalogSuggestions` (`GET /v1/me/catalog-suggestions`, newest first, `status`, pages), `getMyCatalogSuggestion` (another buyer's answers NOT_FOUND, T7), `answerCatalogSuggestion` (idempotent, `If-Match`: a `message`, optionally the product described again; STATE_CONFLICT when it isn't waiting for an answer).
- `CatalogSuggestion`: `suggested` as sent, `current` after a correction, `status` (submitted, needs_information, resolved, rejected), `exchanges` (Studio's requests and the buyer's answers, never the operator), `entry` once resolved (the published entry as the catalog shows it), `reason` once rejected, `version`, `created_at`, `decided_at`. No shop ever sees a suggestion; nothing is published for the buyer (cat §6.3; FQ55; T64).
- `holdsContactDetails` and `holdsContactAddress` in `@monbro/domain/text` (FQ80).

### Routes and data

- **B05 / Aucun résultat** (F04): for a signed-in buyer, the card « Ta recherche reste privée » and « Proposer ce produit » above « Garder mon brouillon »; a guest reads that suggesting a product needs an account (new copy), with « Garder mon brouillon » alone: a guest's suggestion through sign-in is a later step.
- **B06 / Produit à suggérer** (F11, `app/trouve-moi-ca/suggerer.tsx`, `src/requests/SuggestFlow.tsx`, `src/screens/Suggest.tsx`): « Nom du produit » (the search's words), « Marque · si tu la connais », « Les détails que tu connais », and the private draft's card (« Brouillon privé », the draft's title and terms, « Aucune boutique ne voit ce brouillon. », « Conservé sur ce téléphone. La suggestion est suivie séparément. »), « Envoyer ma suggestion ». F11's photo waits for the api lane's slice 3 (a difference on its row). The phone's checks: a name; the contract's lengths. Contact details (`holdsContactDetails`): an email address or a messaging link is refused on its field before anything goes, since the server refuses them; a phone number warns first, with « Envoyer tel quel » sending the same body under the same key (T14, FQ80). One key for every retry of one suggestion, kept with the draft before it goes (`FindDraft.suggesting`, T54), so a lost answer and a restart send the same key; the server's INVALID_REQUEST said on its field.
- **B06 / Suggestion envoyée** (F12, `app/trouve-moi-ca/suggestion-envoyee.tsx`): « Ta suggestion est envoyée. », its card with the time sent, the draft's card, « Voir dans Recherches ». The draft keeps the suggestion's id, name and brand (`FindDraft.suggestion`).
- **B08 / Recherches** (F26): when the buyer has suggestions, « Recherches publiées » above the list, then « Brouillons privés »: the draft's card when it waits on a suggestion, and each suggestion's card (« Suggestion · En revue », « Informations demandées », « Produit ajouté », « Refusée »), its time sent and « Voir ma suggestion ». The list is kept on the phone by its whitelisted fields (`["my-suggestions"]`; `src/api/suggestions.ts` `ownSuggestion`: id, status, name, brand, times; never a message), read offline with its time (T52).
- **B08 / Ma suggestion** (`app/trouve-moi-ca/suggestion/[id].tsx`, outside the tabs as F27 and F28 draw it, its back returning to Recherches; read afresh each time, memory only): submitted (built from components), F27 · Informations demandées (Studio's latest request with its time, earlier exchanges, « Ta réponse » (500), « Envoyer ma réponse » with `If-Match` and its own key; the same contact checks), F28 · Produit ajouté (the entry as the catalog shows it, its photo or the labelled missing state, « Nom officiel du catalogue », its attributes; the draft's card; « Vérifier le produit et reprendre » keeps the entry in Trouve-moi ça's draft with the draft's terms and opens the composer, which reads it again, T64; « Ce n’est pas mon produit » opens B05 on the name), rejected (Studio's reason; « Chercher un autre produit », built from components). VERSION_CONFLICT and STATE_CONFLICT read the suggestion again and say so. After the review: a draft waits on a suggestion only while it names no entry and keeps its words (`waitsOn`: choosing an entry or searching other words drops the link and the pending key); F28's two links keep the draft's terms only when the draft waits on this suggestion, and start a new draft over another search's; a send with no answer keeps the fields it sent, so F11 opens on them after a restart; RATE_LIMITED and an ended session keep the key; Android's Back and iOS's swipe close the number's warning.
- `src/requests/contact.ts` calls `holdsContactDetails` alone (B07's warning too), as its header promised.

### Not in 4d

A photo with a suggestion or an answer (the api lane's slice 3); the product described again in an answer; choosing a category and its attributes in the suggestion; a guest's suggestion through sign-in; a draft kept past its seven days for a suggestion still waiting (the suggestion stays in Recherches; « Vérifier le produit et reprendre » starts a new draft from it).

### Tests first (`tests/suggest.test.tsx`)

- B05 / Aucun résultat: « Proposer ce produit » for a signed-in buyer opens F11 on the words; a guest sees no button.
- F11: nothing sent without a name; the body's fields and nothing else (no budget, zone or phone of the account); one key across a lost answer, kept across a restart; an email or a link refused on its field, nothing sent; a phone number warns, « Envoyer tel quel » sends the same body and key; INVALID_REQUEST naming `brand` said on it; F12 after, the draft linked.
- B08: the drafts' section with the draft and each suggestion's card; kept offline by its whitelisted fields (no `details`, no message); none without suggestions.
- F27: the answer with `If-Match` and its key, across a lost answer; STATE_CONFLICT and VERSION_CONFLICT read again; contact checks.
- F28: « Vérifier le produit et reprendre » keeps the entry and the terms, opens the composer; « Ce n’est pas mon produit » opens B05 on the name; rejected with its reason; another buyer's (NOT_FOUND) reads as gone.
- The guard: the four operations' contract examples; each status.

### States (the Lab)

`B05-aucun-resultat` (now with F04's card and « Proposer ce produit »), `B06-produit-a-suggerer` (F11), `B06-suggestion-envoyee` (F12), `B08-suggestion-en-revue` (F26), `B08-informations-demandees` (F27), `B08-produit-ajoute` (F28); built from components: `B05-aucun-resultat-invite`, `B06-coordonnees-suggestion`, `B08-ma-suggestion`, `B08-suggestion-refusee`; after the review, the stopped states: `B06-suggestion-a-corriger`, `B06-suggestion-non-confirmee`, `B06-suggestion-hors-ligne`, `B08-reponse-non-confirmee`, `B08-suggestion-changee`, `B08-suggestion-introuvable`, `B08-suggestion-hors-ligne`, `B08-suggestions-non-lues`.

## After part 4d: a refusal that judged nothing

4d's review found that too many tries (RATE_LIMITED) and an ended session judge nothing: the server rolls a refusal back with its receipt (`services/api/src/command.ts`), so the same key is judged afresh. B07's publish and B08's commands dropped a try with no answer's key on a 429, so the next press was a new command: for publish, a second request if the lost one had been made (T54); for B08's zones, « La recherche a changé » in place of reading the request that holds them. 4d kept the key in its own flows (`unjudged`); this branch (`app/st2-command-keys`) makes it one rule for every command.

- `apps/mobile/src/api/commands.ts` `keepsKey(error)`: no answer (`retryable`), RATE_LIMITED or `signedOut`. `useCommand`'s `settle` keeps the key after any of them (Espace Pro's commands).
- B07's publish, F11's suggestion and F27's answer: a try that followed one with no answer keeps that key and still says « non confirmée »; a first try's key goes, so a later offline press doesn't say a try may have gone.
- B08's commands and zones, and B08's edit (which kept it only after RATE_LIMITED): what they hold stays held.

### Tests first

- `tests/api-commands.test.ts`: a 429 keeps the key; `keepsKey` for each kind of failure.
- `tests/publish.test.tsx`: a first 429 keeps no pending key; lost, then 429, then the same key, « Envoi en double », one request.
- `tests/manage.test.tsx`: a renewal lost, then 429, then the same key and If-Match, extended once; zones lost, then 429, then the request read, the zones added.
- `tests/suggest.test.tsx`: the suggestion's and the answer's rate-limit tests say the new rule.

No screen changes, so no Lab state.

### After the review

A fresh subagent's review (no must-fix) found three more places, fixed in the branch's second commit:

- Mes produits' registration (F08) holds its key in the branch's selection, not `useCommand`, and dropped it on a 429: `holdRegistration` returns what was in flight before, and `restoreInFlight` gives it back after a refusal that judged nothing (a lost try stays in flight with its key and time); F08 or the review says the server's wait (`products.review.rateLimited`). The changes and an availability say it too.
- The wait was hidden: B07, F11 and F27 say « Trop d’essais. Réessaie dans 00:42. » (`tooManyTitle`), with no button but their own send, and a body that keeps what is known: a held try's « … a peut-être été … » words, else nothing published or sent. B08's commands, zones and edit say the lost try's words in place of « Rien n’a changé » while one is held, and read its outcome after a 429 as after a lost answer.
- A try of other terms refused without being judged gives back the lost try held before it.

Lab states built from components: `B07-trop-d-essais`, `B06-suggestion-trop-d-essais`, `B08-reponse-trop-d-essais`.

## After the count limit: B05's counts under RATE_LIMITED

The api lane's PR #144 (`725ebea`, live on `dev`; `docs/plans/stage-2-read-limits.md`) limits `countCatalogRegistrations` to 60 reads in 10 minutes per account, in a window fixed from its first read. Past that it answers 429 RATE_LIMITED with `retry_after_seconds` (1 to 600) before anything is looked up. Its plan asks that "B05 and B07 keep the counts they had and say nothing new until the wait ends", and leaves the app's own words to this lane. Only B05 reads these counts (`src/requests/FindFlow.tsx`). B07's own count comes from `previewIntent`, with the api lane's slice 3, and part 4g's B05 inside "Modifier ma recherche" shows none. RATE_LIMITED is never retried (`src/api/query.ts` `retryable`).

Before this branch, a refused read drew no count: a new search's counts were missing, and a refresh of the same search (staleTime 30 seconds, or Mes zones read again) hid the counts already shown.

- **A read refused by the limit** keeps what the phone read in this window. For each entry on the page, B05 shows the newest count read for it in the same Mes zones within the last 10 minutes (the server's window), from any search's counts in memory, and none for an entry never counted. A kept count goes from the screen once its read is 10 minutes old, though B05 stays open, and none is drawn while a read is under way, as while loading. The window is measured from when each answer arrived, on the phone's clock, by the cache's own times: it is the app's rule for how long a count may stand, and nothing the server decides depends on it (T1). A clock set back meanwhile keeps a count longer by as much; accepted.
- **Any other failure** still leaves no number standing as if current (part 4a's rule and its test).
- **When the server's wait ends**, B05 reads the counts once more, while it's shown: under the composer or « Proposer ce produit », it reads when it's shown again. A new search for other words, a change of Mes zones or a visit during the wait reads too; the server refuses it at once, and its refusal keeps the counts the same way. With no wait given, B05 reads with the next of those; the same words searched again read only the results. No new words: a count missing reads like a count not yet read (T73, never a guessed one).

### Tests first (`tests/find.test.tsx`)

- A refresh refused by the limit keeps the counts shown, with one read sent, and no other read until `retry_after_seconds` passes. Then one read, and its counts are shown.
- A new search refused by the limit shows the counts read earlier in the window for the entries it shares with the earlier search, in the same zones. An entry never counted draws none, and « Les nombres ne s'additionnent pas » follows the counts shown.
- Counts read more than 10 minutes before, or for other zones, are not kept.
- A refusal with no wait sets no timer, and the next search reads again.
- Part 4a's test stands: a refresh that fails otherwise draws no count.

### After the review

A fresh subagent reviewed `aed487b`: one must-fix, one should-fix, five nits. Fixed, each with a test written first that failed:

- (must-fix) A kept count stayed while B05 stayed open, up to the window plus the server's wait, and coming back to B05 drew a count of any age while its read was under way: `countsKept` also says when the oldest kept count leaves the window, B05 measures the window up to then, and no kept count is drawn while a read is under way. Tests: "a kept count goes from the screen once its read is 10 minutes old, while B05 stays open", "back on B05 an hour later, no kept count is drawn while the read is under way, nor the old one after", "no kept count is drawn while the read at the wait's end is under way".
- (should-fix) Nothing tested that the wait's read goes with its search and with B05: "the wait's read goes with the search it was for and with B05 left".
- (nit) The wait's read went on a B05 hidden under the composer: it waits until B05 is shown, then reads if the wait has ended ("B05 under the composer reads nothing until it's shown again…"). The timer now counts from the refusal, not from when it was set.
- (nits) The cast is `Fetched`; the comment on the phone's clock says what a clock set back does; the plan says what a new search, new zones or a visit during the wait do, and that the same words searched again read only the results (all accepted as they are: each refused read costs one small answer).

No new state for the Lab: the screen draws the counts it is given, as before.

## The request's short reference (B07, B08 and M05)

The api lane's PR #148 (`1827047`, on `dev` with migration 0023) draws a short reference for each request when it is published (FQ48): two groups of four letters and digits a person can read out, `^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$` (no 0, O, 1 or I), unique among requests. The contract serves it on `Intent`, `IntentSummary`, `LeadSummary` and `Lead`. It is optional in the schema only until the app's typed fixtures carry it; the server sends it on every request. It is a label only: every operation takes the request's id, so a reference opens nothing (T7) and names nothing else (no buyer, budget or zone choice, T8). The buyer and the branch say the same reference to each other, at the counter or to support.

Handoff 3's frames draw it as « Recherche RCH-4827 » (an illustration; the real one reads like « Recherche P3VN-8JRC »):

- **B07 / Recherche publiée** (F19): « Recherche {reference} · {date} » in place of « Publiée le {date} ».
- **B07 / Envoi en double** (F18): « Recherche {reference} · publiée le {date} ».
- **B08**, a request's page (F20 to F25): « Recherche {reference} · version {n} » in place of « Version {n} ». Recherches' list draws none, so the list keeps none on the phone (`ownIntent` unchanged).
- **M05 / Liste** (F16): « Recherche {reference} » above each lead's title, kept with the lead on the phone (`ownLead`): shops read it, and it says nothing of the buyer.
- **M05 / Détail** (F17 to F20): « Recherche {reference} · version {n} » in place of « Recherche · version {n} ».
- **M05 / Demande close** (F21): « Recherche {reference} » under the neutral line.

While the schema keeps it optional, a request without one shows the line as before. An answer with a reference that doesn't match the pattern is refused like any malformed answer (`src/api/shapes.ts`). B07's preview (F15) draws one too, but a request has no reference before it is published, so the preview shows none.

On screen the reference stays whole on one line: `shownReference` (`src/ui/reference.ts`) puts a word joiner (U+2060, no width) on each side of its hyphen, since a hyphen followed by a letter lets a line break there at 200 % text or 320 points. A screen reader hears it letter by letter, the two groups apart (`spokenReference`: « P 3 V N, 8 J R C »), never as a word. What is kept on the phone is the reference as the server sent it, without the joiners.

Every typed `Intent`, `IntentSummary`, `LeadSummary` and `Lead` fixture carries a reference: the Lab's (`src/lab/registry.tsx`, `fixtures/lab.ts`), the fake API's (`tests/fake-api.ts`, which draws one at publication as the server does) and the tests' own (`tests/edit-rules.test.ts`). Then the api lane is told, and makes the field required.

### Tests first

- `tests/api-shapes.test.ts`: each of the four shapes takes an answer with a reference and one without; a reference with an O, a 1, lower case or one group refuses the answer.
- `tests/publish.test.tsx`: « Recherche publiée » and « Envoi en double » say the reference the server drew; a request without one says « Publiée le … » as before.
- `tests/mine.test.tsx` (or the request page's tests): B08 says « Recherche {reference} · version {n} ».
- `tests/leads.test.tsx`: the list, the detail and a closed lead each say the reference; the list keeps it on the phone and nothing else new (`tests/persisted.ts`).
- `tests/reference.test.ts`: `shownReference` and `spokenReference`, character by character, since the screens' tests build their expected words with them.
- The Lab's states for B07 / Recherche publiée, B07 / Envoi en double, B08 and M05 show it; the `app` run's shots compared with F16 to F21 and F18 to F25.

### Follow-up, once the api lane makes `reference` required

A small branch drops the fallbacks: the shapes refuse an answer without a reference, `reference` becomes required in `OwnLead` and the fake API, the "served without" tests become refusal tests, and `BUSTER` in `src/api/cache.ts` goes up, so a list kept on the phone before, without references, is dropped at launch and read again.

Done by `app/st2-reference-required`, after the api lane's PR #153 (`4ea7366`) made it required: `src/api/shapes.ts` refuses an `Intent`, an `IntentSummary` or a lead without a well-formed reference, so such an answer reads as any answer the app can't read (B08 « Tes recherches n’ont pas pu être chargées », Demandes' failure panel, B07 « Publication non confirmée » with « Réessayer » under the same key). `OwnLead`, `LeadDetail`, `Published`, F16's card and the fake API's requests and leads carry it always; the words for a request without one (`publish.publishedAt` on B07, `mine.version`, `leads.version`) are gone. `BUSTER` is « 5 ».

## On `dev`: the api lane's readings (`app/st2-live-readings`)

The api lane's PR #148 (requests, migration 0023) and PR #151 (Demandes for shops, migration 0024) are on `dev`, with their readings of 14 December (16:24 and 19:25 UTC). Checked against the app, four things change; the rest already holds.

- **B07's count under the limit.** `previewIntent`, `createIntent` and an edit that changes the product, requirements, condition or zones share one limit (60 in 10 minutes). Publishing and editing already say the server's wait and keep their key (PR #141). The count said « Le nombre de boutiques n’a pas pu être lu » with « Réessayer », which would only be refused again. Now it says the server's wait (`src/screens/failures.ts` `tooManyTitle`) with « Le nombre de boutiques sera lu à nouveau à la fin du délai. » and no button. It reads again on its own once the wait ends, while the screen is shown and no read is out (`src/requests/PublishFlow.tsx` `useCount`, as B05's counts in PR #149). With no wait given it says « plus tard » and waits for the next change of terms or zones, or the next visit. New state: B07 / Comptage · trop d’essais.
- **A photo the buyer may no longer attach.**
    - **Publishing:** `createIntent` answers NOT_FOUND naming `photo_upload_ids`. That was read as the product gone, back to B06. It now stops on B07's preview as the lapsed photo already does for MEDIA_NOT_READY (`preview-photoLapsed`, « Ta photo n’est plus disponible… »).
    - **Editing:** `updateIntent` answers NOT_FOUND with no param, as for a missing request. With a new photo in the edit, the request is read again. If it is still there at the version the form opened on, the photo was the cause: « Ta nouvelle photo n’est plus disponible », and the form goes back to the request's own photo, or to none (`src/requests/EditFlow.tsx`, `useReferencePhoto().reset`); « Enregistrer les modifications » waits for the form, since the edit without the photo may be empty. If it is gone or changed since, it reads as a missing request does; if it can't be read, as the edit's failure. New state: B08 / Modification · photo indisponible.
    - **Fake API:** `tests/fake-api.ts` now answers as the server does: an upload that isn't there is NOT_FOUND, and one not checked yet is MEDIA_NOT_READY.
- **A lead repeated across pages.** A lead's received time may move later between pages: a later page may repeat a lead but never skips one. `src/api/leads.ts` `leadsQuery` keeps each lead once, where it first came, so no card shows twice.
- **Already holding:**
    - A cashier or finance staff never reads Demandes (`answer_requests`, M03 / Accès refusé). A FORBIDDEN on the way reads the role again (`useLost`).
    - A lead the branch may no longer read answers NOT_FOUND and reads as gone.
    - The list replaces the kept copy at each read.
    - The leads' photos are read, never kept.
    - Every lead reads `open` until the api lane's slices 4 and 5, which M05's badges already follow.

### Tests first

- `tests/publish.test.tsx`: too many count reads, then the server's wait, then one read again after it (and none before); with no wait, none on its own; a photo the server no longer has, NOT_FOUND naming it, stops as the photo; one not checked yet, MEDIA_NOT_READY, the same.
- `tests/edit.test.tsx`: a new photo gone before the save is said as the photo, the request's own kept, nothing saved, one way back to the form and the save disabled; on a request with no photo, the form back to none; the request not read again, the edit's failure; changed meanwhile, changed; gone too, its gone state.
- `tests/leads.test.tsx`: a lead a later page repeats is shown and kept once, in the place it first came.
