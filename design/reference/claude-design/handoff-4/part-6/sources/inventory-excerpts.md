## F01 — M01 / Photo refusée

| M01 / Photo refusée | `M01-photo-refusee` | First branch, the photo refused by the server's check | | | requested 4 | New state, built from F22 by `app/st1-pro-documents`: step 2 again with the place kept, the photo card's error under it ("Ce fichier n’a pas pu être lu : choisissez-en un autre.", announced) and both ways to pick another (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F02 — M01 / Pièces demandées

| M01 / Pièces demandées | `M01-pieces-demandees` | First branch, documents asked for | | | requested 4 | New state, built from F22 by `app/st1-pro-documents`: a card for each document the last submission said is missing (`DocumentCard`: its kind only, "Ajouter un document", "Document choisi, envoyé avec le dossier.", "Ajoutez ce document pour soumettre le dossier."), never a file's name or a preview (T14). For the next handoff; In handoff 4's brief (part 6) |

## F03 — M01 / Dossier incomplet · pièces

| M01 / Dossier incomplet | `M01-dossier-incomplet` | Incomplete application saved |  | `screens/M01-dossier-incomplet.png`, F23 of handoff 1 | built | Built by `app/st1-pro-setup` from F23 (`src/screens/Register.tsx` `File`, in Boutique's `src/pro/ShopFlow.tsx`): the rows from `GET /v1/branches/{id}` (business, branch, address, photo, hours), "Compléter mon dossier" while the address or hours are missing (opens step 2 to `PATCH` them with If-Match), else the notice that photos and documents come later (5b). Differences for the next handoff: shown in the Boutique tab with Espace Pro's tab bar, where F23 draws a stand-alone screen; a submission that couldn't be sent says so (new copy); Slice 5b: "Compléter mon dossier" also while the branch has no photo or a document is asked for (step 2 adds them); a row for each document the server asked for ("Pièce d’identité", "Justificatif de la boutique": "À ajouter", see `M01-dossier-incomplet-pieces`); the notice now says only what no form of the app can change yet |

## F04 — M02 / Informations demandées · envoi

| M02 / Informations demandées · envoi | `M02-informations-demandees-envoi` | Needs information, the items being sent | | | requested 4 | New state, built from F25 by `app/st1-pro-documents`: "Envoi…" on the dock's button, the photo chosen ("Photo choisie, envoyée avec les éléments demandés.") and the cards' actions held (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F05 — M03 / Garder les brouillons

| M03 / Garder les brouillons | `M03-garder-les-brouillons` | Several drafts at the branch left (an offer's, a proposal) |  |  | requested 4 | T20; New state, built from F31 of handoff 1 by `app/st2-offers` (`src/screens/Branches.tsx` `SwitchBranch`, `src/pro/drafts.ts` `draftsFor`): when the active branch holds more than one draft (one per lead answered, and a product proposal), the question counts them, "Garder les brouillons pour Pissy ?" and "Vous avez 2 brouillons en cours pour Wend Électronique à Pissy." (new copy); "Supprimer et changer" deletes each by its own screen's way. For the next handoff; In handoff 4's brief (part 6) |

## F06 — M03 / Accès refusé (demandes)

| M03 / Accès refusé (demandes) | `M03-acces-refuse-demandes` | The active role can't answer requests (spec §18; T20) | | | requested 4 | New state, built from F11 of handoff 2 by `app/st1-pro-setup`: Demandes for a role without `answer_requests`, "Accès aux demandes refusé" and its line (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F07 — M03 / Accès refusé (équipe)

| M03 / Accès refusé (équipe) | `M03-acces-refuse-equipe` | The active role can't manage the team (spec §18; T20) | | `screens/M03-acces-refuse.png`, F11 of handoff 2 | requested 4 | New state, built from F11 of handoff 2 by `app/st1-pro-staff`: M21 typed by a role without `manage_staff`, "Accès à l’équipe refusé" and "L’équipe de la boutique est gérée par le propriétaire de l’entreprise." (new copy), without F11's "Pour obtenir ce droit" card (no role but the owner's manages the team, FQ35, so no role change would give it); nothing is read. For the next handoff; In handoff 4's brief (part 6) |

## F08 — M03 / Accès refusé (ventes)

| M03 / Accès refusé (ventes) | `M03-acces-refuse-ventes` | The active role can't confirm pickups (spec §18; T20) | | `screens/M03-acces-refuse.png`, F11 of handoff 2 | requested 4 | New state, built from F11 of handoff 2 by `app/st2-branch-reservations`: Ventes for a role without `confirm_pickups`, «Accès aux ventes refusé» and «Les ventes sont traitées par les rôles qui peuvent confirmer les retraits.» (new copy); nothing is read. For the next handoff; In handoff 4's brief (part 6) |

## F09 — M05 / Liste · états

| M05 / Liste · états | `M05-liste-etats` | The list's badges |  |  | requested 4 | New state, built from components by `app/st2-pro-demandes`: F16's cards with a badge for what isn't a plain open lead: the branch's offer ("Offre envoyée", "À reconfirmer"), "En pause", and "Demande indisponible" for one that ended (FQ69); for the next handoff; In handoff 4's brief (part 6) |

## F10 — M05 / Liste hors ligne

| M05 / Liste hors ligne | `M05-liste-hors-ligne` | Offline (T52) |  |  | requested 4 | New state, built from components by `app/st2-pro-demandes`: the list kept on the phone, with the time of its last answer and "Réessayer" (M07 / Mes produits hors connexion's panel); for the next handoff; In handoff 4's brief (part 6) |

## F11 — M05 / En pause

| M05 / En pause | `M05-en-pause` | A paused lead |  |  | requested 4 | New state, built from components by `app/st2-pro-demandes`: "Demande en pause", the request, and "La recherche ne reçoit pas de nouvelle offre pour le moment." (the contract's `paused`: the buyer reserved, no new offer for now); for the next handoff; In handoff 4's brief (part 6) |

## F12 — M05 / Demande introuvable

| M05 / Demande introuvable | `M05-demande-introuvable` | A lead the branch may no longer read (T7) |  |  | requested 4 | New state, built from components by `app/st2-pro-demandes`: F21's title and line without an offer, as a lead that doesn't exist reads (T7, T65); the list is read again and it leaves it; for the next handoff; In handoff 4's brief (part 6) |

## F13 — M06 / Rédaction · erreurs

| M06 / Rédaction · erreurs | `M06-redaction-erreurs` | Compose, refused on the phone |  |  | requested 4 | New state, built from components by `app/st2-offers`: F22 with each field's own error under it (the stock to confirm, the price, the warranty), the first refused field focused; for the next handoff; In handoff 4's brief (part 6) |

## F14 — M06 / Offre envoyée

| M06 / Offre envoyée | `M06-offre-envoyee` | Sent |  |  | requested 4 | New state, built from components by `app/st2-offers`: «Offre envoyée», «Votre offre a été envoyée.», the version and time it was sent, the card, «Réviser mon offre» and «Retirer mon offre»; the same whatever the buyer's budget (T8); for the next handoff; In handoff 4's brief (part 6) |

## F15 — M06 / Retrait à confirmer

| M06 / Retrait à confirmer | `M06-retrait-a-confirmer` | Withdraw, asked first |  |  | requested 4 | New state, built from components by `app/st2-offers`: «Retirer cette offre ?», «L’acheteur ne pourra plus la réserver. Ce retrait est définitif.», «Retirer définitivement» and «Garder mon offre»; for the next handoff; In handoff 4's brief (part 6) |

## F16 — M06 / Offre retirée

| M06 / Offre retirée | `M06-offre-retiree` | Withdrawn |  |  | requested 4 | New state, built from components by `app/st2-offers`: withdrawn by the branch, or by the server when the registration or its stock no longer answers it (FQ83): one neutral line, the card, «Revenir aux demandes»; for the next handoff; In handoff 4's brief (part 6) |

## F17 — M06 / Offre expirée

| M06 / Offre expirée | `M06-offre-expiree` | Expired |  |  | requested 4 | New state, built from components by `app/st2-offers`: «Votre offre a expiré le …» by the server's time, and «Réviser mon offre» while the request is open; for the next handoff; In handoff 4's brief (part 6) |

## F18 — M06 / Offres

| M06 / Offres | `M06-offres` | The branch's offers |  |  | requested 4 | New state, built from components by `app/st2-offers`: Offres lists the branch's private offers, newest sent first, each with its state's badge, its total and validity, in memory only; for the next handoff; In handoff 4's brief (part 6) |

## F19 — M06 / Conversation fermée

| M06 / Conversation fermée | `M06-conversation-fermee` | A thread on a lead ended for the branch |  |  | requested 4 | New state, built from components by `app/st2-offers-threads`: «Conversation fermée» and «Cette demande n’est plus ouverte à votre boutique. Vous pouvez encore relire la conversation.», the messages kept, no field; a send refused STATE_CONFLICT says «… Votre message n’a pas été envoyé.»; for the next handoff; In handoff 4's brief (part 6) |

## F20 — M06 / Signaler un message

| M06 / Conversation | `M06-conversation` | Reply |  | `screens/M06-conversation.png`, F27 of handoff 3's part 2 | built | In handoff 3's brief (part 2); F27 of handoff 3's part 2 received; Not built by `app/st2-offers`: the offer's thread waits for the api lane's threads (slice 6c); Built by `app/st2-offers-threads` (`src/screens/Thread.tsx`, `src/pro/ThreadFlow.tsx`, `src/pro/threadWords.ts`) from F27: «Rôle · Vente», «Conversation privée», the request's card with «Votre offre …» and «Garantie», the buyer by «Acheteur · » and the request's reference alone (FQ48), «Votre boutique · Gounghin» set in on the right, «Votre réponse», and the branch named above «Envoyer le message» (T20). Differences: «Votre offre» names the offer's whole product («TCL 43″ Smart TV Wi-Fi»); reached from M06's offer by «Conversation avec l’acheteur» (built from components, FQ34's default: no frame draws the way in); «Signaler ce message» under each of the buyer's messages, which F27 doesn't draw, added by `app/st2-threads-report` (part 6d, built from components: `M06-conversation-signaler`) |

## F21 — M06 / Signalement non confirmé

| M06 / Signalement non confirmé | `M06-conversation-signalement-non-confirme` | A report nobody knows the end of |  |  | requested 4 | New state, built from components by `app/st2-threads-report` (part 6d): Espace Pro's own panel (`Problems`: «Service indisponible», «Vos saisies sont conservées sur cet écran. Réessayez plus tard.», «Réessayer», the same key) in the report's panel, held as it was; a refusal reads «Ce signalement n’a pas pu être envoyé.» and reads the access again (no Lab state); for the next handoff; In handoff 4's brief (part 6) |

## F22 — M06 / Conversation sans offre

| M06 / Conversation sans offre | `M06-conversation-sans-offre` | A conversation the branch opened from its lead before any offer |  |  | requested 4 | New state, built from components by `app/st2-lead-thread` (part 6d, part 3; `src/pro/ThreadFlow.tsx` by `?demande=`, `src/pro/threadWords.ts` `leadThreadCard`): opened from M05 / Détail's « Conversation avec l’acheteur »; F27 without the offer's rows: the request by its reference, its product and quantity, the messages, the field in the dock under the branch; the first message opens the thread naming the branch (`openLeadThread`, T20), the same key on every retry (T10); for a branch that never offered, a request no longer open to it (closed, expired, reserved) answers NOT_FOUND for the lead, the opening and the thread alike: «Cette conversation n’est pas disponible» (T7); «Conversation fermée» once the thread reads read-only or the branch offered meanwhile (STATE_CONFLICT); for the next handoff; In handoff 4's brief (part 6) |

## F23 — M07 / Catalogue partagé

| M07 / Recherche | `M07-recherche` | Search exact reference |  | `screens/M07-recherche.png`, F05 of handoff 3's part 2, with `screens/M07-recherche-200.png` (F38); handoff 1's F33 stays in `claude-design/handoff-1/` | built | Built by `app/st1-pro-catalog-stock` from F33 (`src/screens/Catalog.tsx` `CatalogSearch`, `src/pro/CatalogFlow.tsx`): the search sent once the typing settles, at least 2 characters (`searchVariants`); each result's product, brand or grade and pack, the "Marque" and "Conditionnement" rows, the labelled missing-photo state (FQ19), "Choisir cette référence" for a person with `adjust_stock` (it opens M11 / Comptage, or the history of an article already counted), F33's check line, "Je ne trouve pas mon produit". Entered from M06's "Catalogue partagé". `M07-recherche-bas` shows the foot with Mes propositions. Differences for the next handoff: the field's placeholder "Produit, marque ou conditionnement", the 2-character hint, "Déjà dans le stock de cette boutique" on a result already counted, and Mes propositions (each proposal's product and status as an action card), built from components (new copy); redrawn for Mes produits: « Quels produits vendez-vous ? » with checkboxes and the selection's count (cat §5.2); In handoff 3's brief (part 2), with its 200 % frame; slice 3 rebuilds it; F05 of handoff 3's part 2 received, with its 200 % frame F38; Built by `app/st2-mes-produits` (`src/screens/Products.tsx`, `src/pro/ProductsFlow.tsx`, `src/api/products.ts`) from F05: « Quels produits vendez-vous ? », the field, "Sous-catégorie" and "Marque", each result's labelled photo, attributes and "Vendre ce produit" (or what the branch already holds), the selection's count with "Vérifier ma sélection", ten results a page (`searchCatalog` kind variant), "Mon produit n’est pas dans le catalogue" (opens Stage 1's M07 / Produit proposé until slice 3b). `M07-recherche-bas` shows the foot. Differences: "Marque" is a text field and the page line reads "Page 1" without "sur N" until the api lane's part 3 (`listCatalogBrands`, the page total); Stage 1's search stays for M11 as `M07-catalogue-partage` Under the header, the person's roles ("Rôle · Responsable"); the page line, "Page précédente" and "Page suivante" side by side, as F05. Differences: "Mon produit n’est pas dans le catalogue" stays at the foot of the results, where F05 offers it only with no result (F11). The Boutique tab bar stays under it, as under every Espace Pro screen, where the frame shows the flow without it. `app/st2-mes-produits-catalog` brings in the api lane's part 3 (PR #95): "Marque" a field like "Sous-catégorie" ("Toutes", then the brands `listCatalogBrands` names for the search's words and other filters, read when the field opens or while a brand is chosen; a brand the other filters no longer leave is dropped once their list says so), and "Page N sur M" from the page's `total` (`pagesOf`), as F05; any settled change of words or filters starts again from page 1. Those two differences are gone. Built from components (new copy, for the next handoff): the open list (`M07-recherche-marques`), and a list that can't be read ("La liste des marques n’a pas pu être chargée." or, offline, the usual connection line, with "Réessayer", `M07-recherche-marques-erreur`). Since `app/st2-submissions`, "Mon produit n’est pas dans le catalogue" opens F12 with the search's words and subcategory. |

## F24 — M07 / Ma proposition

| M07 / Ma proposition | `M07-proposition-refusee` | Track review, Studio's answer |  | `screens/M07-proposition-refusee.png`, F15 of handoff 3's part 2 | built | New state, built from F35's summary by `app/st1-pro-catalog-stock` (`ProposalView`): the proposal as made (category, brand, pack, variant), its status ("En revue" from F35; "Ajoutée au catalogue", "Rattachée à une référence existante", "Refusée" from FQ34's default, as Studio shows them), the reference it became or was matched to, Studio's reason for a refusal, the times sent and answered, "Revenir au catalogue" (new copy). For the next handoff; redrawn for Mes produits: approved and registered once, merged, or refused with a corrected resubmission (cat §6.1, §6.2; FQ54); In handoff 3's brief (part 2); slice 3 rebuilds it; F15 of handoff 3's part 2 received; handoff 3's D3: the frame draws the approval, though its file keeps this row's slug; the merge, the request to choose again and the refusal with its corrected resubmission are built from the frame's components and the words in `claude-design/handoff-3/part-2/notes.html`; Built by `app/st2-submissions` (`ProposalView`, `src/pro/ProposalsFlow.tsx` `ProposalFlow`) from F15: approved (or matched: "Votre produit existait déjà au catalogue.") and registered once, the registration as Mes produits holds it ("État", "Statut", "Disponibilité"), so one paused reads paused, "Vous pouvez gérer sa disponibilité dans Mes produits.", "Voir dans Mes produits". The other outcomes are their own states, built from components: `M07-proposition-non-enregistree`, `M07-proposition-rejetee`, `M07-proposition-retiree`; the proposal as it waits is `M07-ma-proposition` Compared with F15 on the shots of `541e81a`: the registered product's card now shows its catalog photo beside its name, or the labelled missing-photo state, as F15 draws it. |

## F25 — M07 / Proposition non enregistrée

| M07 / Ma proposition | `M07-proposition-refusee` | Track review, Studio's answer |  | `screens/M07-proposition-refusee.png`, F15 of handoff 3's part 2 | built | New state, built from F35's summary by `app/st1-pro-catalog-stock` (`ProposalView`): the proposal as made (category, brand, pack, variant), its status ("En revue" from F35; "Ajoutée au catalogue", "Rattachée à une référence existante", "Refusée" from FQ34's default, as Studio shows them), the reference it became or was matched to, Studio's reason for a refusal, the times sent and answered, "Revenir au catalogue" (new copy). For the next handoff; redrawn for Mes produits: approved and registered once, merged, or refused with a corrected resubmission (cat §6.1, §6.2; FQ54); In handoff 3's brief (part 2); slice 3 rebuilds it; F15 of handoff 3's part 2 received; handoff 3's D3: the frame draws the approval, though its file keeps this row's slug; the merge, the request to choose again and the refusal with its corrected resubmission are built from the frame's components and the words in `claude-design/handoff-3/part-2/notes.html`; Built by `app/st2-submissions` (`ProposalView`, `src/pro/ProposalsFlow.tsx` `ProposalFlow`) from F15: approved (or matched: "Votre produit existait déjà au catalogue.") and registered once, the registration as Mes produits holds it ("État", "Statut", "Disponibilité"), so one paused reads paused, "Vous pouvez gérer sa disponibilité dans Mes produits.", "Voir dans Mes produits". The other outcomes are their own states, built from components: `M07-proposition-non-enregistree`, `M07-proposition-rejetee`, `M07-proposition-retiree`; the proposal as it waits is `M07-ma-proposition` Compared with F15 on the shots of `541e81a`: the registered product's card now shows its catalog photo beside its name, or the labelled missing-photo state, as F15 draws it. |

## F26 — M07 / Proposition rejetée

| M07 / Ma proposition | `M07-proposition-refusee` | Track review, Studio's answer |  | `screens/M07-proposition-refusee.png`, F15 of handoff 3's part 2 | built | New state, built from F35's summary by `app/st1-pro-catalog-stock` (`ProposalView`): the proposal as made (category, brand, pack, variant), its status ("En revue" from F35; "Ajoutée au catalogue", "Rattachée à une référence existante", "Refusée" from FQ34's default, as Studio shows them), the reference it became or was matched to, Studio's reason for a refusal, the times sent and answered, "Revenir au catalogue" (new copy). For the next handoff; redrawn for Mes produits: approved and registered once, merged, or refused with a corrected resubmission (cat §6.1, §6.2; FQ54); In handoff 3's brief (part 2); slice 3 rebuilds it; F15 of handoff 3's part 2 received; handoff 3's D3: the frame draws the approval, though its file keeps this row's slug; the merge, the request to choose again and the refusal with its corrected resubmission are built from the frame's components and the words in `claude-design/handoff-3/part-2/notes.html`; Built by `app/st2-submissions` (`ProposalView`, `src/pro/ProposalsFlow.tsx` `ProposalFlow`) from F15: approved (or matched: "Votre produit existait déjà au catalogue.") and registered once, the registration as Mes produits holds it ("État", "Statut", "Disponibilité"), so one paused reads paused, "Vous pouvez gérer sa disponibilité dans Mes produits.", "Voir dans Mes produits". The other outcomes are their own states, built from components: `M07-proposition-non-enregistree`, `M07-proposition-rejetee`, `M07-proposition-retiree`; the proposal as it waits is `M07-ma-proposition` Compared with F15 on the shots of `541e81a`: the registered product's card now shows its catalog photo beside its name, or the labelled missing-photo state, as F15 draws it. |

## F27 — M07 / Proposition retirée

| M07 / Ma proposition | `M07-proposition-refusee` | Track review, Studio's answer |  | `screens/M07-proposition-refusee.png`, F15 of handoff 3's part 2 | built | New state, built from F35's summary by `app/st1-pro-catalog-stock` (`ProposalView`): the proposal as made (category, brand, pack, variant), its status ("En revue" from F35; "Ajoutée au catalogue", "Rattachée à une référence existante", "Refusée" from FQ34's default, as Studio shows them), the reference it became or was matched to, Studio's reason for a refusal, the times sent and answered, "Revenir au catalogue" (new copy). For the next handoff; redrawn for Mes produits: approved and registered once, merged, or refused with a corrected resubmission (cat §6.1, §6.2; FQ54); In handoff 3's brief (part 2); slice 3 rebuilds it; F15 of handoff 3's part 2 received; handoff 3's D3: the frame draws the approval, though its file keeps this row's slug; the merge, the request to choose again and the refusal with its corrected resubmission are built from the frame's components and the words in `claude-design/handoff-3/part-2/notes.html`; Built by `app/st2-submissions` (`ProposalView`, `src/pro/ProposalsFlow.tsx` `ProposalFlow`) from F15: approved (or matched: "Votre produit existait déjà au catalogue.") and registered once, the registration as Mes produits holds it ("État", "Statut", "Disponibilité"), so one paused reads paused, "Vous pouvez gérer sa disponibilité dans Mes produits.", "Voir dans Mes produits". The other outcomes are their own states, built from components: `M07-proposition-non-enregistree`, `M07-proposition-rejetee`, `M07-proposition-retiree`; the proposal as it waits is `M07-ma-proposition` Compared with F15 on the shots of `541e81a`: the registered product's card now shows its catalog photo beside its name, or the labelled missing-photo state, as F15 draws it. |

## F28 — M07 / Retirer la proposition

| M07 / Retirer la proposition | `M07-retirer-proposition` | Confirm a withdrawal (cat §6.1) |  |  | requested 4 | New (new copy, for the next handoff), built by `app/st2-submissions` from handoff 3's F12 to F15 and `claude-design/handoff-3/part-2/notes.html`: "Retirer cette proposition ?" with what stops, "Retirer ma proposition" (its version and its own key, T54) and "Garder ma proposition" (`ProposalWithdraw`); In handoff 4's brief (part 6) |

## F29 — M11 / Stock

| M11 / Stock | `M11-stock` | The branch's articles | | | requested 4 | New state, built from components by `app/st1-pro-catalog-stock` (`StockList`): each article with "Stock physique · 50 · Stock libre · 15", opening its history, and "Ouvrir le catalogue" (new copy). `app/st2-stock-condition` (ADR-052): a line per variant and condition, each line led by its condition ("Neuf · Stock physique · 12 · Stock libre · 12", "D’occasion · …"), in the server's order (label, then new before used); the Lab's fan is held both ways. For the next handoff; In handoff 4's brief (part 6) |

## F30 — M11 / Hors connexion

| M11 / Hors connexion | `M11-hors-connexion` | Offline with the last refresh (spec §22) | | | requested 4 | New state, built from F37 and handoff 1's F20 by `app/st1-pro-catalog-stock`: the history read from the phone with "Hors connexion" and the last refresh, "Compter le stock" and "Signaler un écart" disabled with the reason beside them (T52). For the next handoff; In handoff 4's brief (part 6) |

## F31 — M11 / Référence fusionnée

| M11 / Référence fusionnée | `M11-reference-fusionnee` | A count or a discrepancy on a reference Studio merged meanwhile (spec §19) | | | requested 4 | New state, built from F36 and sheet 12's panel by `app/st1-stock-merged` (`src/pro/StockFlow.tsx` `successorOf`, `src/screens/Stock.tsx` `Refusal`): STATE_CONFLICT on a merged reference reads `getVariant` along its `merged_into` to the active one, then "Référence fusionnée", "L’équipe Mon Bro a fusionné cette référence avec <label>, où son stock a été reporté. Rien n’a été enregistré." and "Ouvrir la référence qui la remplace" (the list, then that reference's history), the save held; for an article the branch didn't stock yet, the same words without the stock clause; an archived one keeps "Cette référence n’est plus active dans le catalogue." (new copy). For the next handoff: the panel's action may belong in the dock as the next action (ux §02); In handoff 4's brief (part 6) |

## F32 — M11 / Comptage · état

| M11 / Comptage | `M11-comptage` | Count |  | `screens/M11-comptage.png`, F36 of handoff 1 | built | Handoff 1's D4: "Pool du Plan d'offre" is English; FQ30's default label applies; Built by `app/st1-pro-catalog-stock` from F36 (`src/screens/Stock.tsx` `StockCount`, `src/pro/StockFlow.tsx` `CountFlow`): "Stock enregistré" with the counts read afresh when the count opened ("Alloué au Plan d’offre", FQ30's default), "Quantité physiquement comptée", "Motif du comptage" (the movement's note), F36's line, the branch above "Enregistrer le comptage", sent with the line's version (0 for a new article; VERSION_CONFLICT shows the new counts with the number typed). Differences for the next handoff: a new article's "Nouvel article : aucun stock n’est encore enregistré dans cette boutique." and the refusals, built from components (new copy). `app/st2-stock-condition` (ADR-052): the article's card names its condition, "État · Neuf" or "État · D’occasion", and the count goes on that line alone (`condition` in the body); a condition the catalog no longer allows reads "Cet état n’est pas accepté pour ce produit. Le stock est conservé." (new copy); an article held in neither condition, which the catalog allows new and used, asks it first (`M11-comptage-etat`). `app/st2-stock-uncovered` (the api lane's slice 5 part 2): a number counted below what's reserved or pooled shows F38's "Vérification nécessaire" under the fields (reservations would lack their units), built from components |

## F33 — M11 / Stock · manquant

| M11 / Stock · manquant | `M11-stock-manquant` | Reserved units the branch no longer has (spec §9, physical exceptions) | | | requested 4 | New state, built from `StockList` by `app/st2-stock-uncovered` (the api lane's slice 5 part 2, `StockCounts.uncovered`): a line whose reservations hold units that a count or a discrepancy didn't find ends "· Manquant · 2", its free stock 0 (FQ34's default words, new copy). For the next handoff; In handoff 4's brief (part 6) |

## F34 — M11 / Historique · manquant

| M11 / Historique · manquant | `M11-historique-manquant` | The history of a line whose reservations hold units it no longer has (spec §9, physical exceptions) | | | requested 4 | New state, built from F37 by `app/st2-stock-uncovered` (`src/screens/Stock.tsx` `CountsCard`): "Manquant pour les réservations" and its units in the critical colour, between "Alloué au Plan d’offre" and "Stock libre", only while above zero; F38's "Vérification nécessaire" under the counts while any is missing; the écart that left them without units in the history. M06 / Composer's stock card (F22) gains the same row while a registration's line has some (FQ34's default words, new copy). For the next handoff; In handoff 4's brief (part 6) |

## F35 — M12 / Dossier et écart

| M12 / Dossier et écart | `M12-dossier-et-ecart` | A reservation a case holds, one whose line falls short, one cancelled, one handed over |  |  | requested 4 | New state, built from components by `app/st2-branch-reservations`: a reservation held by a support case reads «Un dossier d’assistance est ouvert : cette réservation ne peut pas être remise avant sa décision.» with no deadline (the case decides it; spec §14, §17); a stock exception «Écart de stock : le stock compté ne couvre pas cette réservation.» (spec §9; still collectable); «Annulées», «Retirées» and «Clôturées» sections, «Retirée» and «Clôturée» with no amount or link; `M12-dossier-et-ecart-bas` its end; `M12-dossier-ouvert-bas` and `M12-ecart-de-stock-bas` the held one and the short one each alone, at its foot, so the shots at 320 points and at 200 % show their words; for the next handoff; In handoff 4's brief (part 6) |

## F36 — M12 / Hors ligne

| M12 / Hors ligne | `M12-hors-ligne` | The list offline, read from the copy kept on the phone (T52) |  |  | requested 4 | New state, built from components by `app/st2-branch-reservations`: F20's panel («Hors connexion», the time of the list's last refresh, «Réessayer») over the cards as kept; a copy kept empty says «Aucune réservation pour cette boutique.»; for the next handoff; In handoff 4's brief (part 6) |

## F37 — M12 / Échec

| M12 / Échec | `M12-echec` | Nothing kept and the read failed |  |  | requested 4 | New state, built from components by `app/st2-branch-reservations`: «Impossible de charger les réservations», «Vous pouvez réessayer.» (offline: «Vérifiez votre connexion puis réessayez.») and «Réessayer»; for the next handoff; In handoff 4's brief (part 6) |

## F38 — M12 / Introuvable

| M12 / Introuvable | `M12-introuvable` | A link to a reservation the list doesn't hold |  |  | requested 4 | New state, built from components by `app/st2-branch-reservations`: «Réservations de la boutique», «Réservation introuvable», «Cette réservation n’est plus dans la liste de la boutique.» and «Revenir aux réservations»; for the next handoff; In handoff 4's brief (part 6) |

## F39 — M17 / Comptoir

| M17 / Comptoir | `M17-comptoir` | Find the branch's order by its reference |  |  | requested 4 | New state, built from components by `app/st2-counter` (`app/pro/ventes/comptoir.tsx`, `src/screens/Counter.tsx` `CounterSearch`; spec §14's lookup without the secret): «Rechercher une réservation de cette boutique», «Référence de la réservation» (typed in any case, its dash optional), «Rechercher»; one found shows its M16 card, none «Aucune réservation de cette boutique avec cette référence.»; for the next handoff; In handoff 4's brief (part 6) |

## F40 — M17 / Retrait / Remise confirmée

| M17 / Retrait / Remise confirmée | `M17-retrait-remise-confirmee` | The handover answered |  |  | requested 4 | New state, built from F35's receipt by `app/st2-counter` (`src/screens/Counter.tsx` `HandoverReceipt`): the answer's receipt under «Remise confirmée», the code gone from the page (T13), the dock «Revenir aux ventes»; for the next handoff; In handoff 4's brief (part 6) |

## F41 — M17 / Retrait / Montant modifié

| M17 / Retrait / Montant modifié | `M17-retrait-montant-modifie` | BALANCE_CHANGED |  |  | requested 4 | New state, built from components by `app/st2-counter`: BALANCE_CHANGED, or a read since at another amount than the one ticked: the purchase as read, the tick cleared, the notice «Le montant à encaisser a changé. Vérifiez-le avec le client avant de confirmer.»; for the next handoff; In handoff 4's brief (part 6) |

## F42 — M17 / Retrait / Remise suspendue

| M17 / Retrait / Remise suspendue | `M17-retrait-remise-suspendue` | A case holds it (on hold, or PURCHASE_ON_HOLD) |  |  | requested 4 | New state, built from components by `app/st2-counter` (`src/screens/Counter.tsx` `HandoverSuspended`): «Remise suspendue», the order's card and M12's words for a held reservation, nothing to confirm (spec §14, §17); for the next handoff; In handoff 4's brief (part 6) |

## F43 — M17 / Retrait / Trop d’essais

| M17 / Retrait / Trop d’essais | `M17-retrait-trop-d-essais` | RATE_LIMITED |  |  | requested 4 | New state, built from components by `app/st2-counter`: «Trop d’essais pour cette remise. Réessayez dans …» with the wait the server gave (or «plus tard»), the code forgotten, the tick and the receipt number kept; the same code typed again goes under the same key (T54); for the next handoff; In handoff 4's brief (part 6) |

## F44 — M17 / Retrait / Introuvable

| M17 / Retrait / Introuvable | `M17-retrait-introuvable` | Another branch's purchase, or gone (NOT_FOUND) |  |  | requested 4 | New state, built from components by `app/st2-counter` (`src/screens/Counter.tsx` `HandoverMissing`): «Réservation introuvable», «Cette réservation n’existe pas pour cette boutique.» and «Revenir aux ventes», nothing of the purchase shown (T7); for the next handoff; In handoff 4's brief (part 6) |

## F45 — M20 / Aucune entreprise

| M20 / Aucune entreprise | `M20-aucune-entreprise` | First-use empty, no business (handoff 2's D3) | | | requested 4 | New state, built from F18 of handoff 2 by `app/st1-pro-setup`: "Aucune entreprise" in the header, "Aucune entreprise créée", "Commencer l’inscription" to M01 / Entreprise (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F46 — M20 / Entreprise sur ce téléphone

| M20 / Entreprise sur ce téléphone | `M20-entreprise-sur-ce-telephone` | Step 1 kept on this phone, no merchant yet | | | requested 4 | New state, built from F18 of handoff 2 by `app/st1-pro-setup`: the business kept from step 1, "Reprendre l’inscription" to M01 / Première boutique (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F47 — M20 / Fiche hors connexion

| M20 / Fiche hors connexion | `M20-fiche-hors-connexion` | Offline with the last refresh (spec §22) | | | requested 4 | New state, built from F40 and handoff 1's F20 by `app/st1-pro-storefront`: the fiche as last read with "Hors connexion" and the time of that answer, "Enregistrer la fiche" held with the reason beside it (T52). For the next handoff; In handoff 4's brief (part 6) |

## F48 — M20 / Aperçu restreint

| M20 / Aperçu restreint | `M20-apercu-restreint` | Preview of a restricted branch | | | requested 4 | New state, built from F42 by `app/st1-pro-storefront`: the standing card with FQ42's default for a restricted branch ("Boutique vérifiée", "Certaines activités de la boutique sont restreintes par l’équipe Mon Bro.") and the badge "Aperçu · fiche publiée" (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F49 — M20 / Ajouter une boutique

| M20 / Ajouter une boutique | `M20-ajouter-une-boutique` | Add a branch | | `screens/M01-premiere-boutique.png`, F22 of handoff 1 | requested 4 | New state, built from F22 by `app/st1-pro-storefront` (`src/screens/Register.tsx` `BranchStep` with `further`, `src/pro/RegisterFlow.tsx` `AddBranchFlow`): the owner's form for a further branch of the business: "Nom commercial" (F40's label, starting from the business's name), the zone, the address, the hours and the photo, "Ajouter une boutique" in the header and one button "Ajouter la boutique" (`createBranch` under one key; new copy); then Boutique opens on the new branch. Entered from Boutique's "Ajouter une boutique" (owner only). For the next handoff; In handoff 4's brief (part 6) |

## F50 — M20 / Invitation en attente

| M20 / Invitation en attente | `M20-invitation-en-attente` | An invitation waiting for someone with no business (spec §18) | | | requested 4 | New state, built from F18 of handoff 2 and F12's action cards by `app/st1-pro-staff`: above "Aucune entreprise créée", a card "Une boutique vous invite · Maison Awa · Gounghin" for each invitation, opening M21 / Invitation reçue; the registration stays offered (no decline operation, FQ43). The same card shows beside Rôle actif and M02 for someone already in Espace Pro. For the next handoff; In handoff 4's brief (part 6) |

## F51 — M21 / Équipe

| M21 / Équipe | `M21-equipe` | The team with members (spec §18) | | | requested 4 | New state, built from F19 by `app/st1-pro-staff`: after the owner's card, a card for each grant at the active branch that is active or invited (the server's order), with the name or the number's last two digits, the role, and "Invitation en attente" for one not yet accepted (new copy); a card opens M21 / Droits par boutique. Revoked and expired grants stay out of the team. For the next handoff; In handoff 4's brief (part 6) |

## F52 — M21 / Invitation enregistrée

| M21 / Invitation enregistrée | `M21-invitation-enregistree` | After an invitation (spec §18) | | | requested 4 | New state, built from F43 and handoff 1's F26 by `app/st1-pro-staff`: "Invitation enregistrée", "Elle attend dans Espace Pro la personne qui se connecte avec le numéro +226 •• •• •• 27. Aucun message n’est envoyé à ce numéro." (the contract's `inviteStaff` sends none), Rôle and Boutique, "Revenir à l’équipe" (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F53 — M21 / Retirer l’accès

| M21 / Retirer l’accès | `M21-retirer-l-acces` | The question before a revocation (spec §18) | | | requested 4 | New state, built from F44 and F45 by `app/st1-pro-staff`: "Retirer l’accès de Salif ?", "Salif ne pourra plus agir pour Maison Awa à Gounghin.", F45's notice, "Retirer l’accès" and "Annuler" (new copy). For the next handoff; In handoff 4's brief (part 6) |

## F54 — M21 / Droits · accès retiré

| M21 / Droits · accès retiré | `M21-droits-acces-retire` | A member's rights once the grant ended (spec §18) | | | requested 4 | New state, built from F44 and F45 by `app/st1-pro-staff` after its review: F44 for a revoked grant (a link, or the team read after the revocation) shows "Accès retiré" with "Retrait · <date>" in place of the rights; an expired one "Accès expiré" with "Fin · <date>", and an invitation never accepted "Invitation retirée" (new copy). No rights listed, no revoke. For the next handoff; In handoff 4's brief (part 6) |

## F55 — M21 / Invitation retirée

| M21 / Invitation retirée | `M21-invitation-retiree` | F45 for an invitation never accepted (spec §18) | | | requested 4 | New state, built from F45 by `app/st1-pro-staff` after its review: "Invitation retirée", "Invitation de +226 •• •• •• 05 retirée", "+226 •• •• •• 05 ne peut plus l’accepter pour Maison Awa à Gounghin.", the time, no history notice (the person never had access); its question is "Retirer l’invitation de … ?" and F44's button "Retirer cette invitation" (new copy). For the next handoff; In handoff 4's brief (part 6) |
