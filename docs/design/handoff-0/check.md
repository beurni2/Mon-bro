# Handoff 0: the check of Claude Design's delivery

First checked by the api thread on 7 December 2026 (its draft check, kept with the founder's attachment outside the repository), against `docs/design/handoff-0/brief.md` and `docs/DESIGN-HANDOFF.md`. Brought into the repository and checked again by the app lane on 8 December 2026, in the design PR `app/st0-handoff-0`, which brings handoffs 0 and 1 in together: the founder sent both before either was on `main`, and one PR keeps `design/reference/INVENTORY.md` from conflicting with itself.

## The file

- `Mon_Bro_Design_Handoff_0.zip`, attached by the founder on 7 December 2026 at 12:26 UTC. SHA-256 `fb56980045233ffbe2f4bf09c8d91fbb42802104d008fce45b536ddd68031b74`, 10.8 MB.
- 100 entries, 14.3 MB unpacked. No links, absolute paths or `.git`, so nothing was skipped.
- Kept as it arrived, outside the repository, with the founder's other attachments, and unpacked as it arrived into `design/reference/claude-design/handoff-0/` by the app lane's design PR (`app/st0-handoff-0`, 8 December 2026): the zip's SHA-256 checked again there, and the same number of files on disk.
- What it holds:
    - `index.html` and `manifest.json`: the 45 artboards, each with its title, size, PNG, HTML and PDF page;
    - `DECISIONS.md` and `decisions.html`: the answers to the brief's four questions, and the demo data chosen;
    - `Mon_Bro_Handoff_0.pdf`: 45 pages with native text;
    - `editable/`: 45 HTML files and their shared `style.css`;
    - `png/frames/` (23) and `png/sheets/` (22), at 2×;
    - `fonts/`: Source Sans 3 Regular, Semibold and Bold, with `OFL.txt`.
- No token was added, so there's no extra JSON.

## What was checked

1. **Every frame the brief names is there.**
    - Part 2: 23 of 23, titled exactly as the brief (F01 "B04 / Entrée" to F23 "W01 / Campagne"), in its order.
    - Part 1: all 14 groups, across 22 sheets:

        | Group | Sheets |
        |---|---|
        | 1 | C01, C02 |
        | 2 | C03 to C05 |
        | 3 | C06, C07 |
        | 4 | C08 |
        | 5 | C09 |
        | 6 | C10, C11 |
        | 7 | C12, C13, with all eight statuses |
        | 8 | C14 |
        | 9 | C15 |
        | 10 | C16, C17 |
        | 11 | C18 |
        | 12 | C19 |
        | 13 | C20 at 1280, C21 at 390, with both empty queues |
        | 14 | C22 |
2. **Sizes.** Every PNG is exactly twice its artboard in `manifest.json`:
    - 390 points wide;
    - 320 for "B16 / Paliers / Acompte / 320";
    - 1280 × 800 for S10 (2560 × 1600 pixels).

    Heights show the whole scroll, from 820 to 2603 points, not 844 (see D5).
3. **Brand.**
    - Every colour is a token from `design/reference/brand/tokens/mon_bro.json`. The one exception is a translucent white rule on forest.
    - The wordmark and the B are the brand files' own SVG paths, byte for byte.
    - Coral #E05C48 appears only as the small dot on the "Plan d'achat" badge.
4. **Type.**
    - The PDF embeds only Source Sans 3 (Regular, Semibold and Bold).
    - The HTML loads only those three files, with tabular figures set everywhere.
5. **No photographs.**
    - No `<img>` and no external URL.
    - Every product shows the labelled "Photo du produit" state.
6. **Copy.**
    - Every amount uses narrow no-break spaces: 386 of 386.
    - Plan d'achat, Plan d'offre and Prix du Jour are always capitalised (FQ27).
    - Tu for buyers, vous for shops (M04, M08, M17).
    - Fixtures only: Ben, Debby and the six named shops.
    - The scenario's dates: 2 décembre, a close on 4 décembre à 18 h, pickup du 5 au 7 décembre.
7. **Part 2's corrections.** Each was checked in its frame, and all are applied except half of item 5 (D1):
    - B04: maximum, upfront amount and "24/30 paiements confirmés";
    - B04 / Suite: the rice card's brand, pack and "confirmé aujourd'hui à 08:40";
    - B09: charges, availability, expiry, and the Recherches tab active;
    - B11: availability, and "Aujourd'hui à 08:40" on every row;
    - B16: the missing-photo state;
    - B17: consent unchecked, the reason beside it and "Payer 3 000 F CFA" disabled;
    - B33: "Prix souhaité" in soft coral;
    - B34 / Propositions: each proposal's product, condition, maximum, provisional price, upfront amount and close;
    - B34 / Hors de tes zones: the notice on a neutral surface, not sunshine;
    - B35: the selected chip marked by its border and a check;
    - M04: pickups, exceptions and unanswered requests first, with Espace Pro's tabs;
    - M08: brand and pack on both rows;
    - S10: the rail of ux §01, and IR-4827 distinct from RF-1028;
    - W01: the missing-photo state, the maximum and the upfront amount.
8. **The money in the frames adds up.**
    - The tier price is right at 17 and at 24 confirmed: 13 500 F and 12 000 F.
    - "Encore 3" and "Encore 6" are right.
    - The balances: 13 500 − 3 000 = 10 500, and the maximum balance 15 000 − 3 000 = 12 000.
    - The refund: 15 000 − 10 000 = 5 000.
    - The pickup payment: 10 000 − 3 000 = 7 000.
9. **The four questions.**
    - Q1: notices and money statuses use a neutral surface with a written state, and sunshine stays with Plans d'offre and provisional prices. That is FQ9's default.
    - Q2: "paiements confirmés" everywhere. That is FQ7's default.
    - Q3: the rail is ux §01's seven destinations, with refunds under Finances → Remboursements. That is FQ8's default.
    - Q4: coral is used only for the badge's dot.

    So the founder can answer FQ7, FQ8 and FQ9 by accepting these.

## Differences for the build (none blocks the delivery)

- **D1. B15 / Plans d'offre:** two of the three cards are placeholders.
    - The rice and solar-kit cards show "À confirmer" for the maximum and the upfront amount, and "Disponibilité et clôture à confirmer". A published Plan d'offre always has its maximum, upfront amount, availability and close (ux §03), so the build gives each card the first card's anatomy with fixture values, and never shows "À confirmer".
    - The rice card also reads "Riz parfumé · 25 kg" instead of the exact product "Riz parfumé · Marque du Marché · sac de 25 kg" (ux §03).
- **D2. C17, the phone field:** the input masks the number while it's typed ("•• •• •• 27"). ux §04 masks the destination on the code step, and the number entry shows the digits typed. To raise with handoff 1's "B02 / Numéro".
- **D3. C13, "Minimum non atteint":** "Ton acompte de 3 000 F CFA doit être remboursé." The refund's words belong to a refund the partner has confirmed (T47). The build's string names the amount to be returned without that word.
- **D4. Punctuation:** 13 strings have an ordinary space before "!" or "?" ("Bonjour Ben !"). The build's strings use a no-break space, as the copy lint requires (T48).
- **D5. Frame heights:** each frame shows its whole scroll instead of 844 points. The naming rule expects 780 × 1688 pixels. Keeping the full-length frames shows every element. The contact sheets scale them, and the app lane says so in the inventory.

## Not checked here

- Rendering the HTML through Playwright: the PNGs already match the artboards at 2×.
- A side-by-side comparison of every sheet with ux §03, beyond the text and the classes above.
- Contrast measured pixel by pixel: the tokens' pairs were measured in the starter pack.

## What the design PR did (app lane, 8 December 2026)

- **Checked the zip again:** its SHA-256 matches the line above, and it unpacked to the number of files `manifest.json` and the draft give, with no links.
- **Named the files** by `docs/DESIGN-HANDOFF.md`'s naming rule, from each artboard's title in `manifest.json`: a frame "<id> / <state>" became `screens/<slug>.png`, a narrow or 200 % frame `screens/<slug>-320.png` or `-200.png`, and a sheet "<group> / <name>" `components/components-<slug>.png`. Every title matched an inventory state's slug, so no state was added.
- **Copied the delivered PNGs as they are,** rather than rendering the HTML again: each is exactly twice its artboard in `manifest.json` (the naming script below asserted it for every file). They are Claude Design's own renders: the PDF embeds only Source Sans 3 and the HTML loads only the three files in `fonts/` (the api thread's check, item 4), and B01 / Nouvel invité and B02 / Numéro were looked at; no frame was rendered again in the session, so no font could be swapped in by it. Nothing in a frame was changed.
- **Kept the full-length frames** (handoff 0's D5): heights follow each frame's scroll, not 844 points. The `app` workflow's contact sheets scale them.
- **Marked the states** in `design/reference/INVENTORY.md`: `received 0`, with the frame's file and its key; the states already `built` from a frame kept their status, with the file now named.
- **One more difference, D6, found by this PR's review:** every amount in the delivery's HTML (202 of them) puts a narrow no-break space (U+202F) before "F" and "F CFA", where T48 puts a no-break space (U+00A0) there and the narrow one only between the groups of digits. So item 6's "386 of 386" counts the spaces between groups, not the one before the currency. Handoff 1's check finds the same in F20 (its D1). The build writes every amount through `formatAmount` and `formatAmountShort` (`@monbro/domain/format`), never from a frame's text.
- **The differences above** are written into the rows they touch, and are for the build: the rule wins until the founder decides. D2 is resolved by handoff 1's B02 / Numéro, which shows the digits as they're typed.

## The files

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B04 / Entrée | `screens/B04-entree.png` (780×2670) | `ec9577f597eb46b3` |
| F02 | B04 / Suite | `screens/B04-suite.png` (780×1640) | `b24a51e46b74c906` |
| F03 | B09 / Comparer | `screens/B09-comparer.png` (780×2432) | `4809b602b073e57f` |
| F04 | B11 / Plusieurs prix | `screens/B11-plusieurs-prix.png` (780×2048) | `5939fec2e357f417` |
| F05 | B15 / Plans d'offre | `screens/B15-plans-d-offre.png` (780×3536) | `bff68c2335c2a7df` |
| F06 | B15 / Plans d'achat | `screens/B15-plans-d-achat.png` (780×1640) | `7632d5a6eb534709` |
| F07 | B16 / Paliers / Acompte | `screens/B16-paliers-acompte.png` (780×1752) | `934da573c73ca09a` |
| F08 | B16 / Paiement intégral | `screens/B16-paiement-integral.png` (780×1752) | `42de316da887844f` |
| F09 | B16 / Paliers / Acompte / 320 | `screens/B16-paliers-acompte-320.png` (640×1866) | `aa65fa387e4f6249` |
| F10 | B16 / Paliers / Acompte / 200 % | `screens/B16-paliers-acompte-200.png` (780×5206) | `5d5e1b7b5a7a3e59` |
| F11 | B17 / Acompte / Consentement à donner | `screens/B17-acompte-consentement-a-donner.png` (780×2092) | `db6ea12f051461ff` |
| F12 | B17 / Acompte / Consentement accepté | `screens/B17-acompte-consentement-accepte.png` (780×2036) | `af55e12a26913a11` |
| F13 | B19 / Paiement en vérification | `screens/B19-paiement-en-verification.png` (780×1640) | `bdf30539ad1b1f1a` |
| F14 | B21 / Prix final / Remboursement en cours | `screens/B21-prix-final-remboursement-en-cours.png` (780×1640) | `fdcaec4d0c861633` |
| F15 | B33 / Détail | `screens/B33-detail.png` (780×1640) | `0a6d7572c8bf6f41` |
| F16 | B34 / Propositions | `screens/B34-propositions.png` (780×2370) | `3d4b1db7a2075401` |
| F17 | B34 / Hors de tes zones | `screens/B34-hors-de-tes-zones.png` (780×1640) | `b70b3c7746ff33fc` |
| F18 | B35 / Mes plans | `screens/B35-mes-plans.png` (780×1640) | `658ff2c85058f720` |
| F19 | M04 / Tableau de bord | `screens/M04-tableau-de-bord.png` (780×1640) | `ffcd4d988ef80133` |
| F20 | M08 / Confirmer mes prix | `screens/M08-confirmer-mes-prix.png` (780×1640) | `552c98f1fa9accaf` |
| F21 | M17 / Retrait / Acquittement | `screens/M17-retrait-acquittement.png` (780×1640) | `aa9381c0517d3556` |
| F22 | S10 / Remboursement / Bureau | `screens/S10-remboursement-bureau.png` (2560×1600) | `142b3bd6d3ba45dd` |
| F23 | W01 / Campagne | `screens/W01-campagne.png` (780×1750) | `662332184741df32` |
| C01 | 01a / Typographie | `components/components-01a-typographie.png` (780×1864) | `20471c65df7338b1` |
| C02 | 01b / Couleurs | `components/components-01b-couleurs.png` (780×3352) | `1dc4c3e4f9c5e7eb` |
| C03 | 02a / Bouton principal | `components/components-02a-bouton-principal.png` (780×2140) | `47d3816b76868745` |
| C04 | 02b / Bouton secondaire | `components/components-02b-bouton-secondaire.png` (780×1424) | `62aa7250d1f04624` |
| C05 | 02c / Bouton texte | `components/components-02c-bouton-texte.png` (780×1424) | `c668d03a9bec74ff` |
| C06 | 03a / Offre privée et Prix du Jour | `components/components-03a-offre-privee-et-prix-du-jour.png` (780×2406) | `48353db6f284497e` |
| C07 | 03b / Plans collectifs | `components/components-03b-plans-collectifs.png` (780×2036) | `e0ce046215ecbe1e` |
| C08 | 04 / Récapitulatif des montants | `components/components-04-recapitulatif-des-montants.png` (780×748) | `572b65c4317390de` |
| C09 | 05 / Zones et boutique | `components/components-05-zones-et-boutique.png` (780×3090) | `5bd7ce9e3b731fca` |
| C10 | 06a / Paliers de prix | `components/components-06a-paliers-de-prix.png` (780×1602) | `55b63b378c277613` |
| C11 | 06b / Paliers à 200 % | `components/components-06b-paliers-a-200.png` (780×2454) | `2861326640d2cc2d` |
| C12 | 07a / Paiement et remboursement | `components/components-07a-paiement-et-remboursement.png` (780×2580) | `0b6580d68254d7f8` |
| C13 | 07b / Clôture et résultat | `components/components-07b-cloture-et-resultat.png` (780×2536) | `9fc78a9ffb47e1c2` |
| C14 | 08 / Sélection et consentement | `components/components-08-selection-et-consentement.png` (780×1900) | `f30c753b135f7d95` |
| C15 | 09 / Galerie produit | `components/components-09-galerie-produit.png` (780×2452) | `f4e8551671ff699e` |
| C16 | 10a / Texte et montant | `components/components-10a-texte-et-montant.png` (780×2976) | `81fe8e369f5d2a23` |
| C17 | 10b / Numéro et code | `components/components-10b-numero-et-code.png` (780×3980) | `4d91553d53e33ed4` |
| C18 | 11 / Navigation | `components/components-11-navigation.png` (780×5122) | `e7c48a69103d04b2` |
| C19 | 12 / Retours d’état | `components/components-12-retours-d-etat.png` (780×3516) | `60e3db849de1611d` |
| C20 | 13a / Studio · 1280 | `components/components-13a-studio-1280.png` (2560×6654) | `dbbbd3382a354119` |
| C21 | 13b / Studio · 390 | `components/components-13b-studio-390.png` (780×7536) | `500305a0526b9289` |
| C22 | 14 / Page publique | `components/components-14-page-publique.png` (780×1024) | `5a77b95698c1809e` |

## The naming script

Run from the repository root with both deliveries unpacked (`python3 -I place.py /tmp/placed.json`); it wrote `screens/` and `components/` for both handoffs, and the review of this PR ran it again on a copy and got the same bytes.

```python
# Names handoffs 0 and 1's PNGs by docs/DESIGN-HANDOFF.md's naming rule (app/st0-handoff-0).
# Run from the repository root: python3 -I docs/design/handoff-0/tools/place.py
import json,unicodedata,re,shutil,struct,sys,hashlib
def slug(t):
    sid,_,rest=t.partition(' / ')
    rest=rest.replace('200 %','200')
    r=unicodedata.normalize('NFKD',rest); r=''.join(c for c in r if not unicodedata.combining(c)).lower()
    r=re.sub(r'[^a-z0-9]+','-',r).strip('-')
    return sid+('-'+r if r else '')
def dims(p):
    b=open(p,'rb').read(24); return struct.unpack('>II',b[16:24])
out=[]
for n in (0,1):
  base=f'design/reference/claude-design/handoff-{n}/'
  m=json.load(open(base+'manifest.json'))
  for a in m['artboards']:
    src=base+a['png']; w,h=dims(src)
    assert (w,h)==(a['width']*2,a['height']*2),(src,w,h)
    if a['group']=='frames': dst='design/reference/screens/'+slug(a['title'])+'.png'
    else: dst='design/reference/components/components-'+slug(a['title'])+'.png'
    shutil.copyfile(src,dst)
    out.append((n,a['key'],a['title'],dst,w,h,hashlib.sha256(open(dst,'rb').read()).hexdigest()))
json.dump(out,open(sys.argv[1] if len(sys.argv)>1 else '/tmp/placed.json','w'),ensure_ascii=False,indent=0)
print(len(out))
```
