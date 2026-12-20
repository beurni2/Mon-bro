# F01 S02 / Proposition / échanges

| S02 / Proposition / échanges | `S02-proposition-echanges` | A proposal the shop corrected after Studio's question: the description now and as sent, the exchanges, the group | | | requested 4 | Slice 4a, the web lane's `web/st2-studio-submissions` (`catalogue/[id]/flow.tsx` `ProductCard`, `ShopExchanges`, `GroupCard`; `catalogue/exchanges.tsx`; snapshot `S02-proposition-v2`): each request with what the shop read, Studio's own note ("Note interne · jamais lue par la boutique"), the operator by name and the time; each answer with its message and its corrected description in one line; "Dossiers regroupés" linking each other waiting submission (a buyer's by its suggestion's id alone, T13). In the plan's handoff block (`docs/plans/stage-2-web.md` slice 4); In handoff 4's brief (part 7) |

# F02 S02 / Proposition / sans consentement

| S02 / Proposition / sans consentement | `S02-proposition-sans-consentement` | A proposal sent without the shop's consent to its registration | | | requested 4 | Slice 4a (`flow.tsx` `ConsentCard`; snapshot `S02-proposition-en-attente-de-la-boutique`): "Aucun consentement : la boutique choisira dans Mes produits." under "Consentement", in place of F30's consent line. In the plan's handoff block; In handoff 4's brief (part 7) |

# F03 S02 / Proposition / en attente de la boutique

| S02 / Proposition / sans consentement | `S02-proposition-sans-consentement` | A proposal sent without the shop's consent to its registration | | | requested 4 | Slice 4a (`flow.tsx` `ConsentCard`; snapshot `S02-proposition-en-attente-de-la-boutique`): "Aucun consentement : la boutique choisira dans Mes produits." under "Consentement", in place of F30's consent line. In the plan's handoff block; In handoff 4's brief (part 7) |

# F04 S02 / Proposition retirée

| S02 / Proposition retirée | `S02-proposition-retiree` | Withdrawn by the shop | | | requested 4 | Slice 4a (`flow.tsx` `ProposalView`; snapshot `S02-proposition-retiree`): "Retirée par la boutique : aucune décision n’est possible.", the exchanges kept. In the plan's handoff block; In handoff 4's brief (part 7) |

# F05 S02 / Proposition approuvée / non inscrite

| S02 / Proposition approuvée / non inscrite | `S02-proposition-non-inscrite` | Decided: as described or not, and the registration the API answered | | | requested 4 | Slice 4a (`flow.tsx` `DecisionCard`, `src/submissions.ts` `registrationWords`; snapshots `S02-proposition-inscrite`, `S02-proposition-non-inscrite`): "Tel que décrit" yes or no (FQ79) and the registration exactly as the API answered it, "Inscription créée à la boutique" or "Aucune inscription" with its reason in words (cat §6.2), never assumed. In the plan's handoff block; In handoff 4's brief (part 7) |

# F06 S02 / Proposition / sans version

| S02 / Proposition | `S02-proposition` | A shop's proposed product: accept, match or reject | | `screens/S02-proposition.png`, F30 of handoff 3's part 3; handoff 2's F33 stays in `claude-design/handoff-2/` | built | Stage 1, the web lane's `web/st1-studio-catalog` (`catalogue/[id]/page.tsx`, `flow.tsx` `ProposalView`; snapshots `S02-proposition`, `S02-proposition-photos`, `S02-proposition-refusee`): the product as the shop described it, the shop's note, its photos, the catalog's close references (`possible_duplicates`) with "Chercher une référence existante", and the three decisions. Differences: the product card adds Catégorie (named from `listCategories`), Marque or Qualité, the specs and Reçue; photos open in a new window as links (Studio loads images only from itself, `img-src 'self'`), or show the labelled missing-photo state (FQ19); a decided proposal shows its decision (reference, when, by whom, its reason or note) and no decisions, and no "Comparer au catalogue" card since `web/st1-catalog-dev` (the API lists no close reference once a proposal is decided, so the card would say none was found). An id Studio can't read, or one the API doesn't show, is "Proposition introuvable" (T7). The 390, 320 and 200 % layouts are built from the components; Stage 2: redrawn for catalog v2 (cat §6; FQ54, FQ55), the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 4; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6); F30 of handoff 3's part 3 received, for the web lane to rebuild from; slice 4a (`web/st2-studio-submissions`; snapshot `S02-proposition-v2`): the read built from F30, "Examiner la proposition" with "<id> · <shop> · <state>" (the shop as in the queue: the branch and its zone, after the merchant when the branch is named otherwise), "Description de la boutique" (the product as the shop's latest answer corrected it: Référence fabricant, the barcode, the attributes by their labels, État vendu, and "Telle qu’envoyée" with the original), "Photo de référence · preuve privée" with "Accès limité au dossier" (links to short-lived addresses, never an image of the catalog, T71), the consent as a statement Studio can't change, under "Consentement", "Références proches" (by label: the match chooses among them), and, beyond F30, "Échanges avec la boutique" and "Dossiers regroupés" (built from components, in the plan's handoff block). F30's "Poursuivre la revue" comes with slice 4b; until then Stage 1's decisions, its accept offered only for a proposal Stage 1's accept takes (FQ79). Stays `received 3` until 4b builds the actions; slice 4b, the web lane's `web/st2-studio-submission-decisions` (`catalogue/[id]/flow.tsx` `ReviewCard`; snapshots `S02-proposition-v2`, `S02-proposition-sans-version`): F30's "Poursuivre la revue" with its four actions through `decideCatalogSubmission`, "Préparer une nouvelle variante", "Rattacher à une entrée", "Demander des informations" and "Refuser avec un motif", each opening its own form at the proposal's version (If-Match, T54); Stage 1's decisions are gone. Differences: F30's "Motif" and "Annuler" are each form's ("Revenir à la proposition"), not the card's; F30's "Ben · Administration · prise d’effet à la confirmation" left out, the access card naming the role; a proposal read without its version offers no action (row S02 / Proposition / sans version) |

