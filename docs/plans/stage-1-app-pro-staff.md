# Stage 1, app lane, slice 7b: the branch's team (M21)

Slice 7 is two branches (`docs/plans/stage-1-app-pro-storefront.md`): 7a, M20, the storefront (PR #73); **7b, this branch: M21**, the team, an invitation, a member's rights, revoking, and accepting an invitation. Its four operations (`listStaffGrants`, `inviteStaff`, `acceptStaffGrant`, `revokeStaffGrant`) answer NOT_FOUND on `dev` until the api lane's slice 7 (`api/st1-staff-switches`, `docs/plans/stage-1-api.md` section 8), so 7b is built on the fake API and tried on `dev` once that lands. (They landed: see "On `dev`" at the end.)

## What the contract gives, and where the frames differ

The api lane answered on 2026-12-10 at 16:38 UTC (in the api thread):

- **`StaffInvitation` gains `capabilities`** (required) in slice 7's first commit: what the grant would give at its branch, resolved by the same `capabilitiesOf(role)` as `StaffGrant.capabilities` and `BranchAccess` (`services/api/src/authz/capabilities.ts`), shown only to the invitee. F20's "Vos activités autorisées" lists them; the app keeps no role-to-capability map of its own (T20). Until the field is in the contract, the app reads it as optional and shows the role's words alone when it's missing.
- **No name on an invitation.** F43 draws "Prénom", but `StaffGrantCreate` is `phone`, `role`, `branch_id` and `expires_at`: a member's name arrives only once they accept (`member.display_name`), and an invitation's answer is the same whether or not the number has an account (T21). Before acceptance the app names a member by their number's last two digits ("+226 •• •• •• 27").
- **No edit.** F44's "Modifier les droits" has no operation: the app offers "Retirer cet accès", then a new invitation.
- **One grant, one branch.** A grant names one branch and the contract gives no member id, so F44's "1 boutique autorisée" (a count across a person's grants) can't be told truthfully: the app shows the grant's branch.

## Who sees what

