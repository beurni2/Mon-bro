# Stage 1, app lane, slice 7a: the branch's storefront (M20)

Branch `app/st1-pro-storefront`, from `main` at `a31572a` (PR #69, slice 6, merged). Slice 7 of `docs/plans/stage-1-app.md` is split in two, as slice 5 was:
- **7a, this branch: M20**, the branch's fiche, its hours, a further branch, and the public preview. Every operation it uses is on `dev` already (`getBranch`, `updateBranch`, `createBranch`, `getStorefrontPreview`, `GET /v1/categories`), so the founder can try it there as soon as it merges.
- **7b, `app/st1-pro-staff`: M21**, the team, invitations, a member's rights, revoking, and accepting an invitation. Its four operations (`listStaffGrants`, `inviteStaff`, `acceptStaffGrant`, `revokeStaffGrant`) answer NOT_FOUND on `dev` until the api lane's slice 7; 7b is built on the fake API when 7a is in review.

Sources: spec §18 (Boutique: "Branch storefront, hours, staff, permissions"; the storefront shows verified branch information), §26; ux §17 ("M20 · Storefront and branches: Edit profile, hours, address and branch details. Preview public display."); handoff 1's F40, F41 and F42; T9, T16 (the public projection), T47, T48 (FQ29's "8 h"), T51, T52, T53, T54; FQ19, FQ35.

## Who sees what