# F07 S02 / Approbation

| S02 / Approbation | `S02-approbation` | Approve as a new variant: the published variant prepared for the proposal, chosen and confirmed (cat §6.1) | | | requested 4 | Slice 4b, the web lane's `web/st2-studio-submission-decisions` (`flow.tsx` `VariantView`; snapshots `S02-approbation`, `S02-decision-enregistree`): from F30's "Préparer une nouvelle variante": "Approuver comme nouvelle variante", "Préparer la variante" (create and publish it in the catalog's editor, opened in a new window; the shop's reference photo never becomes its image, T71), "Variante préparée pour cette proposition" found among published variants, "Même identité et même état que la proposition" (FQ79), "Note d’approbation" with "Motif", the consent line, "Confirmer l’approbation". For the next handoff; slice 4c, the web lane's `web/st2-studio-proposal-editor` (`flow.tsx` `VariantView`; snapshots `S02-approbation-preparee`, `S02-approbation-non-publiee`): "Préparer la variante dans l’éditeur" opens the catalog's new variant in the same window, prefilled from the proposal (row S02 / Nouvelle variante / Proposition), and the editor comes back with the variant chosen (row S02 / Approbation / variante préparée); In handoff 4's brief (part 7) |

# F08 S02 / Approbation / variante préparée

| S02 / Approbation | `S02-approbation` | Approve as a new variant: the published variant prepared for the proposal, chosen and confirmed (cat §6.1) | | | requested 4 | Slice 4b, the web lane's `web/st2-studio-submission-decisions` (`flow.tsx` `VariantView`; snapshots `S02-approbation`, `S02-decision-enregistree`): from F30's "Préparer une nouvelle variante": "Approuver comme nouvelle variante", "Préparer la variante" (create and publish it in the catalog's editor, opened in a new window; the shop's reference photo never becomes its image, T71), "Variante préparée pour cette proposition" found among published variants, "Même identité et même état que la proposition" (FQ79), "Note d’approbation" with "Motif", the consent line, "Confirmer l’approbation". For the next handoff; slice 4c, the web lane's `web/st2-studio-proposal-editor` (`flow.tsx` `VariantView`; snapshots `S02-approbation-preparee`, `S02-approbation-non-publiee`): "Préparer la variante dans l’éditeur" opens the catalog's new variant in the same window, prefilled from the proposal (row S02 / Nouvelle variante / Proposition), and the editor comes back with the variant chosen (row S02 / Approbation / variante préparée); In handoff 4's brief (part 7) |

# F09 S02 / Demande envoyée

| S02 / Demande envoyée | `S02-demande-envoyee` | Information requested: the message the shop reads and Studio's note, recorded | | | requested 4 | Slice 4b, the web lane's `web/st2-studio-submission-decisions` (`flow.tsx` `RecordedView`; snapshot `S02-demande-envoyee`): F31's layout for `request_information`: "Demande de précision envoyée", "La boutique lit votre message dans le suivi de sa proposition et peut y répondre.", the message the shop reads, the note kept for the record, the operator and the time from the request's exchange. For the next handoff; In handoff 4's brief (part 7) |

# F10 S02 / Version modifiée

| S02 / Version modifiée | `S02-version-modifiee` | A decision on a proposal the shop answered or corrected since it was read | | | requested 4 | Slice 4b, the web lane's `web/st2-studio-submission-decisions` (`steps.ts` `decide`, `flow.tsx` `ProblemPanel`; snapshot `S02-version-modifiee`): after `VERSION_CONFLICT` on a proposal still waiting, "Décision non enregistrée", the proposal read again, what was typed kept, "Même identité et même état que la proposition" unticked and said so (it was ticked against the earlier description, FQ79), and the decision sent again only when confirmed, at the new version; a page read again to a new version for another reason says the same before sending anything. For the next handoff; In handoff 4's brief (part 7) |

# F11 S02 / Variante refusée

| S02 / Variante refusée | `S02-variante-refusee` | The variant chosen isn't one the API takes (no longer published, archived or merged) | | | requested 4 | Slice 4b, the web lane's `web/st2-studio-submission-decisions` (`steps.ts` `decide`, `flow.tsx` `VariantView`; snapshot `S02-variante-refusee`): after `INVALID_REQUEST` naming `entry_id`, said under the choice with F49's critical edge, the variant dropped and kept out of the choices, close references included, while the form stays, the rest of the form kept, nothing recorded. For the next handoff; In handoff 4's brief (part 7) |

# F12 S02 / Nouvelle variante / Famille

