# Stage 2, app lane, slice 5: Espace Pro's Demandes (M05)

Branch `app/st2-pro-demandes`, from `main` at `e821080` (14 December 2026). This is the app lane's Stage 2 plan, row 5 (`docs/plans/stage-2-app.md`).

**Sources:**
- spec §4 (the request's lifecycle: an edit makes a new revision, expiry takes it out of the shops' queues), §5 (a merchant's response: requested quantity and attributes; staff see their own offer's status), §18 (staff capabilities); cat §7 and §8.1 (strict eligibility); ai §7.2 (the lead names the registered product it matched); ux §16, rows M05 and M05–M06.
- Handoff 3's part 2 frames F16 to F21 (`design/reference/screens/M05-*.png`), and handoff 2's F13 (M05 / Aucune demande).
- The contract: `listLeads`, `getLead` and `getBranchOffer` (`packages/contracts/src/operations/intents.ts`; `LeadSummary`, `Lead`, `LeadMatch`, `LeadState`, `BranchOffer`, `BranchOfferState` in `schemas/intents.ts`), with their mock examples.
- T1, T7, T8, T9, T14, T20, T26, T50, T52, T65; FQ48 (a short request reference by default, which the contract doesn't carry), FQ69 (an ended lead reads alike whatever ended it).

## What the endpoints give, and when

The three reads are in the contract and its mock since the api lane's PR #92. They reach `dev` with the api lane's requests slice (migration 0022), which isn't merged yet. Until then this slice runs on the fake API (`tests/fake-api.ts`) and the Lab's fixtures, as slices 3a and 4 did; its PR says nothing was tried on `dev`.

## Where it lives

Demandes is Espace Pro's second tab. Its single screen becomes a stack (`app/pro/demandes/`), like Offres:
- `index`: the list (F16), M05 / Aucune demande (F13), or M03 / Accès refusé for a role without `answer_requests` (as now);
- `demande`: one lead (F17 to F21), by its id (`?id=`).

The flow is in `src/pro/LeadsFlow.tsx`, the screens in `src/screens/Leads.tsx`, the words that turn an answer into what a screen shows in `src/pro/leadWords.ts` (the Lab uses them too), and the reads in `src/api/leads.ts`.

## On the phone

- **The list** (`GET /v1/branches/{id}/leads`, every page, at most 10 of 100) is kept for reading offline at `["branch", id, "leads"]` (`src/api/keys.ts` `PERSISTED`), each lead field by field (`ownLead`, a whitelist): its id, state, title, catalog photo (a public derivative, ADR-046), quantity, condition, zone, expiry, the time it reached the branch, its requirements as shown, its matches (the registration, the variant's card, the condition, whether it's an alternative) and the branch's offer state. The server sends no budget, name or phone (T8; FQ48); a field it adds later never reaches the phone's storage. A lead of another branch in the answer makes the whole answer unread (T20).
- **Each refresh replaces the copy:** the contract gives the full current set, never a delta, so a lead the server no longer lists (one this branch may no longer read, T65; one that ended before it answered, T7) leaves the phone at the next answer.
- **One lead** (`GET /v1/branches/{id}/leads/{intent_id}`) is kept in memory only (`["branch", id, "lead", intentId]`, not a persisted shape): it holds the buyer's reference photos through signed URLs (T14). NOT_FOUND is read as "no longer available" (T7: a lead this branch may not read answers like one that doesn't exist), never as lost access, so the rest of the branch's data stays; the list is read again at once.
- **The branch's offer on it** (`GET /v1/branches/{id}/offers/{offer_id}`), for F18, F20 and F21, in memory only, field by field: the product, quantity, price, fees, total, validity, warranty, the revision it answered and its state; never its photos' ids.
- Every read names the active branch in its path (T20). A detail opened for one branch closes when another is chosen, back to the new branch's list.

## The screens

**M05 / Liste (F16).** The role under the header ("Rôle · Vente"), "Demandes", the branch's zone with its pin, "Uniquement les demandes compatibles avec vos produits enregistrés.", then one card per lead, in the server's order (open first, then the newest received):
- the product's title; "Quantité", "État" (Neuf, D’occasion, Neuf ou d’occasion), "Exigences" (the required attributes, as the catalog writes them, joined by " · "; at least or at most when the attribute compares so), "Expire le 9 décembre à 10 h" with its clock (branch time, T48);
- "Votre produit correspondant", then each match: its card with the catalog photo labelled, or the labelled placeholder (FQ56), "Alternative" when it is one, and "Inscription · Active" when Mes produits' list says so;
- a badge for what isn't a plain open lead: the branch's offer ("Offre envoyée", "À reconfirmer", "Offre réservée", "Offre retirée", "Offre expirée", "Offre déclinée"), "En pause", or "Demande indisponible" for one that ended (FQ69, the same words whatever ended it);
- "Voir cette demande".
F16's "Recherche RCH-4827" badge is left out: FQ48's default names a short reference for a request, but the contract gives a lead only its id (its "reference for the shop") the api lane adds a required `reference` (a short display label, never a lookup key) to LeadSummary and Lead in its slice 3's first commit (14 December), and M05 shows it then. (Done by `app/st2-request-reference`: see "The request's short reference" in `docs/plans/stage-2-app-requests.md`.)