- **The team, an invitation, revoking** (`listStaffGrants`, `inviteStaff`, `revokeStaffGrant`): the merchant's owner only (the operations' descriptions); the app offers "Équipe de la boutique" on M02 and Rôle actif only with `manage_staff` at the active branch, which only the owner holds (`capabilities.ts`). Anyone else typing the route gets "Accès à l'équipe refusé" (M03 / Accès refusé's form) with nothing read.
- **Accepting** (`acceptStaffGrant`): the invited person only; anyone else gets NOT_FOUND (T7). The invitation comes from `GET /v1/me/pro`'s `invitations`, never from a link.
- **A revoked grant** takes effect on the holder's next call: the holder's reads answer NOT_FOUND or FORBIDDEN, `useLost` reads Espace Pro's context again, the branch drops out and its cached data with it (`src/api/cache.ts` `forget`, `src/pro/kept.ts`).

## The screens

All in the Boutique tab's stack (`app/pro/boutique/`: `equipe.tsx`, `inviter.tsx`, `membre.tsx`, `invitation.tsx`), with the person's active branch in the header (T20). F19 and F20 are handoff 2's; F43, F44 and F45 are handoff 1's.

- **M21 / Seul membre (F19)** `equipe.tsx`: "Équipe de la boutique", the owner's card (their name, "Propriétaire", the business and branch), "Seul membre de cette boutique.", "Invitez un membre et choisissez ses droits pour cette boutique.", "Inviter".
- **M21 / Équipe** (built from components, F12's action cards): the same screen with members: the owner first, then each grant at the active branch that is active or invited, in the list's order, each card with the name or the number's last two digits, the role's word, and "Invitation en attente" for one not yet accepted (new copy). Revoked and expired grants stay out of the team (the list keeps them for audit; the team shows who can act or may). A card opens the member's rights.
- **M21 / Inviter (F43)** `inviter.tsx`: "Numéro" (+226, B02's number field and check), "Boutique accordée" (the active branch; an owner with several branches picks among them, the active one first), "Rôle" (Responsable, Vente, Caisse, Finance: `InvitableRole`), each with one line from spec §18 and FQ35's default ("Peut répondre aux recherches et confirmer les Prix du Jour de la boutique."; a line under FQ34), and "Envoyer l'invitation": `inviteStaff` under one key for every retry (T54). Then **M21 / Invitation enregistrée** (built from components): "Invitation enregistrée", "Elle attend dans Espace Pro la personne qui se connecte avec le numéro +226 •• •• •• 27. Aucun message n’est envoyé à ce numéro." (no SMS goes out: the operation's description), the role and the branch, "Revenir à l’équipe". Left out of F43: "Prénom" (above); "Numéro fictif de démonstration." is the frame's sample data.
- **M21 / Droits par boutique (F44)** `membre.tsx`: the member's name or number, the branch, the role's badge, "Activités autorisées" with the grant's `capabilities` as the server gives them, "Droits non accordés" with the rest of the contract's `Capability` list, "Les droits sont vérifiés pour chaque action dans cette boutique.", and "Retirer cet accès" (not on the owner's own card: the server refuses it, STATE_CONFLICT). F44's "Vos activités autorisées" addresses the member while the owner reads it, so the build says "Activités autorisées"; "Modifier les droits" left out (above).
- **M21 / Retirer l'accès** (built from components): a question before an act that can't be undone: "Retirer l’accès de <name> ?", what it does ("<name> ne pourra plus agir pour <business> à <zone>." and F45's notice), "Retirer l’accès" and "Annuler". Offline, "Retirer cet accès" is held.
- **M21 / Accès retiré (F45)**: after `revokeStaffGrant`: "Accès de <name> retiré", "<name> ne peut plus effectuer d'action pour <business> à <zone>.", "Retrait · <revoked_at in branch time>" (T48: "2 décembre à 9 h 05", where F45 draws "09:05"), "Portée du retrait", the branch, "Les actions déjà effectuées restent dans l'historique de la boutique.", "Revenir à l'équipe".
- **M21 / Invitation reçue (F20)** `invitation.tsx`: for a signed-in person whose `GET /v1/me/pro` lists an invitation: "Une boutique vous invite", the business, the zone (the contract's `BranchRef` has no city), "Invitation à accepter", "Accès proposé": "Rôle", "Boutique", "Fin de l'accès" ("Sans date de fin", or `expires_at` in branch time), "Vos activités autorisées" (the invitation's `capabilities`; F20's three cashier lines are handoff 2's D5, below), "Numéro de l'invitation vérifié · +226 •• •• •• <me.phone_suffix>", "L'accès prend effet après votre acceptation.", "Accepter", "Revenir à Moi". Accepting reads Espace Pro's context again and makes the branch the active one. Opened from a card "Une boutique vous invite · <business> · <zone>" on Boutique: above M20 / Aucune entreprise (**M20 / Invitation en attente**, built from components), beside Rôle actif and M02, one card per invitation. Never shown in place of M20: there is no decline operation (FQ43), so someone with an unwanted invitation can still register their own business. A revoked or expired invitation (STATE_CONFLICT) or one gone (NOT_FOUND) says "Cette invitation n'est plus valable." and reads the context again.
- **Offline:** the team isn't kept on the phone (it holds other people's numbers' last digits and names, so memory only): offline shows the offline panel with "Réessayer"; an invitation, a revocation and an acceptance are held with the reason (T52).

### Handoff 2's D5: the cashier's activities

F20 lists three activities for "Caisse": "Vérifier les codes de retrait", "Confirmer la remise des produits", "Enregistrer les paiements au comptoir"; the contract's cashier capability is one, `confirm_pickups`, which M03 / Rôle actif reads "Confirmer les retraits" (FQ34's default). The web lane shows no staff capabilities (its D5 answer), so the app takes F20's words for `confirm_pickups` everywhere it lists capabilities (Rôle actif, F44, F20), three lines for one capability, and FQ34's default sentence gains them.

## The data

- `["merchant", id, "staff"]`: memory only (`src/api/staff.ts` `staffQuery`), never persisted, guarded by `isStaffGrantList` (`src/api/shapes.ts`) against the contract's examples; `ownGrant` keeps exactly `StaffGrant`'s fields (T9).
- `inviteStaff`, `revokeStaffGrant` and `acceptStaffGrant` through `useCommand` (T54); an invitation's key is fixed by its body (number, role, branch), so a retry after a lost answer finds the first grant, and a changed body is a new key.
- After an invitation or a revocation, the team is read again; after an acceptance, Espace Pro's context (`keys.pro()`).

## Tests, written first

`tests/staff.test.tsx` over the fake API (which gains the four operations, the owner-only rule, the invitee-only acceptance and the owner's own grant refused):
- the owner alone sees F19; with members, each grant at the active branch in the list's order, the owner first, nothing from another branch;
- only `manage_staff` shows "Équipe de la boutique"; a manager typing the route reads nothing and sees the refusal;
- an invitation sends exactly the contract's body, under one key across a retry; a bad number is refused on its field and nothing is sent; the success words never say a message was sent;
- F44 lists the grant's capabilities and the rest as not granted; the owner's card has no "Retirer cet accès";
- revoking asks first; "Annuler" sends nothing; then F45 with the time in branch time; the team read again;
- the invitee sees F20 from `getMyPro`, its capabilities as the server gives them (and the role's words when the field is missing); accepting makes the branch active; a revoked invitation says it's no longer valid;
- a revoked holder's next read reads Espace Pro again, the branch goes, its stock and fiche leave the cache (the cache's own rule, already proved by `tests/api-cache.test.ts` for any branch read answered NOT_FOUND or FORBIDDEN; slice 7b adds no test of its own);
- offline: the team shows the offline panel; the three commands held.

Screen tests for each state, and `tests/lab.test.ts` beside F19, F20, F43, F44 and F45.

## Snapshots (the `app` workflow)

M21 / Seul membre, Inviter, Droits par boutique, Accès retiré and Invitation reçue beside F19, F43, F44, F45 and F20; M21 / Équipe and Retirer l'accès, built from components; at 390 and 320 points and 200 %.

## As built

- **Files:** `src/api/staff.ts` (`staffQuery`, `ownGrant`, `inviteStaff`, `revokeGrant`, `acceptGrant`), `src/api/shapes.ts` (`isStaffGrant`, `isStaffGrantList`; `isInvitation` now checks `invited_at` and an optional `capabilities` list), `src/pro/words.ts` (`capabilityWords` with D5, `notGrantedWords`, `INVITABLE`, `roleLine`, `memberName`, `mayManageStaff`), `src/screens/Staff.tsx`, `src/pro/StaffFlow.tsx`, `InvitationCards` in `src/screens/Pro.tsx`, the team link and the invitation cards on `ActiveRole` and `Verification`, F11's refusal `what="staff"`.
- **Revoking takes no key** (the contract doesn't mark it idempotent). The api lane's `revokeStaffGrant` answers a grant already revoked or expired as it is, nothing written, and STATE_CONFLICT only for the owner's own grant (not offered). So F45 shows only for an answer whose status is `revoked` with its `revoked_at` (a retry after a lost answer included); an answer `expired` says "Cet accès a déjà pris fin. L’équipe est à jour." and the team is read again; STATE_CONFLICT says the same.
- **Accepting:** the branch is chosen (`choose`), Espace Pro's context read again, then Boutique; the screen stays busy as it leaves and never reads as ended once accepted (`accepted`). STATE_CONFLICT or NOT_FOUND says "Cette invitation n’est plus valable." and holds "Accepter"; a rate limit or an unexpected answer is a pause with "Réessayer".
- **A grant that ended** (F44 by a link, or after "Cet accès a déjà pris fin."): "Accès retiré" with "Retrait · <date>", "Accès expiré" with "Fin · <date>", or "Invitation retirée", in place of its rights; no revoke.
- **An invitation never accepted** is withdrawn in its own words: "Retirer cette invitation", "Retirer l’invitation de … ?", "Invitation retirée", "… ne peut plus l’accepter pour …", without the history notice.
- **Tests:** `tests/staff.test.tsx` (29), `tests/pro-words.test.ts`, `tests/api-shapes.test.ts` (the contract's staff examples), `tests/lab.test.ts`; the fake API (`tests/fake-api.ts` `staffAnswer`, `addGrant`, `ROLE_CAPABILITIES`) answers the four operations with the contract's rules.
- **Lab:** M21-seul-membre, M21-equipe, M21-inviter, M21-invitation-enregistree, M21-droits-par-boutique, M21-retirer-l-acces, M21-acces-retire, M21-invitation-recue, M20-invitation-en-attente, M03-acces-refuse-equipe; after the review, M21-droits-acces-retire and M21-invitation-retiree (105 states).

## After the independent review

One fresh subagent reviewed `2754eb8` against `main` and the api lane's `api/st1-staff` (1 must-fix, 3 should-fix, 7 nits). Fixed in the next commit:

1. **Must-fix:** revoking a grant that expired meanwhile showed "Accès retiré" with the answer's time: the server answers it 200 as it is, not STATE_CONFLICT, and the fake API hid that. Now F45 only for a `revoked` answer with its `revoked_at`; the fake answers as the server does.
2. F20 read "Cette invitation n’est plus valable." while leaving after a successful acceptance: now `accepted` keeps it busy and never ended.
3. F44 for a grant that ended said the role grants nothing: now "Accès retiré", "Accès expiré" or "Invitation retirée" with its time, in place of the rights.
4. A rate limit on revoking or accepting read "Vérifiez les informations saisies": now a pause with "Réessayer".

Nits: F45's heading is read by its number's words; an invitation never accepted has its own words; "Revenir à l’équipe" goes to the team even from a link (`dismissTo`); the role and the branch are held while an invitation is under way; `staffQuery` and `inviteStaff` also check each grant's branch belongs to the merchant; the order test now checks the server's order (current first, then newest), which the fake follows; the plan's test of a revoked holder's cache points to `tests/api-cache.test.ts`. Six mutations of the fixes each failed a test.

## On `dev`

The api lane's slice 7a merged as PR #75 (`cd20e1d`, 18:35 UTC on 2026-12-10; `deploy-dev` run 48617900685, migration 0012, probe 65 of 65), and this branch merged `main` there. What it changed here:

- `StaffInvitation.capabilities` is required: `InvitationBody` is the contract's, and `isInvitation` refuses an invitation without the list. F20 lists them; an empty list shows the role alone.
- A member's `display_name` comes only while the grant is active: F45 names the member as F44 showed them a moment before (memory only); the team, read again, names a revoked member by number. The fake API answers so (`tests/fake-api.ts` `asServer`).
- On `dev`, an invitation goes only to one of the founder's test numbers; any other number answers INVALID_REQUEST naming `phone`, which F43 says on its field ("Ce numéro n’est pas valide."). No SMS goes anywhere: the invitee finds it in Espace Pro after signing in.
- Acceptance clears the invited number on the server; its last two digits stay. An invitation waits until accepted or revoked (FQ43's default: no lapse, no decline, no cap).

The try, with the founder (the session can't sign in on `dev`), from this branch's Expo Go preview: signed in with the test number that owns a business, Boutique, "Équipe de la boutique", "Inviter", another test number, a role, "Envoyer l’invitation"; sign out, sign in with that number: Boutique's "Une boutique vous invite", "Accepter", Rôle actif at that branch; sign out, back as the owner: the member, "Retirer cet accès", "Retirer l’accès", "Accès retiré".