| S02 / Nouvelle variante / Famille | `S02-nouvelle-variante-famille` | The family a proposal's new variant goes in, among its category's families (cat §2.1, §6.1) | | | requested 4 | Slice 4c, the web lane's `web/st2-studio-proposal-editor` (`catalogue/produits/nouvelle-variante/page.tsx`, `proposal.tsx` `FamilyChoice`; snapshot `S02-nouvelle-variante-famille`): from "Préparer la variante dans l’éditeur", `?proposition=` without `?famille=`: "Choisir la famille de la variante", "Pour la proposition <id> · <shop>", "Description de la boutique" read, "Familles de la catégorie <category>" (`listStudioCatalog` `kind=family&category_id=`, drafts included, archived left out), each with its id, "publiée" or "brouillon", the values its variants state, "La proposition indique …" when the proposal states one otherwise, and "Ajouter la variante à cette famille"; "Chercher une famille de cette catégorie" (`?q=`, the proposal kept), "D’autres familles existent dans cette catégorie : cherchez-la par son nom." when the first page has more; "Aucune famille de cette catégorie ne peut recevoir de variante : créez-en une." or none found for the words; the category by its id with a notice when the categories can't be read; "Créer une famille dans cette catégorie" (S02 / Nouvelle famille with the category and the proposal, `familyForProposal`, whose draft offers "Ajouter la variante de la proposition"). A proposal missing is "Proposition introuvable" (T7), one no longer waiting "Aucune variante à préparer" with its state. In the plan's handoff block (`docs/plans/stage-2-web.md` slice 4); In handoff 4's brief (part 7) |

# F13 S02 / Nouvelle variante / Proposition

| S02 / Nouvelle variante / Proposition | `S02-nouvelle-variante-proposition` | A new variant prefilled from a shop's proposal, the shop's description beside it (cat §6.1; T71) | | | requested 4 | Slice 4c, the web lane's `web/st2-studio-proposal-editor` (`nouvelle-variante/page.tsx`, `proposal.tsx` `ShopDescription`, `src/entry-form.ts` `proposalValues`, `creation-flow.tsx`; snapshots `S02-nouvelle-variante-proposition`, `S02-nouvelle-variante-proposition-autre-famille`): S02 / Nouvelle variante with "Prérempli à partir de la proposition <id> : vérifiez chaque champ avant de créer le brouillon.": the title, brand, model, grade, pack and the attributes the category's published schema has, from the proposal as it stands now, the family's values read and kept, the condition allowed as the condition sold (new when none), exact when a brand or model is named; no alias and no image. Beside it "Description de la boutique", "Non repris dans le formulaire" (the shop's barcode, "à vérifier avant de le saisir" in "Code-barres vérifié", cat §3.3; attributes the schema lacks; Stage 1's specs), what the family states otherwise, a family of another category said beside the form, "Choisir une autre famille" and "La photo de référence de la boutique ne devient jamais l’image de la variante…" (T71). "Annuler" goes back to the proposal. In the plan's handoff block; In handoff 4's brief (part 7) |

# F14 S02 / Variante / Proposition

| S02 / Variante / Proposition | `S02-variante-proposition` | The draft or family made for a proposal, with the way back to it | | | requested 4 | Slice 4c, the web lane's `web/st2-studio-proposal-editor` (`catalogue/produits/[id]/flow.tsx` `ProposalCard`, `creation-actions.ts`; snapshot `S02-variante-proposition`): the entry opened with `?proposition=` kept in its address, a card "Proposition d’une boutique" beside the editor and its publication view: for a variant, "Pour la proposition <id> : publiez cette variante, et sa famille d’abord si elle est encore un brouillon, puis revenez à la proposition pour l’approuver avec elle." and "Revenir à la proposition" (`/catalogue/<id>?approuver=<variant>`); for a family, "Ajouter la variante de la proposition" (none once archived) and "Revenir à la proposition". In the plan's handoff block; In handoff 4's brief (part 7) |

# F15 S02 / Suggestion

| S02 / Suggestion | `S02-suggestion` | A buyer's suggested product, by its id alone (cat §6.3; FQ55; T13) | | | requested 4 | Slice 4a (`catalogue/suggestions/[id]/page.tsx`; snapshots `S02-suggestion`, `S02-suggestion-corrigee`): "Examiner la suggestion", "Description de l’acheteur" (its name, category, brand, attributes and "Précisions" as the buyer wrote them, FQ80; "Telle qu’envoyée" when corrected), "L’acheteur n’est jamais nommé…", "Échanges avec l’acheteur", "Dossiers regroupés"; since slice 4d (`flow.tsx` `SuggestionFlow`, `ReviewCard`), F30's "Poursuivre la revue" for an administrator while it waits for Studio ("Résoudre vers une entrée publiée", "Demander des informations", "Refuser avec un motif"), and the suggestion reaches the browser picked field by field (`src/suggestion-pick.ts`). In the plan's handoff block; In handoff 4's brief (part 7) |

# F16 S02 / Suggestion résolue

| S02 / Suggestion résolue | `S02-suggestion-resolue` | A buyer's suggestion resolved to a published entry, or rejected with the reason the buyer reads | | | requested 4 | Slice 4a (`catalogue/suggestions/[id]/page.tsx`; snapshot `S02-suggestion-resolue`): the entry it resolved to, linking its editor, who and when, and "L’acheteur vérifie l’entrée avant de publier sa demande. Rien n’est envoyé aux boutiques."; rejected, "Motif transmis à l’acheteur" (snapshot `S02-suggestion-refusee`); since slice 4d, "Cette suggestion est déjà décidée : aucune autre décision n’est possible." under "Poursuivre la revue". In the plan's handoff block; In handoff 4's brief (part 7) |

# F17 S02 / Suggestion / Résolution