- **The fiche and the hours** (`updateBranch`): whoever holds `manage_branches` at the active branch: the owner, and a manager under FQ35's default. The api lane's `decide.ts` `branch.manage` asks exactly that capability, as `GET /v1/me/pro` reports it, so the app offers the link only with it and the server refuses everyone else (FORBIDDEN, shown as F11's refusal).
- **The public preview** (`getStorefrontPreview`): the same capability (the same `branch.manage` decision).
- **A further branch** (`createBranch`): the merchant's owner only (`merchant.manage`).
- Everyone else sees no link; a link typed by hand shows M03 / Accès refusé's panel (F11) and reads nothing.

## The screens

Entry: "Fiche de la boutique" at the end of M02 (the owner's verification) and of M03 / Rôle actif, beside slice 6's "Stock de la boutique", only with `manage_branches`. "Ajouter une boutique" at the end of M02 and of M03 / Rôle actif, for the owner (built there rather than in M03 / Changer de boutique, which only switches).

- **M20 / Fiche (F40)** `app/pro/boutique/fiche.tsx`: "Nom commercial" (the branch's name, 80 characters, its zone shown beside it everywhere), "Ville et zone" (read only: `BranchChange` keeps the zone), "Adresse physique" (200), "Modifier les horaires", "Aperçu public", and "Enregistrer la fiche": one `PATCH /v1/branches/{id}` with only what changed, If-Match the version read when the screen opened. Not drawn from F40: its "Téléphone de la boutique", since the contract has no branch number and the business number is the merchant's, never public (`PublicStorefront` carries none; T13), changed in M01's first step; F40's demonstration notes ("Remplacez cette adresse de démonstration…", "Numéro fictif…") are the frame's sample data, not product copy.
- **M20 / Horaires (F41)** `app/pro/boutique/horaires.tsx`: the week as F41 draws it, consecutive days with the same hours in one card ("Lundi à samedi"), each with "Ouverture" and "Fermeture", "Fermé", and "Ajouter un créneau" for a second period (the contract's two a day at most); "Régler chaque jour" splits a card into its days (new copy, for the next handoff); the notice "Les horaires sont affichés sur la fiche publique de <branch> à <zone>." and "Enregistrer les horaires": a `PATCH` of the hours alone. Times typed as M01 takes them ("8 h", "08:30"; `parseTime`), each period's end after its start, a second period after the first.
- **M20 / Aperçu public (F42)** `app/pro/boutique/apercu.tsx`: `GET /v1/branches/{id}/storefront-preview`, shown field by field from `storefront` and nothing else (T9: the app keeps no list of its own that could drift from W03's; `ownPreview` takes exactly `PublicStorefront`'s fields): F42's badge "Aperçu · visible avant publication" while `published` is false; the name, "<zone> · <city>", the standing card ("Boutique vérifiée", "Adresse et façade examinées." for `verified`; FQ42's defaults for `restricted` and `closed`), "Adresse", "Horaires" ("Lundi–samedi · 8 h–18 h", "Dimanche · fermé"), the categories by name, and F42's panel "Aucun Plan d’offre actif" (Stage 1 has none), "Revenir à la fiche". Memory only. The storefront's photos aren't shown: their public derivatives come in Stage 2 (the api lane's 5v), and F42 draws none.
- **A further branch**: M01 / Première boutique's form in its "add" mode (`src/pro/RegisterFlow.tsx`), now also for a business that has branches: the zone, the name, the address and the hours, `createBranch` under one key, then the new branch becomes the active one and Boutique opens on it. `app/pro/boutique/ajouter.tsx`.

Offline: the fiche and the hours show the branch as last read with the time of that answer, and their save is held with the reason (T52); the preview never read shows the offline panel.

## The data

- `["branch", id]` is persisted already (slice 5: `OwnBranch`, photos by id). A save writes its answer there.
- `["branch", id, "preview"]`: memory only (`src/api/storefront.ts` `previewQuery`), its guard `isStorefrontPreview` (`src/api/shapes.ts`) checked against the contract's example.
- VERSION_CONFLICT on a save reads the branch again and shows the server's values, keeping what was typed in the fields the person changed; the save starts from the new version (T54's version check).

## Tests, written first

- `tests/storefront.test.tsx` over the fake API (which gains `manage_branches` on `PATCH /v1/branches/{id}` and the preview): the fiche sends only the changed fields with If-Match; a conflict re-reads and saves at the new version; staff without `manage_branches` get no link and the route reads nothing; offline holds the save; the hours' groups (split, a second period, closed) flatten to the contract's periods and back; a bad time or an end before the start refused on its field; the preview shows only the projection's fields (a field the server adds and a planted sentinel never reach the screen); `published` true shows no "avant publication" badge; a further branch is created once, becomes the active branch, and only the owner sees "Ajouter une boutique".
- `src/pro/hours.ts` unit tests (grouping, splitting, flattening, validation).

## Snapshots (the `app` workflow)

M20 / Fiche, Horaires and Aperçu public beside F40, F41 and F42; M20 / Fiche hors connexion and M20 / Aperçu restreint (FQ42's words), built from components; at 390 and 320 points and 200 %.

## After the independent review

One fresh subagent reviewed `b1aa751` (2 must-fix, 8 should-fix, nits). Fixed in the next commit, each with a test that fails without its fix (eight mutations run, each failed one test):

1. **The hours saved from the fiche, then the fiche** (must-fix): the fiche still held version 1 and said "La fiche a changé entre-temps" for the person's own change. `useStart` now takes a newer copy of the branch whose fields the form shows are unchanged as its start (`src/pro/StorefrontFlow.tsx`). A conflict whose re-read shows the form's own fields unchanged (another field changed) sends the change once more at the new version, saying nothing (`Conflict` "again", two tries at most).
2. **A conflict on the hours** (must-fix): the typed week was kept whole and would overwrite another person's change to another day. Now the days the person changed keep what they typed and the others show the server's week (`src/pro/hours.ts` `mergeWeek`), with "Les horaires ont changé entre-temps…", and nothing is sent before the person looks again.
3. Hours the server refuses are said for the whole week (`storefront.errors.hoursRefused`), never on a field that may be hidden.
4. The first refused time field is the one focused (`src/screens/Storefront.tsx` `firstError`); time fields don't capitalise.
5. The preview offline shows the time of its answer (T52).
6. A read refused (FORBIDDEN, NOT_FOUND) reads Espace Pro's context again (`useLost`), so the gate shows the refusal or another branch. Slice 6's `StockFlow.tsx` has the same pattern: a small follow-up of its own.
7. A further branch is named in its form ("Nom commercial", from the business's name), sent on a retry after a lost answer too.
8. A pasted name or address loses what a public one-line text can't hold (the contract's `displayText`: controls inside become a space, invisible characters at the ends go; `src/pro/words.ts` `oneLine`), so the only refusal left is the phone number.
9. Before publication, the preview claims no standing: "Fiche pas encore publiée", "Les acheteurs verront cette fiche une fois la boutique vérifiée par l’équipe Mon Bro." (FQ42's second part; F42 draws "Boutique vérifiée" under its unpublished badge, which the server's projection says even for a shop in review or refused).
10. The tests the review listed: the two conflicts, fiche to hours to fiche, another branch chosen with the fiche open, a manager typing the further branch's address, the preview offline, a double tap, a lost read, a pasted text.

Nits: the "already saved" path now also refreshes Espace Pro's context and drops the preview; "8 h" in the time refusal has its no-break space; the further branch's wait says offline when it is. Answered, not changed: the fiche waits for a fresh read before showing its fields, because its save needs the branch's current version (the saved copy is shown offline); the preview doesn't show `business_name` beside a renamed branch, a question for the next handoff.

