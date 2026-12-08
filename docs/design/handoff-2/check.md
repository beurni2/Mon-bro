# Handoff 2: the check of Claude Design's delivery

Checked by the app lane on 8 December 2026, against `docs/design/handoff-2/brief.md` (on `main` since PR #36) and `docs/DESIGN-HANDOFF.md`, first in a draft kept with the founder's attachment outside the repository, then again in this design PR, `app/st1-handoff-2` (Stage 1 app slice 8), which brings it into the repository. Studio's frames (F21 to F47, F51 to F54) are the web lane's to build from; its answers to D1, D2, D4 and D5 are below.

The departure from `docs/plans/stage-1-app.md`'s slice 8 ("the states built from components moved to their frames"): this PR brings the delivery in (the files, the frames in `screens/`, the inventory, this check) and rebuilds no screen, so the frames reach `main` for both lanes without waiting for app code. The states Stage 0 built from components, and B01 / Invité de retour, are rebuilt from their frames:
- by a new slice 9, `app/st1-frames`, right after this one, which needs no endpoint: B01 / Invité de retour in the Lab (F01), B02's four refusals (F02 to F05), B08 / Aucune recherche (F06), B15's two empty states (F07, F08), M04 / Rien à traiter with D6's line, M05, M06 and M16's empty states (F12 to F14, F17), and both tab bars at 200 % (F48, F49; Q2). No Stage 1 slice rewrites these screens (B08 and M04 to M16 fill in at Stage 2, B15 at Stage 6), so they get a slice of their own rather than riding on one that waits for endpoints;
- by the slice that already rewrites the screen, so it isn't built twice: B29 / Moi and Moi, invité in slice 4 (F09, F10; Q1); M20 / Aucune boutique in slice 5, because its words depend on whether a business exists, which slice 5's M01 reads (F18; D3).

Until then each keeps its Stage 0 build, which differs from its new frame, and the Lab's B01 / Invité de retour still reads handoff 1's masculine "Heureux de te revoir !". The states the brief asked for Stage 1 are built by their slices as planned: M03 in slice 5, M07 and M11 in slice 6, M21 in slice 7. The web lane rebuilds S01 / Connexion's five steps from F21 to F25 in its Stage 1. The plan's slice table and its section 3 say so on this branch.

## The file

- `Mon_Bro_Design_Handoff_2.zip`, attached by the founder in the app thread on 8 December 2026 at 21:17 UTC. SHA-256 `34e5cd1da7594af93180b18cc457d49a9c1d2094fbf036e10dba4fe8807af899`, 11.8 MB.
- 119 entries, 15.4 MB unpacked. No links, absolute paths or `.git`, so nothing was skipped.
- Kept as it arrived, outside the repository, with the founder's other attachments, and unpacked as it arrived into `design/reference/claude-design/handoff-2/` by this design PR: the zip's SHA-256 checked again there, and 119 files on disk.
- What it holds:
    - `index.html` and `manifest.json`: the 54 artboards, each with its title, size, PNG, HTML, PDF page, where Android's Back goes, and its text scale;
    - `LIRE-MOI.md` and `notes.html`: the answers to the brief's three questions, the demo data, and the typography rules applied;
    - `source-manifest.json`: the ten repository files it was built from, each at a blob that matched `main` when the draft check ran (10 of 10 at `91876cf`); at `d72954b`, 9 of 10, because PR #38 then added FQ33 to `docs/QUESTIONS.md`, and FQ33's default (accept, match or reject with a reason) is what F33 draws;
    - `Mon_Bro_Handoff_2.pdf`: 54 pages, native text, only Source Sans 3 embedded;
    - `editable/`: 54 HTML files and their shared `style.css`;
    - `png/frames/`: 54 PNGs at 2×;
    - `fonts/`: Source Sans 3 Regular, Semibold and Bold, with `OFL.txt`.
- No token was added, so there's no extra JSON.

## What was checked

1. **Every frame the brief names is there:** 54 of 54, titled exactly as the brief and in its order, from F01 "B01 / Invité de retour" to F54 "S01 / Bureau / 200 %" (script compare of `manifest.json` with the brief's list: 0 mismatches).
2. **Sizes.** Every PNG is exactly twice its artboard (0 mismatches). Phone frames 390 wide (F50, F51, F53 at 320); Studio's 27 desk frames 1280 × 800. Full-length heights where the page scrolls (F48 3024, F54 2603). F48, F49, F52 and F54 are at text scale 2. Every phone frame marks where Android's Back goes.
3. **Brand.** Every colour in the HTML is a token of `design/reference/brand/tokens/mon_bro.json`. Coral is used only for the small badge dot, never for text. The wordmark and the B are the brand's SVG paths.
4. **Type.** Only Source Sans 3, with `font-variant-numeric: tabular-nums` on the body.
5. **No photographs.** No `<img>` and no external URL (only the SVG namespace). Documents are a labelled file component; F23's QR is a vector pattern of demo text, labelled "QR de démonstration" (not decoded in the session).
6. **Copy.**
    - Punctuation script over all visible text and labels: no ordinary space before F, !, ?, :, ;; U+202F only between digit groups; "18 h" forms with U+00A0; no whole hour written "08:00". Handoff 1's D2 and D3 don't recur.
    - Tu in buyer frames only, vous in shop and Studio frames only.
    - Plan d'achat, Plan d'offre and Prix du Jour capitalised (ADR-030), including "Créer un Plan d'achat" where the brief wrote it lowercase.
    - F01 reads "Bon retour sur Mon Bro !" (no inferred gender, T47).
    - "Alloué au Plan d'offre" (FQ30's default) on F35.
    - Fixtures only: Ben, Maison Awa · Gounghin, Wednesday 2 December 2026; numbers "00 00 00 27" and "•• •• •• 42" fictional; Studio's code 000027.
7. **The numbers add up.** F35's stock: 50 physical = 5 ordinary reservations + 30 "Alloué au Plan d'offre" + 15 free (spec §09). F26: 4 zones, 6 branches (2 + 2 + 1 + 1). F27 to F30: 4 zones, 6 branches, 0 opportunities.
8. **Blocked actions look blocked.** F29 "Appliquer le changement", F35 "Fusionner les références" and F44 "Confirmer la décision" are the disabled button.
9. **The three questions.**
    - Q1, Moi: one "Espace Pro" card ("Crée ou gère ton activité.", "Accéder à Espace Pro") in the same place for every signed-in account, under "Mes préférences" and above "Me déconnecter". It leads to M01 / Entreprise for a first business, back into an application already started, to the Pro home of the last branch the account may use, or to M21 / Invitation reçue for a pending invitation. The number shows only its last two digits.
    - Q2, tab bars at 200 %: the labels grow with the text (12 to 24 points) instead of shrinking together; the buyer's four tabs wrap to two rows of two, Espace Pro's five to three then two, each target at least 48 points (F48, F49).
    - Q3, Studio's code cells: the digits show, as the build does today; one logical value for typing, paste and autofill; the phone destination stays masked.

## Differences for the build (none blocks the delivery)

- **D1. Studio's sign-in names an operator before anyone is signed in (web lane).** F21 to F25 show "Ben · Administration" at the foot of the sign-in panel. Handoff 1's F46 didn't, and the brief's rail-foot note was for signed-in screens. The build shows no account on a page before sign-in. The web lane's answer (8 December 2026): Studio already shows none, and keeps it so when it rebuilds the steps from F21 to F25.
- **D2. Mockup captions are not product copy.** "Numéro fictif pour cette maquette." (F02, F03), "Délai transmis par le serveur" (F03), "Numéro fictif de démonstration." (F21, F25), "Code affiché fictif · démonstration." (F22, F51, F52), "QR, clé et code fictifs · aucun compte associé." (F23). The build leaves them out. Studio's desk frames (F26 to F47) also carry a "Démonstration" badge, which is not a caption but Studio's environment badge. The web lane's answer: the captions are left out, and the badge keeps saying "Démonstration" on the mock until the contract's `environment` on StudioOverview gives the environment's own; that field is on `main` since the api lane's PR #39 (`api/st1-contract`, `411328d`), and `dev` serves it.
- **D3. F18 "M20 / Aucune boutique" shows a business that exists while asking to start with it.** The header and "Entreprise · Maison Awa" name the business, but the body reads "Commencez par votre entreprise, puis ajoutez votre première boutique." and the action "Commencer l'inscription". The build words it by state, as `LIRE-MOI.md`'s table does: no business yet leads to M01 / Entreprise; a business with no branch leads to its first branch (M01 / Première boutique). App lane, slice 5.
- **D4. F39 "S03 / Motif d'ouverture": the field is labelled "Motif de la décision", and the document shown is "Photo de la façade" (web lane).** The build labels the field for the consultation, not the decision, and applies the flow to the documents the spec protects (FQ34's "Pièce d'identité", "Justificatif de la boutique"); whether the façade photo is protected is the spec's, not the frame's. The web lane's answer: it settles both in its slice 2 (`web/st1-studio-verification`, S03).
- **D5. F20's cashier activities are words FQ34 doesn't name.** "Vérifier les codes de retrait", "Confirmer la remise des produits", "Enregistrer les paiements au comptoir". The web lane's answer: Studio shows no staff capabilities, so the app uses F20's words in slice 7 (`app/st1-pro-storefront-staff`), and tells the web lane if FQ34 grows.
- **D6. M04's empty line differs from the Stage 0 build (app lane).** F12 and F49: "Vos retraits, exceptions et demandes sans réponse apparaîtront ici." The shell's `apps/mobile/strings/pro.json` (`homeBody`) says "Les retraits du jour, les exceptions et les recherches sans réponse apparaîtront ici, en premier." The build takes the frame's text when slice 9 (`app/st1-frames`) rebuilds M04 from F12 and F49. The frame's actions ("Créer un Plan d'offre", "Confirmer mes Prix du Jour") are handoff 0's F19 labels; FQ34's activity names are the verification panel's, a different place.
- **D7. The roles' words (app lane).** F11 ("Rôle actif · Caisse") and F20 ("Rôle", "Caisse") name the cashier's role by its function, a word that doesn't assume a gender. Handoff 1's F43 and F44 use "Caissière" and "Vendeuse", which do (T47). The build names each of spec §18's five roles (owner, manager, sales clerk, cashier, finance) with a word that doesn't assume a gender, taking "Caisse" from F11 and F20. The specs give no French role names, so slice 5, which first shows a role (M03 / Rôle actif), adds them to `docs/QUESTIONS.md` with that default, and to FQ34's shared words if Studio shows them.

## Not checked here

- Rendering the HTML through Playwright: the PNGs already match the artboards at 2×.
- 48-point targets measured frame by frame (the CSS sets `min-height: 48px` on buttons, links, chips and tabs).
- Contrast measured pixel by pixel: the tokens' pairs were measured in the starter pack.
- A side-by-side of every frame with the spec's screen rows beyond the text, the classes and four contact sheets (F09, F11, F18, F20; F48, F49; F21, F23, F35, F40), which were looked at.

## What the design PR did (app lane, 8 December 2026)

- **Checked the zip again:** its SHA-256 matches the line above, and it unpacked to 119 files, the number the draft gives, with no links. The unpacked delivery and the named frames went in one commit, not the two `docs/DESIGN-HANDOFF.md`'s step 2 describes; the files in `claude-design/handoff-2/` are byte for byte the zip's, which the PR's review compared.
- **Named the files** by `docs/DESIGN-HANDOFF.md`'s naming rule, from each artboard's title in `manifest.json`, with the script below: a frame "<id> / <state>" became `screens/<slug>.png`, a narrow or 200 % frame `screens/<slug>-320.png` or `-200.png`. 47 titles matched an inventory state's slug; the seven narrow and 200 % frames (F48 to F54) went on their base state's row (B04 / Peu d'offres, M04 / Rien à traiter, M07 / Aucun résultat, S01 / Connexion, S01 / Bureau), so no state was added.
- **Copied the delivered PNGs as they are,** rather than rendering the HTML again: each is exactly twice its artboard in `manifest.json` (the script asserts it for every file). Nothing in a frame was changed.
- **Replaced one frame:** `screens/B01-invite-de-retour.png` is now F01 of handoff 2 (SHA-256 starting `d3404ff1`); handoff 1's F02 (starting `418ea198`) stays as it arrived in `claude-design/handoff-1/png/frames/` (ADR-021).
- **Marked the states** in `design/reference/INVENTORY.md`: 47, with the frame's file and its key: the 27 states the brief asked for (`requested 2`), the 19 Stage 0 states built from components, and B01 / Invité de retour (`built` from handoff 1's F02). 40 are `received 2`. The other seven, S01's six geography states and S14 / Réservé aux administrateurs (F26 to F31, F47), the web lane built from the export before this PR (`web/st1-studio-geography`, PR #41): they stay `built`, with their file now in `screens/`. The states already `built` from a frame whose narrow or 200 % frame arrived kept their status, with the file named beside theirs. The counts line is rewritten.
- **The differences above** are written into the rows they touch, and are for the build: the rule wins until the founder decides. No question is added to `docs/QUESTIONS.md` here: D5's words are F20's, which neither lane's other screens name, and D7's question goes in with slice 5, the first to show a role.

## The files

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B01 / Invité de retour | `screens/B01-invite-de-retour.png` (780×1874) | `d3404ff1ca6b6567` |
| F02 | B02 / Numéro / Hors ligne | `screens/B02-numero-hors-ligne.png` (780×1688) | `43887913574dc369` |
| F03 | B02 / Numéro / Trop d'essais | `screens/B02-numero-trop-d-essais.png` (780×1688) | `6706aba96400f54f` |
| F04 | B02 / Code / Indisponible | `screens/B02-code-indisponible.png` (780×1688) | `e5b54ae67445b7c0` |
| F05 | B02 / Vérification interrompue / Sans lien | `screens/B02-verification-interrompue-sans-lien.png` (780×1688) | `cd5ff067effec13d` |
| F06 | B08 / Aucune recherche | `screens/B08-aucune-recherche.png` (780×1688) | `414739f123f956d9` |
| F07 | B15 / Aucun plan dans tes zones | `screens/B15-aucun-plan-dans-tes-zones.png` (780×1688) | `1e7e3f0eceaf34e4` |
| F08 | B15 / Aucun plan d'achat | `screens/B15-aucun-plan-d-achat.png` (780×1688) | `951b5eb58f98e64c` |
| F09 | B29 / Moi | `screens/B29-moi.png` (780×1688) | `adf934144d3aa831` |
| F10 | B29 / Moi, invité | `screens/B29-moi-invite.png` (780×1688) | `5bca8155ed963b70` |
| F11 | M03 / Accès refusé | `screens/M03-acces-refuse.png` (780×1688) | `5c675c91d4a5022c` |
| F12 | M04 / Rien à traiter | `screens/M04-rien-a-traiter.png` (780×1688) | `2efa1f13b42e5378` |
| F13 | M05 / Aucune demande | `screens/M05-aucune-demande.png` (780×1688) | `962f9aac934e44fa` |
| F14 | M06 / Aucune offre | `screens/M06-aucune-offre.png` (780×1688) | `ab6dade5814a2d78` |
| F15 | M07 / Aucun résultat | `screens/M07-aucun-resultat.png` (780×1688) | `0f2c62eaef5d8aaf` |
| F16 | M11 / Aucun article | `screens/M11-aucun-article.png` (780×1688) | `35458715ed6fe8eb` |
| F17 | M16 / Aucune vente | `screens/M16-aucune-vente.png` (780×1688) | `bcfdb97536ba3020` |
| F18 | M20 / Aucune boutique | `screens/M20-aucune-boutique.png` (780×1688) | `3759e1b98a85b45c` |
| F19 | M21 / Seul membre | `screens/M21-seul-membre.png` (780×1688) | `0c8e7d0241efbc9d` |
| F20 | M21 / Invitation reçue | `screens/M21-invitation-recue.png` (780×1908) | `e4e125fce8f2b4b3` |
| F21 | S01 / Connexion / Numéro | `screens/S01-connexion-numero.png` (2560×1600) | `92fb17712df21311` |
| F22 | S01 / Connexion / Code | `screens/S01-connexion-code.png` (2560×1600) | `f361613a6beda057` |
| F23 | S01 / Connexion / Enrôlement | `screens/S01-connexion-enrolement.png` (2560×1600) | `42410f0151298b7e` |
| F24 | S01 / Connexion / Compte bloqué | `screens/S01-connexion-compte-bloque.png` (2560×1600) | `d47198ac593a7ed3` |
| F25 | S01 / Connexion / Accès refusé | `screens/S01-connexion-acces-refuse.png` (2560×1600) | `a2ca5f85c9ec7350` |
| F26 | S01 / Localités et zones | `screens/S01-localites-et-zones.png` (2560×1600) | `74b73499cb700697` |
| F27 | S01 / Activer une localité | `screens/S01-activer-une-localite.png` (2560×1600) | `30e1a44e811d9671` |
| F28 | S01 / Désactiver une localité | `screens/S01-desactiver-une-localite.png` (2560×1600) | `edb7a46111e62e75` |
| F29 | S01 / Aperçu périmé | `screens/S01-apercu-perime.png` (2560×1600) | `20b954c9d2285503` |
| F30 | S01 / Changement appliqué | `screens/S01-changement-applique.png` (2560×1600) | `681816c7a80ea32c` |
| F31 | S01 / Historique | `screens/S01-historique.png` (2560×1600) | `c90ab07999a97c06` |
| F32 | S02 / Choisir la cible | `screens/S02-choisir-la-cible.png` (2560×1600) | `93362f1df936d7c3` |
| F33 | S02 / Proposition | `screens/S02-proposition.png` (2560×1600) | `846e57d362733b75` |
| F34 | S02 / Refus avec motif | `screens/S02-refus-avec-motif.png` (2560×1600) | `874fc72da5a4c65e` |
| F35 | S02 / Fusion bloquée | `screens/S02-fusion-bloquee.png` (2560×1600) | `f832ba0d7f067ba0` |
| F36 | S02 / Fusion faite | `screens/S02-fusion-faite.png` (2560×1600) | `3c1bc968903fe799` |
| F37 | S02 / File vide | `screens/S02-file-vide.png` (2560×1600) | `07a19dc70e2af7c8` |
| F38 | S03 / File filtrée | `screens/S03-file-filtree.png` (2560×1600) | `c49cc71e986ab340` |
| F39 | S03 / Motif d'ouverture | `screens/S03-motif-d-ouverture.png` (2560×1600) | `8a537afd163d5563` |
| F40 | S03 / Document protégé | `screens/S03-document-protege.png` (2560×1600) | `3567e43d5f0bd954` |
| F41 | S03 / Lien expiré | `screens/S03-lien-expire.png` (2560×1600) | `77706696871dfc60` |
| F42 | S03 / Refuser | `screens/S03-refuser.png` (2560×1600) | `8aeeaba989aa2b04` |
| F43 | S03 / Décision enregistrée | `screens/S03-decision-enregistree.png` (2560×1600) | `bcf0545583d8fa56` |
| F44 | S03 / Conflit de version | `screens/S03-conflit-de-version.png` (2560×1600) | `bf796dd6fef98aad` |
| F45 | S14 / Aperçu d'un interrupteur | `screens/S14-apercu-d-un-interrupteur.png` (2560×1600) | `cec0b558bb12be6a` |
| F46 | S14 / Historique | `screens/S14-historique.png` (2560×1600) | `827f300ca881d8a4` |
| F47 | S14 / Réservé aux administrateurs | `screens/S14-reserve-aux-administrateurs.png` (2560×1600) | `fdef077cd2cd7ccb` |
| F48 | B04 / Peu d'offres / 200 % | `screens/B04-peu-d-offres-200.png` (780×6048) | `9c11dba769baacf1` |
| F49 | M04 / Rien à traiter / 200 % | `screens/M04-rien-a-traiter-200.png` (780×3670) | `3d00f83326fc7faf` |
| F50 | M07 / Aucun résultat / 320 | `screens/M07-aucun-resultat-320.png` (640×1688) | `aa81b878a7fc4573` |
| F51 | S01 / Connexion / 320 | `screens/S01-connexion-320.png` (640×1688) | `88a6d3b3104a97de` |
| F52 | S01 / Connexion / 200 % | `screens/S01-connexion-200.png` (780×2886) | `182b4987315d2ca0` |
| F53 | S01 / Bureau / 320 | `screens/S01-bureau-320.png` (640×2726) | `32d2cf3f3720710f` |
| F54 | S01 / Bureau / 200 % | `screens/S01-bureau-200.png` (780×5206) | `c674078e0b4e38d2` |

## The naming script

Run from the repository root with the delivery unpacked into `design/reference/claude-design/handoff-2/` (`python3 -I place.py /tmp/placed-2.json`); it wrote the 54 files in `screens/` and printed `54`.

```python
# Names handoff 2's PNGs by docs/DESIGN-HANDOFF.md's naming rule (app/st1-handoff-2), as handoff 0's
# script did (docs/design/handoff-0/check.md, "The naming script"): each frame's title to its slug,
# every PNG checked at twice its artboard, copied as delivered into design/reference/screens/.
# Run from the repository root: python3 -I place.py /tmp/placed-2.json
import hashlib
import json
import re
import shutil
import struct
import sys
import unicodedata

BASE = "design/reference/claude-design/handoff-2/"


def slug(title):
    sid, _, rest = title.partition(" / ")
    rest = rest.replace("200 %", "200")
    plain = unicodedata.normalize("NFKD", rest)
    plain = "".join(c for c in plain if not unicodedata.combining(c)).lower()
    plain = re.sub(r"[^a-z0-9]+", "-", plain).strip("-")
    return sid + ("-" + plain if plain else "")


def dims(path):
    with open(path, "rb") as f:
        head = f.read(24)
    return struct.unpack(">II", head[16:24])


placed = []
for board in json.load(open(BASE + "manifest.json", encoding="utf-8"))["artboards"]:
    src = BASE + board["png"]
    width, height = dims(src)
    assert (width, height) == (board["width"] * 2, board["height"] * 2), (src, width, height)
    assert board["group"] == "frames", board
    dst = "design/reference/screens/" + slug(board["title"]) + ".png"
    shutil.copyfile(src, dst)
    digest = hashlib.sha256(open(dst, "rb").read()).hexdigest()
    placed.append((board["key"], board["title"], dst, width, height, digest))
json.dump(placed, open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/placed-2.json", "w"), ensure_ascii=False, indent=0)
print(len(placed))
```