| S02 / Suggestion / Résolution | `S02-suggestion-resolution` | A buyer's suggestion resolved to a published family or variant (cat §6.3) | | | requested 4 | Slice 4d, the web lane's `web/st2-studio-suggestion-decisions` (`catalogue/suggestions/[id]/flow.tsx` `ResolveView`; snapshot `S02-suggestion-resolution`, and `S02-suggestion-entree-refusee` for an entry the API won't take): F32's layout: "Résoudre la suggestion", "Description de l’acheteur", "Entrée à retenir" with "Chercher une entrée publiée" and the published families and variants found, each with its kind, line, stable id and published version; "Note de résolution" with "Motif", "L’acheteur vérifie l’entrée avant de publier sa demande. Rien n’est envoyé aux boutiques.", "État après confirmation · Résolue", "Confirmer la résolution". In the plan's handoff block; In handoff 4's brief (part 7) |

# F18 S02 / Suggestion / Précision

| S02 / Suggestion / Précision | `S02-suggestion-precision` | Information requested from a buyer about their suggestion | | | requested 4 | Slice 4d (`flow.tsx` `AskView`; snapshot `S02-suggestion-precision`): F28 for a buyer: "Suggestion en attente de réponse" (Source · Acheteur, État après envoi · Informations demandées), "Message adressé à l’acheteur" ("Mon Bro tutoie les acheteurs."), Studio's optional note, "Envoyer la demande de précision". In the plan's handoff block; In handoff 4's brief (part 7) |

# F19 S02 / Suggestion / Refus

| S02 / Suggestion / Refus | `S02-suggestion-refus` | A buyer's suggestion rejected with the reason the buyer reads | | | requested 4 | Slice 4d (`flow.tsx` `RejectView`; snapshot `S02-suggestion-refus`): handoff 2's F34 for a buyer: "Refuser la suggestion", "L’acheteur recevra ce motif", "Motif visible par l’acheteur", "Confirmer le refus". In the plan's handoff block; In handoff 4's brief (part 7) |

# F20 S02 / Suggestion / Décision enregistrée

| S02 / Suggestion / Décision enregistrée | `S02-suggestion-decision-enregistree` | A decision on a buyer's suggestion, as the API recorded it | | | requested 4 | Slice 4d (`flow.tsx` `RecordedView`; snapshots `S02-suggestion-decision-enregistree`, `S02-suggestion-demande-envoyee`, `S02-suggestion-refus-enregistre`): F31 with its "Suggestion acheteur · <id>" card: "Suggestion résolue" (the entry's title, kind and id; "L’acheteur doit vérifier l’identité résolue puis publier lui-même. Son brouillon reste privé. Rien n’est envoyé aux boutiques."; "Ouvrir l’entrée"), "Demande de précision envoyée" (the message and the note), "Suggestion refusée" (the reason), then "Action enregistrée". In the plan's handoff block; In handoff 4's brief (part 7) |

# F21 S02 / Suggestion modifiée

| S02 / Suggestion modifiée | `S02-suggestion-modifiee` | A decision on a suggestion the buyer answered since it was read | | | requested 4 | Slice 4d (`steps.ts` `decide`, `flow.tsx` `ProblemPanel`; snapshot `S02-suggestion-modifiee`): "Décision non enregistrée", "La suggestion a changé depuis votre lecture : l’acheteur a répondu ou l’a corrigée…", what was typed kept, sent again only when confirmed at the new version; when Studio asked the buyer meanwhile, "Suggestion modifiée" with the exchanges. In the plan's handoff block; In handoff 4's brief (part 7) |

# F22 S02 / Suggestion déjà décidée

| S02 / Suggestion déjà décidée | `S02-suggestion-deja-decidee` | A decision on a suggestion decided meanwhile (F33) | | | requested 4 | Slice 4d (`flow.tsx` `ConflictView`; snapshot `S02-suggestion-deja-decidee`): F33 for a suggestion: "Une décision existe déjà", "La suggestion a été rechargée…", "Décision enregistrée en premier" (Résultat, Entrée retenue, Décidée, Par), "Votre note conservée", "Recharger la suggestion". In the plan's handoff block; In handoff 4's brief (part 7) |

# F23 S02 / Nouvelle famille

| S02 / Nouvelle famille | `S02-nouvelle-famille` | A new family: its category chosen, then its fields from that category's published schema (cat §2.1) | | | requested 4 | Stage 2, slice 2b, the web lane's `web/st2-studio-catalog-editor` (`apps/studio/app/(studio)/catalogue/produits/nouvelle-famille/page.tsx`, `creation-flow.tsx` `CreationFlow`; snapshots `S02-nouvelle-famille-categorie`, `S02-nouvelle-famille`): from the catalog's "Créer une famille" (an administrator's) or a family's "Créer une autre entrée" (`?categorie=`): "Choisir la catégorie", then F17's fields with nothing fixed, "Créer le brouillon" (createCatalogFamily under one Idempotency-Key, kept while the form is the same) and "Annuler"; the new draft opens with "Brouillon créé". For the next handoff; In handoff 4's brief (part 7) |

# F24 S02 / Nouvelle variante

| S02 / Nouvelle variante | `S02-nouvelle-variante` | A new variant in its family, exact or generic, stating the family's values (cat §2.2; FQ53) | | | requested 4 | Stage 2, slice 2b (`nouvelle-variante/page.tsx`, `creation-flow.tsx`; snapshots `S02-nouvelle-variante`, `S02-creation-sans-reponse`): from F17's "Ajouter une variante" or F18's "Créer une autre entrée" (`?famille=`): "Variante exacte : une marque et une référence fabricant" or "Variante générique : sans marque ni référence", F18's fields, the family's values read and sent as the family states them; a creation with no answer says the entry may have been created and sends only the same form again under the same key; a form changed while in doubt sends nothing and says to look in the catalog first. For the next handoff; slice 4c, the web lane's `web/st2-studio-proposal-editor`: with `?proposition=`, the form starts from a shop's proposal (rows S02 / Nouvelle variante / Famille and S02 / Nouvelle variante / Proposition); In handoff 4's brief (part 7) |