**M05 / Aucune demande (F13)** stays as built, with a link to Mes produits ("Mes produits", built from components) for a role that may register, since only registered products bring requests (T65).

**The detail (F17 to F21)** shows, by the lead's state as the server gives it and the time of its answer (T1):
- **Ended** (`state` "ended"): F21 · Demande indisponible: "Cette demande n’est plus disponible pour votre boutique.", then "Votre offre · historique" with its rows (Quantité proposée, État, Prix unitaire, Frais obligatoires, Total pour N articles, Garantie, Validité), and "Votre offre déjà envoyée reste consultable." No reason, whatever ended it (FQ69).
- **Gone** (NOT_FOUND): the same title and line, without an offer: a lead the branch may no longer read reads like one that ended (T7, T65).
- **Expired** (open or paused, its expiry at or before the answer's server time): F19 · Cette demande a expiré, the server's time above the title, the request card, and "Réponse impossible": "La recherche n’est plus active et quitte la liste des demandes. Votre historique reste consultable."; "Revenir aux demandes" reads the list again.
- **To reconfirm** (an offer `to_reconfirm`): F18 · La demande a changé: the request at its current revision, "Votre offre est suspendue" ("Votre offre pour 1 article concernait la version 1. Reconfirmez ou révisez-la pour la nouvelle demande."), and "Votre offre précédente" with "Ancien total pour 1 article" and "À reconfirmer". F18's "Changement du 2 décembre à 13:30" is left out: the contract gives no time for the revision.
- **Answered** (another offer): F20 · Vous avez déjà répondu: the request, then the offer's state badge, its product, "Votre total pour N articles", "Garantie" and "Valable jusqu’au …".
- **Paused** (built from components): "Demande en pause", the request, and "La recherche ne reçoit pas de nouvelle offre pour le moment."
- **Open**: F17 · Répondre à une demande: the request card (the product as the request names it, its photo labelled, "Toutes marques" for a family without a brand, "Recherche · version N", Quantité, État, Exigences, each preference as "<attribut> · préférence", Garantie minimale, Alternatives, the expiry), "Description de l’acheteur" and "Photo de référence de l’acheteur" ("Pièce privée de cette recherche."; the labelled placeholder if the photo can't be shown), and "Votre produit correspondant" for each match with État, and Inscription and Disponibilité from Mes produits' list.

Which offer: one to reconfirm first, then one sent or reserved, else the last listed.

**Not in this slice:**
- "Préparer une offre", "Ouvrir mon offre", "Voir mon offre", "Consulter mon offre" and "Préparer une nouvelle réponse" open slice 6's composer and offer (M06, `app/st2-offers`), so the docks that hold them come with it; this slice computes whether a lead may be answered (`answerable`: open, not expired, nothing to reconfirm) and tests it, for slice 6 to use. F19's "Revenir aux demandes" is built.
- Filtering by category (ux M05–M06, "Filter by current branch and category"): F16 draws no filter, and a lead's summary carries no category, so a filter needs the server's `category_id` and its own offline copy. FQ81, with its default: all of the branch's leads until the next design handoff draws the filter, then a later slice adds it.
- Reporting a request (`reportIntent`): not in the plan's row; with slice 6 or later. Built since: « Reporting a request » below.
- For slice 6, from this slice's review: `answerable` and `kindOf` read the answer's `server_time`, so a screen left open past the expiry would still offer « Préparer une offre »: slice 6 projects the server's clock forward (as `src/signin/clock.ts` does) before it offers a send, and the server refuses a late one anyway. Whether a branch may send a new offer after its last one was withdrawn, declined or expired is the contract's to say (only an expired offer may be revised); `answerable` stays false for them until then.

## After the review
A fresh subagent reviewed the first commit (`e30f7dd`): one must-fix, five should-fix, six nits. Fixed in the second commit: the branch's offer is keyed by the version the lead names, so a newer offer (a colleague's revision) is shown and the lead read again once, never refetched in a loop (`LeadsFlow.tsx`); a role that no longer holds `answer_requests` at a branch it still works at keeps no lead, lead or offer in the cache or on the phone (`src/api/cache.ts` `purgeLostAccess`, `NEEDS`); the buyer's reference photo is shown with no image cache, in memory or on disk (`expo-image`, `cachePolicy="none"`, in Expo Go; the contract's PrivatePhoto: never cached), and whole (`contentFit="contain"`); the spoken label keeps the visible words (« Voir cette demande, … »); FQ48 read rightly (its default names a short reference, the contract has none) and FQ81 asked for the category filter; F18's panel title shows at once; F21's note only beside the offer, and « Lecture de votre offre… » while it's read; « Demande expirée » on F16's card for a lead past its expiry by the list's server time. Tests added: paging and a refresh whose next page fails, the detail's and the offer's branch checks, FORBIDDEN reading the access again, a lead not read offline, a demoted role, a detail at a branch switch, a newer offer, the stale panel's time, and the planted values at every depth.