# F25 S02 / Brouillon enregistré

| S02 / Brouillon enregistré | `S02-brouillon-enregistre` | A change saved as the entry's draft | | | requested 4 | Stage 2, slice 2b (`flow.tsx` `SaveOutcome`; snapshots `S02-brouillon-enregistre`, `S02-enregistrement-sans-reponse`): "Brouillon enregistré" over F18, the form starting again from the version saved, "Vérifier avant publication" offered again; a save with no answer says the draft may have been saved, and its retry reads the entry first. For the next handoff; In handoff 4's brief (part 7) |

# F26 S02 / Champ refusé

| S02 / Champ refusé | `S02-champ-refuse` | An editor's field refused, by Studio or by the API | | | requested 4 | Stage 2, slice 2b (`entry-fields.tsx` `invalidText`; snapshot `S02-champ-refuse`): "Brouillon non enregistré" or "Brouillon non créé" with "Corrigez les champs signalés", each field's refusal under it with F49's critical edge, what was typed kept; a field changed since no longer says it. For the next handoff; In handoff 4's brief (part 7) |

# F27 S02 / Modifiée entre-temps

| S02 / Modifiée entre-temps | `S02-modifiee-entre-temps` | An entry saved by someone else since the editor read it | | | requested 4 | Stage 2, slice 2b (`flow.tsx` `SaveOutcome`, `src/entry-form.ts` `rebase`; snapshot `S02-modifiee-entre-temps`): nothing sent, "Entrée modifiée entre-temps", the entry read again with only the fields the operator changed laid over it, never an old value of another field; a field someone else changed too keeps the operator's value and says "Enregistré entre-temps : …" under it (snapshot `S02-modifiee-entre-temps-meme-champ`); a change the published version now fixes is dropped, and said. For the next handoff; In handoff 4's brief (part 7) |

# F28 S02 / Publication / déjà au catalogue

| S02 / Publication / déjà au catalogue | `S02-publication-deja-au-catalogue` | A publication the catalog refuses: an entry already holds the draft's name, label or identity, which naming it different doesn't resolve (cat §3.2; FQ78) | | None | requested 4 | Stage 2, the web lane's slice 2d (`web/st2-studio-publish-dev`; `catalogue/produits/[id]/flow.tsx` `ChecksView`, `DuplicateCard`, `FixCard`; `src/entries.ts` `duplicatesStop`): F19 with the held entry's card ("Déjà au catalogue", its title and id, "Ouvrir la référence", what to do) beside any probable duplicate's, the card "Nom ou identité déjà au catalogue", and "Publier" disabled; read from `CatalogPublishDuplicate.nameable` false. For the next handoff; In handoff 4's brief (part 7) |

# F29 S02 / Publication / nom refusé

| S02 / Publication / nom refusé | `S02-publication-nom-refuse` | The duplicates check failed for a cause no listed entry explains: a title with nothing to fold, an identity too long to keep, a name held by a product outside the catalog; or more than 20 probable duplicates | | None | requested 4 | Stage 2, the web lane's slice 2d (`web/st2-studio-publish-dev`; `flow.tsx` `FixCard`): F19 with the card "Nom ou identité refusés" (or "Trop de doublons probables" past 20, not snapshotted) and "Publier" disabled, when the check fails with no entry listed, or the API refuses it at publication with each probable duplicate named and the checks read again list no new one. For the next handoff; In handoff 4's brief (part 7) |

# F30 S02 / Vérifications changées

| S02 / Vérifications changées | `S02-verifications-changees` | A publication refused because the preview no longer holds: a named duplicate isn't a probable one now, or the draft isn't the one previewed; nothing published | | None | requested 4 | Stage 2, the web lane's slice 2d (`web/st2-studio-publish-dev`; `catalogue/produits/[id]/steps.ts` `publish`, `readAgain`): "Publication non enregistrée" with "Les vérifications ont changé depuis l’aperçu : rien n’a été publié." over the checks read again (F19 when the duplicate named is held now, as snapshotted; F20 otherwise, the duplicates still listed ticked for the same draft), the note kept; checks that can't be read again show the entry read again, saying so. For the next handoff; In handoff 4's brief (part 7) |

# F31 S02 / Archivage périmé

| S02 / Archivage périmé | `S02-archivage-perime` | A preview of archiving that expired or whose counts changed: nothing archived, preview again with the reason kept (cat §2.3; T1) | | None | requested 4 | Stage 2, the web lane's slice 2b′ (`web/st2-studio-catalog-archive`, on the mock; `archiver/flow.tsx` `StaleView`): F22's card with its counts, S02 / Fusion périmée's out-of-date card ("L'aperçu n'est plus valable", "Rien n'a été archivé." or, after an archive with no answer, that it may have been made), "Prévisualiser à nouveau"; also the countdown run out in the page; In handoff 4's brief (part 7) |

# F32 S02 / Entrée archivée

| S02 / Entrée archivée | `S02-entree-archivee` | The archive made: when, by whom, its reason, and what it keeps (cat §2.3, §11.1; T72) | | None | requested 4 | Stage 2, the web lane's slice 2b′ (`web/st2-studio-catalog-archive`, on the mock; `archiver/flow.tsx` `ArchivedView`): "Entrée archivée", the time and operator, the confirmed card with the entry's title, what stops, "Motif · …", the note that nothing agreed is rewritten, "Revenir à l'entrée" and "Revenir au catalogue"; In handoff 4's brief (part 7) |

# F33 S02 / Archivage sans réponse

| S02 / Archivage sans réponse | `S02-archivage-sans-reponse` | An archive that got no answer: it may have been made, and a retry with nothing changed sends the same key (T54) | | None | requested 4 | Stage 2, the web lane's slice 2b′ (`web/st2-studio-catalog-archive`, on the mock; `archiver/flow.tsx` `ProblemPanel`): "Réponse non reçue" in F22's decision card, the reason kept; while that attempt is in doubt, a later refusal or a send without a reason still says the entry may have been archived; In handoff 4's brief (part 7) |

# F34 S02 / Archivage aperçu indisponible

| S02 / Archivage aperçu indisponible | `S02-archivage-apercu-indisponible` | The page's own preview got no answer or was refused: nothing previewed, preview again (cat §2.3) | | None | requested 4 | Stage 2, the web lane's slice 2b′ (`web/st2-studio-catalog-archive`, on the mock; `archiver/flow.tsx` `StartView`): F22's card without counts, "Aperçu indisponible" with what failed, "Prévisualiser à nouveau" and "Annuler"; In handoff 4's brief (part 7) |

# F35 S02 / Archivage impossible

| S02 / Archivage impossible | `S02-archivage-impossible` | An entry archived meanwhile or never published: no archive from here (cat §2.3) | | None | requested 4 | Stage 2, the web lane's slice 2b′ (`web/st2-studio-catalog-archive`, on the mock; `archiver/flow.tsx` `DecidedView`, `archiver/page.tsx`): "Archivage impossible" after the API's STATE_CONFLICT; "Entrée déjà archivée" and "Entrée jamais publiée" when the page reads the entry so (snapshots `S02-archivage-deja-archivee`, `S02-archivage-jamais-publiee`); In handoff 4's brief (part 7) |

# F36 S02 / Brouillon du schéma

| S02 / Brouillon du schéma | `S02-schema-brouillon` | A category's draft schema edited: what a published version fixes stays fixed (cat §3.1; FQ76) | | None | requested 4 | Stage 2, the web lane's slice 2c (`web/st2-studio-schemas`, on the mock; `catalogue/schemas/[id]/brouillon/editor.tsx` `SchemaEditor`, `save.ts`, `actions.ts`; snapshots `S02-schema-brouillon`, `S02-schema-brouillon-enregistre`): "Brouillon du schéma …", one card per attribute ("Libellé", "Clé", "Type", "Unité (facultative)", "Comparaison", "Requis pour publier une variante", "Affiché sur les cartes du catalogue", the choices with their values and labels, "Monter", "Descendre", "Retirer l'attribut"), "Ajouter un attribut", "Enregistrer le brouillon"; a key, type, unit and choice value a published version holds is read-only, on cream, with the note that another meaning needs a new key (naming only what the type has), where the editor read it so and only there: a row or a choice added here stays editable whatever its key or value, and the check says what it may not be; a new attribute's key and a new choice's value follow its label until typed (nothing for a label starting with a figure); a choice is its label, then its value; "Monter" on the first row and "Descendre" on the last read disabled; the save is a PUT with If-Match and no key, and the category's page says "Brouillon enregistré"; In handoff 4's brief (part 7) |

# F37 S02 / Schéma champ refusé

| S02 / Schéma champ refusé | `S02-schema-champ-refuse` | An attribute's field refused, by Studio or by the API | | None | requested 4 | Stage 2, the web lane's slice 2c (`editor.tsx`, `src/schemas.ts` `draftBody`, `invalidWords`; snapshot `S02-schema-champ-refuse`): "Brouillon non enregistré" over the form, each refusal under its field (an empty label, a key twice, a choice list under two or over fifty choices, a value twice), nothing sent; the API's refusal of a key an older version gave another meaning says so; a refusal stays only while its field holds what was sent; In handoff 4's brief (part 7) |

# F38 S02 / Schéma modifié entre-temps

| S02 / Schéma modifié entre-temps | `S02-schema-modifie-entre-temps` | A category saved by someone else since the editor read it: never overwritten unasked | | None | requested 4 | Stage 2, the web lane's slice 2c (`editor.tsx`, `save.ts` `moved`; snapshot `S02-schema-modifie-entre-temps`): "Schéma modifié entre-temps", that nothing was saved and the form is kept, "Ce que vos modifications changent au brouillon enregistré" with each difference, "Reprendre le brouillon enregistré" or "Garder mes modifications" (the next save then replaces the saved draft); once the draft was published meanwhile, "Reprendre la version publiée" and that the next save prepares the next version; saving waits for the choice; a VERSION_CONFLICT while the category still reads at the form's version says "Brouillon non enregistré" with its reference, never a change it can't show; In handoff 4's brief (part 7) |

# F39 S02 / Schéma sans réponse

| S02 / Schéma sans réponse | `S02-schema-sans-reponse` | A save or a publication that got no answer: it may have gone through (T54) | | None | requested 4 | Stage 2, the web lane's slice 2c (`save.ts` `doubtOf`, `publish.ts`; snapshots `S02-schema-sans-reponse`, `S02-schema-publication-sans-reponse`): "Réponse non reçue"; the next save reads the category first and finds the draft saved; the next publication goes with the same key while the reason and the draft are unchanged; In handoff 4's brief (part 7) |

# F40 S02 / Schéma déjà publié