## Tests first (`tests/leads.test.tsx`, `tests/api-shapes.test.ts`, `tests/api-cache.test.ts`, `tests/lead-words.test.ts`)

- The list shows each lead with its matched product, quantity, condition, requirements and expiry; nothing of the planted budget, buyer's name or phone (sentinels the fake API puts in its answer) reaches the screen, the cache or the phone's storage (T8, T9).
- Choosing another branch shows its own leads, and none of the first branch's (T20); a lead of another branch in an answer is refused.
- A refresh replaces the kept copy: a lead the server no longer lists is gone from the screen and the phone (T65).
- The detail's reference photo URL is shown but never in the phone's storage (T14); the list kept on the phone carries no photo URL but the catalog's public derivative.
- A detail answered NOT_FOUND reads "Demande indisponible" with no offer, keeps the branch's other data, and drops the lead from the list (T7).
- F18, F19, F20 and F21 by state; an expired, closed, gone or paused lead isn't answerable, nor one to reconfirm (slice 6's button).
- A role without `answer_requests` sees M03 / Accès refusé and reads nothing; FORBIDDEN on the list reads the context again.
- Offline, the list shows what was read with the time of its last answer; a detail not read says so.
- Every guard passes the contract's examples and refuses an answer missing what the screens rely on.

## The Lab's states

From the frames: `M05-liste`, `M05-detail`, `M05-a-reconfirmer`, `M05-expiree`, `M05-deja-repondu`, `M05-demande-close`. Built from components: `M05-liste-hors-ligne` (the list kept, offline), `M05-en-pause`, `M05-demande-introuvable` (gone, no offer), `M05-liste-etats` (one card per badge). The inventory gets those four rows, and F13's row notes the link to Mes produits.

## Reporting a request (`app/st2-report-request`)

A shop could answer a request or leave it; it couldn't say that a request breaks the rules (spec §19's « Review reported requests »), nor that it isn't for the shop (cat §13.3's merchant irrelevant-request reports). The API takes both since the api lane's PRs #190 and #260 (`reportIntent`; FQ102), and Studio reads the first in S05 and counts the second in S13.

- **Where:** « Signaler cette demande », at the foot of M05 / Détail, F20 and F18 (`src/screens/Leads.tsx` `LeadReport`), only while the request is open to the branch (`src/pro/leadWords.ts` `reportable`): the server answers NOT_FOUND for one that ended, expired or paused.
- **The panel** is M06 / Signaler un message's, moved from `src/screens/Thread.tsx` to `src/screens/Report.tsx` so both draw the same one, and its logic the same `useReport` (`src/requests/reportFlow.ts`): a reason, a comment (needed for « Autre motif »), one report under one key, held as it was while nobody knows its end (T54). It takes the dock's place while it's open, as the reply waits in a conversation (part 6's F20). What stopped it is said by `src/pro/reporting.ts`, which M06 now uses too.
- **« Ne concerne pas notre boutique »** comes first, since any shop may meet one. It takes no comment (the contract refuses one) and leaves out one typed before; its thanks, « Cette demande reste dans votre liste. », promise no review, since none is made (FQ102).
- **Kept:** the request's id, in memory, under the lead's own key and so the branch's (T14, T20): « Demande signalée » for the session, never the reason, the comment or the receipt.

**Tests first:** `tests/lead-report.test.tsx` (reported once, naming the branch, thanked and kept for the session; the reason without a comment; an answer lost and too many tries, under one key; offline; a request gone meanwhile; FORBIDDEN; Android's Back and « Annuler », and Back from another tab; a request read again as ended, or its branch changed, with the panel open; no report on a request that ended, expired or paused); `tests/lead-words.test.ts` "a request may be reported while it's open to the branch, answered or not (reportIntent)", "reporting a request: its own reason first, …"; `tests/thread-report.test.tsx` and `tests/thread-words.test.tsx` unchanged, over the parts that moved.

**The Lab's states:** `M05-signaler`, `-bas`, `M05-signaler-sans-rapport`, `M05-signalement-envoye`, `M05-sans-rapport`, `M05-signalement-non-confirme`.

**New words (D6):** « Signaler cette demande », « Pourquoi signalez-vous cette demande ? », « Ne concerne pas notre boutique », « L’acheteur ne saura pas que vous avez signalé cette demande. », « Demande signalée », « Merci. Mon Bro va examiner cette demande. », « Merci. Cette demande reste dans votre liste. »; the other five reasons and the buttons are a message's report's.

**The fresh review** (22 December 2026: no must-fix, 2 should-fix, 6 nits, all fixed): Android's Back pressed on another tab closed the panel left open behind it, since `useReport` listened whatever the tab in view; it uses `src/nav/back.ts` now, for messages too. Tests added for that, for a lost report made once, for a request read again as ended and for another branch chosen with the panel open. A paused request that already had an offer read reportable: `reportable` asks the lead's own state.