| S02 / Schéma déjà publié | `S02-schema-deja-publie` | A draft changed, published or gone since the page read it: nothing published, the category read again | | None | requested 4 | Stage 2, the web lane's slice 2c (`publish.ts` `publish`, `publish-flow.tsx`; snapshot `S02-schema-deja-publie`): after VERSION_CONFLICT or a draft number the API no longer holds, "Brouillon modifié entre-temps" with the reason kept and the page read again; after STATE_CONFLICT, "Plus de brouillon à publier"; In handoff 4's brief (part 7) |

# F41 S02 / Nouvelle catégorie

| S02 / Nouvelle catégorie | `S02-nouvelle-categorie` | A new category, top-level or under a parent at most two levels deep, its schema an empty draft (cat §3.1; FQ76) | | None | requested 4 | Stage 2, the web lane's slice 2c (`catalogue/schemas/nouvelle/page.tsx`, `flow.tsx`, `create.ts`; snapshots `S02-nouvelle-categorie`, `S02-categorie-creee`): "Créer une catégorie", "Nom", "Catégorie parente" ("Aucune : catégorie principale" or a path of one or two levels), "Créer la catégorie", "Annuler"; a name taken at that place in the tree and a parent too deep or gone say so beside their field; one key per body (createStudioCategory, T54); the new category's page says "Catégorie créée" and shows its empty draft; In handoff 4's brief (part 7) |

# F42 S02 / Arbre vide

| S02 / Arbre vide | `S02-schemas-vide` | No category yet | | None | requested 4 | Stage 2, the web lane's slice 2c (`catalogue/schemas/page.tsx`; snapshot `S02-schemas-vide`): S02 / File vide's pattern, "Aucune catégorie" and "Créer une catégorie" for an administrator; the service not answering, a refusal and a missing category each say so; In handoff 4's brief (part 7) |

# F43 S02 / Nouveau type de boutique

| S02 / Nouveau type de boutique | `S02-nouveau-type` | A new shop type: its name, the categories it shows first, the reason; its families added on its page (cat §2.1, §3.1) | | None | requested 4 | Stage 2, the web lane's slice 2c′ (`web/st2-studio-shop-types`, on the mock; `catalogue/types/nouveau/page.tsx`, `type-form.tsx` `NewTypeForm`, `steps.ts` `createType`; snapshots `S02-nouveau-type`, `S02-type-cree`): from "Créer un type" (an administrator's): S02 / Nouvelle catégorie's pattern, "Nom du type", "Catégories présentées", "Motif", "Créer le type" (createShopType under one Idempotency-Key made with the page, kept while the form is the same) and "Retour aux types de boutique"; the new type opens with "Type créé". For the next handoff; In handoff 4's brief (part 7) |

# F44 S02 / Photothèque / vide

| S02 / Photothèque / vide | `S02-phototheque-vide` | An empty photo library | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-phototheque-vide`): "Aucune image dans la photothèque", "Ajoutez une première photo : elle reste privée jusqu’à son approbation." and "Ajouter une photo"; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F45 S02 / Photothèque / aucun résultat

| S02 / Photothèque / aucun résultat | `S02-phototheque-aucun-resultat` | No image in the state chosen | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-phototheque-aucun-resultat`): "Aucun résultat pour ces filtres", "Aucune image n’est dans cet état." and "Voir tous les états"; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F46 S02 / Ajouter une photo

| S02 / Ajouter une photo | `S02-ajouter-une-photo` | Studio's upload of one catalog photograph (cat §4.2; T15) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-ajouter-une-photo`): `catalogue/photos/nouvelle/page.tsx`, `upload.tsx`, `steps.ts`: "Ajouter une photo", "Fichier de la photo" (JPEG, PNG or WebP, 10 Mo at most, said before anything is sent), the note on rights (cat §4.1), "Envoyer la photo", which waits for the page's scripts; the file's refusals at the field; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F47 S02 / Ajouter une photo / interrompue

| S02 / Ajouter une photo / interrompue | `S02-ajouter-une-photo-interrompue` | The file's PUT failed; the retry asks again under the same key | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-ajouter-une-photo-interrompue`): "Fichier non envoyé", "Réessayer l’envoi", "Voir l’image …"; T54: a fresh URL for the same image, or the image's page once its file arrived; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F48 S02 / Photo / vérification

| S02 / Photo / vérification | `S02-photo-verification` | An image whose file is on its way or being checked | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-photo-verification`): "Fichier en attente" or "Vérification du fichier en cours", who sent it and when, "Actualiser"; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F49 S02 / Photo / fichier refusé

| S02 / Photo / fichier refusé | `S02-photo-fichier-refuse` | The worker refused the file (cat §4.2) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-photo-fichier-refuse`): "Fichier refusé" with why, in Studio's words for `type`, `size`, `dimensions` and `unreadable` (FQ34's default, added to), and "Ajouter une photo"; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F50 S02 / Photo approuvée

| S02 / Photo approuvée | `S02-photo-approuvee` | An approved image's record (ADR-046; T71) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-photo-approuvee`): "Image approuvée" after the decision; the 320 px derivative with its alt text and kind; "Fiche de l’image" ("Ce qu’elle montre", "Base de droits", "Source", "Texte alternatif français", who decided and when, who sent it); "Entrées qui la montrent"; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F51 S02 / Photo refusée

| S02 / Photo refusée | `S02-photo-refusee` | An image Studio refused, with the reason | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-photo-refusee`): "Image refusée", the reason under "Motif", who decided and when; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F52 S02 / Photo retirée / fiche

| S02 / Photo retirée / fiche | `S02-photo-retiree-fiche` | A revoked image's record, read (the revocation itself is F27, slice 3b) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-photo-retiree-fiche`): "Retirée", the record kept, the reason, the labelled box in place of its withdrawn derivatives, "Aucune entrée ne la montre pour l’instant."; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F53 S02 / Approbation d'une photo / conflit

| S02 / Approbation d'une photo / conflit | `S02-approbation-d-une-photo-conflit` | Decided or changed meanwhile (STATE_CONFLICT, VERSION_CONFLICT) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-approbation-d-une-photo-conflit`): T54: "L’image a changé", the image read again, the reason typed kept under "Votre motif, non enregistré", and with an attempt in doubt, that the decision recorded may be the operator's own; a variant the API refuses (`shows`) said at the variant; for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F54 S02 / Approbation d'une photo / original indisponible

| S02 / Approbation d'une photo / original indisponible | `S02-photo-original-indisponible` | The original can't be shown, so no decision is offered (T14) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos` (slice 3a of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves the operations on `dev`; snapshot `S02-photo-original-indisponible`): "Original indisponible", "L’original n’a pas pu être affiché : l’image ne peut pas être vérifiée pour l’instant.", "Actualiser"; the decision's form isn't offered, whether the API gave no link or the browser couldn't draw the original (`[id]/original.tsx`); for the app lane's next handoff (the plan's 3a block); In handoff 4's brief (part 7) |

# F55 S02 / Retirer une image

| S02 / Retirer une image | `S02-retirer-une-image` | The revocation's form: the reason, a replacement or none, a confirmation (cat §4.3; ADR-046; T54) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos-revoke` (slice 3b of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves revokeCatalogImage on `dev`; `catalogue/photos/[id]/retirer/page.tsx`, `flow.tsx` `FormView`, `steps.ts` `revoke`; `src/photos.ts` `replacementsFor`; snapshot `S02-retirer-une-image`): reached from an approved image's record ("Retirer l’image", for an administrator): "Retirer l’image", "Image à retirer" with its square, "Entrées qui la montrent", the note on what's kept, "Motif" (500 characters at most), "Remplacement" ("Aucun · Emplacement sans visuel", then the approved images every entry may show: representative ones, an exact one only for its own variant), the warning "Un retrait ne s’annule pas", "Je confirme le retrait de cette image.", "Retirer l’image" and "Revenir à l’image"; for the app lane's next handoff (the plan's 3b block); In handoff 4's brief (part 7) |

# F56 S02 / Retirer une image / sans réponse

| S02 / Retirer une image / sans réponse | `S02-retrait-sans-reponse` | A revocation with no answer, in doubt until its own key answers (T54) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos-revoke` (slice 3b of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves revokeCatalogImage on `dev`; snapshot `S02-retrait-sans-reponse`): "Retrait sans réponse", "Le retrait a peut-être été fait. Réessayez sans rien changer : la même demande sera reprise, jamais un deuxième retrait.", the reason and replacement kept, the retry under the same key; for the app lane's next handoff (the plan's 3b block); In handoff 4's brief (part 7) |

# F57 S02 / Retirer une image / remplacement refusé

| S02 / Retirer une image / remplacement refusé | `S02-retrait-remplacement-refuse` | The API refused the replacement (INVALID_REQUEST `replacement_image_id`): the list read again | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos-revoke` (slice 3b of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves revokeCatalogImage on `dev`; snapshot `S02-retrait-remplacement-refuse`): "Ce remplacement ne convient plus à chaque entrée qui montre l’image : la liste est relue. Choisissez-en un autre, ou aucun." at "Remplacement", focused; for the app lane's next handoff (the plan's 3b block); In handoff 4's brief (part 7) |

# F58 S02 / Image déjà retirée

| S02 / Image déjà retirée | `S02-image-deja-retiree` | Revoked meanwhile, or no longer approved (STATE_CONFLICT) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos-revoke` (slice 3b of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves revokeCatalogImage on `dev`; snapshot `S02-image-deja-retiree`): "Image déjà retirée", "Cette image est déjà retirée : sa fiche garde le motif et la date du retrait." ("Image non retirable" for an image not approved), after a doubt that the revocation may be the operator's own, "Voir la fiche de l’image" (the reason typed isn't kept: nothing is left to send); for the app lane's next handoff (the plan's 3b block); In handoff 4's brief (part 7) |

# F59 S02 / Variante / image

| S02 / Variante / image | `S02-variante-image` | The entry editor's image field: an approved image, or the placeholder on `dev` (cat §4.1; FQ56; T64) | | | requested 4 | Stage 2, the web lane's `web/st2-studio-photos-revoke` (slice 3b of `docs/plans/stage-2-web.md`, on the mock; the api lane's PR #118 serves revokeCatalogImage on `dev`; `catalogue/produits/[id]/flow.tsx` `ImageChoices`; `src/entry-form.ts` `changeBody`; snapshots `S02-variante-image`, `S02-variante-image-refusee`): "Choisir l’image principale" in the image's card of Famille's and Variante's editors: "Image actuelle" (or "Aucune image pour l’instant"), the approved images the entry may show, the placeholder on `dev` only, the help, "Voir la photothèque"; a current image withdrawn since read on its own and said ("Image actuelle · retirée", "Cette image a été retirée : choisissez-en une autre pour enregistrer le brouillon."); sent only when changed; the API's refusal said at the field; for the app lane's next handoff (the plan's 3b block); In handoff 4's brief (part 7) |