# Stage 3 (web): Studio and the public page for Le Prix du Jour

Branch `web/st3-plan`. Lane: web. Written on 24 December 2026 by the web thread, once the founder started Stage 3 ("Start Stage 3 now", 01:20 UTC, by card in the project chat). The api lane's and the app lane's plans are `docs/plans/stage-3-api.md` and `docs/plans/stage-3-app.md`.

## 1. Goal

`docs/MILESTONES.md`, Stage 3, web: "Studio's moderation of sampled retail prices (S05), and catalog upkeep (S02)." With the shop's prices on its public page (W03), whose section has been empty since Stage 2.

Three things, in the order they're needed:
1. **Say which packs Le Prix du Jour compares.** Until Studio marks one, no shop has a price to confirm (M08) and no buyer has anything to compare (B10): cat §9.3, "Only published variants explicitly enabled for Prix du Jour are comparable."
2. **Show a shop's current prices on its public page** (spec §21; T2).
3. **Check that some of the prices shown are honoured** (spec §19, §35), and take down one that isn't.

Sources: spec §6, §19, §21, §35 · cat §2.2, §9 · ai §8, §16 · ux §19, §21, §27 (S02, S05, W03) · studio §6.3, §8.5, §13 (FS-04, FS-11), §14.1 · ADR-066. Invariants: T1, T2, T4, T6, T7, T8, T9, T11, T47, T51, T52, T54, T59, T64, T65, T66, T67, T72.

## 2. Where it starts

- **A product has one page** (`/catalogue/produits/<id>`): what it is, its versions, its actions, each on a page of its own ("Modifier", "Archiver"). Its archive previews what stops and what stays, asks a reason and applies that preview once (T54). Only administrators open Catalogue.
- **Assistance** has Dossiers, Signalements and Comptes. "Activité du marché" (studio §8.5) keeps its place for this stage (`docs/plans/studio-redesign-map.md`, `S05-prix-du-jour`).
- **The public page** says « Aucun prix récent » for every shop. It's rendered at each visit and never kept (`force-dynamic`, `no-store`).
- **The switch** `daily_prices` exists in Réglages, Fonctions.
- **The contract has nothing of it yet.** Each slice is built on the mock from the api lane's contract, then checked on `dev`.

## 3. The slices, in order

One branch and one pull request each, through the usual loop, one web pull request open at a time. Studio's redesign ends beside them: slice 2 starts as soon as its contract is on `main`, between two redesign pull requests if it comes to that.

| # | Branch | What | Needs (api) | Done when |
|---|---|---|---|---|
| 1 | `web/st3-plan` | This plan, with its questions (FQ118, FQ119, FQ121), and the inventory's rows | None | The founder's approval |
| 2 | `web/st3-followed-packs` | **A pack followed in Le Prix du Jour (S02).** On the page of a published variant, one fact, « Le Prix du Jour », « Non suivi » or « Suivi depuis le 24 novembre », and one action: « Suivre dans Le Prix du Jour » or « Arrêter le suivi », each on its own page (`…/prix-du-jour`): the exact pack as buyers read it, what starts or stops, the reason, one button and « Annuler ». A definition that isn't exact enough can't be followed: the page names what's missing (cat §9.3: the grade, the pack, the unit). Stopping says what stops and what stays (the product, the shops' registrations, the reservations already made: T72), with a count of each thing the api lane already keeps: prices first, inquiries and alerts as they arrive. A family has neither the fact nor the action, since only a variant or an approved generic pack is ever compared (cat §2.2). Archiving or merging a followed pack says the same before it's confirmed. In Produits, one filter, « Suivis dans Le Prix du Jour ». The merge page's search moves to Studio's own (`listStudioCatalog`), so that the api lane can retire `searchVariants`. **First, because the app's price list (M08) shows only followed packs** | Contract 1 to 4 | Followed and stopped on the mock, then on `dev` with the founder's yes; the tests of section 6 |
| 3 | `web/st3-public-prices` | **A shop's current prices on its public page (W03),** from the one frame of handoff 6 (received on 24 December): each pack with its photo's place, the amount, « En stock » and when it was confirmed, by day and hour (« 2 décembre à 08:40 », where the frame has « aujourd’hui », which a page left open would make false: T48), then one line, « Prix en boutique, valables 24 heures après leur confirmation. » The three latest show; the others open in place under « Voir tous les prix », without a script. The page keeps its « Plans d’offre » section, which the frame leaves out. It shows exactly what the comparison would show of this shop at that moment, so never an unavailable product, a withdrawn or expired price, nor anything of a closed shop or while the switch is off. No other shop's price, no comparison, no button (FQ122). None: the section stays as it is today | Contract 6 | A06's public half: a price in its 24th hour is there, gone at the hour; nothing outside the public projection (T9) |
| 4 | `web/st3-price-checks` | **The checks of sampled prices (S05),** « Assistance », « Activité du marché », « Prix du Jour »: the day's prices to check, one table (FQ118); one price, with the shop's address and hours and what it confirmed, then « Résultat du contrôle », one choice of three, each with what it does written under it: « Prix respecté », nothing changes; « Prix différent », the price leaves Le Prix du Jour; « Produit indisponible », the same, with its own words to the shop. A shop found closed needs no result: its price leaves the list at the end of its 24 hours. Before the one button, the page says what a withdrawal does: the price leaves at once, reservations already made keep theirs (T72), the shop reads why and may confirm again (FQ120). The result is always kept against the price that was checked; if the shop changed it meanwhile, or its 24 hours ended, there's nothing left to withdraw and the page says so. The checks done: the same table filtered, and one line above it, « Prix respectés · 17 sur 20 contrôles sur 30 jours », the unavailable products counted apart (spec §35) | Contract 5 | Each result on the mock; the tests of section 6 |
| 5 | `web/st3-price-guidance` | **The guidance's own switch and use:** Le Prix du Jour's guidance among the AI's switches (Fonctions) and measures (Usage), in their words, when the api lane adds its mode (T66). Words and rows only | Contract 7 | Off and on, previewed, on the mock |

Slices 3 and 4 may change places: 3 waits for the contract's part 1, 4 for its part 2 and the founder's answers.

**What each slice keeps to:** the redesign's rules (title, one line, filters, content, actions; one main action; each thing said once), `useStep` for every send, `src/roles.ts` to hide and the API to refuse (T6), the browser given only the fields shown (T9), « vous » or a neutral verb.

## 4. States

At 1280, 390, 320 and 200 % text, with axe and the keyboard, and in `e2e/pages.ts`, `ways-out.spec.ts` and `resend.spec.ts`. Studio has no frame to wait for (ADR-066); each is a row of the inventory, marked `new` by this plan. W03's row comes with its frame, in the app lane's `app/st3-handoff-6`.

- **S02 / Prix du Jour:** a pack not followed; followed; follow; the definition incomplete; stop; recorded; no answer; changed meanwhile. Archiving or merging a followed pack. Produits filtered on the followed packs; none followed yet.
- **S05 / Prix du Jour:** the day's prices; nothing to check; one price; each of the three results chosen; recorded, held and withdrawn; the price changed or ended meanwhile; no answer; the checks done; support, who reads.
- **W03 / Prix du Jour:** current prices; more than the page shows at first; none (built).

## 5. What the web asks of the contract

Descriptions, not names; the api lane decides the shapes.

1. **On a variant's answer:** followed or not, and since when; whether its definition is exact enough and, if not, what's missing, by attribute.
2. **Follow:** a command with the reason, on the version read, under a key.
3. **Stop following:** a preview of what stops and what stays, with the counts that exist, then the command that applies it with the reason, as archiving does. Archiving a followed pack, or merging it into another, previews the same.
4. **The products' list:** a filter on the followed ones.
5. **The checks:** the day's list by zone, and the checks done, with a cursor and the two counts over 30 days; one check: the pack, the shop, its zone, address and hours, the amount and its times; the result with its note, on the quote it was drawn from, under a key. The withdrawal happens with the result, in one command, only if that quote is still the current one; the answer says which happened. The reason the shop reads is the result's code, never the note. No other shop's price, and nothing of a buyer. No count for À traiter, and no check opened by hand: a check is never late, and the draw stays the server's.
6. **The public page's prices:** only the public fields, current at the read, the newest confirmation first, with `server_time` and how many there are.
7. **The guidance's feature key and usage mode.** The contract's lists grow, so Studio's typecheck fails until its words are there: the same day, please.

## 6. Tests

- **Following:** nothing followed without a published, exact pack; a second press, or a send after a cut, is one command (T54); a stop applies the preview read, never a newer one; the counts name no buyer (T8); a family offers nothing.
- **Checks:** what's sent for each result; what the page says of a withdrawal is what the shop reads; a price changed or ended meanwhile keeps the result and withdraws nothing; the note never leaves Studio; a refused role reads why.
- **The public page:** with the mock's clock, a price at 23 h 59 min 59 s is there and at 24 h isn't (T2); the page's title, description and share data name no price, since WhatsApp keeps a preview longer than a day; a private price answer or an unavailable product planted in the mock's answer never shows, the picker taking only the public fields (T9, T11); no script is needed to read it.

## 7. Questions for the founder

Each has a default that lets the work go on. FQ120 (what a price that isn't honoured costs) and FQ122 (where a price on the public page leads) are asked in the app lane's plan, whose screens show them. All the stage's questions enter `docs/QUESTIONS.md` with that plan's pull request.

- **FQ118. Which prices are checked, and how many?** Default: each day the server draws up to five current prices per open locality, at random, one per shop at most, the same for whoever opens the page, so nobody picks the shops. Checking is never late: a price nobody went to see by its 24 hours leaves the list and isn't counted. About five checks a week give the pilot's figure over 30 days.
- **FQ119. Who goes, and how?** Default: you, or an administrator you name, at the shop's counter, as a customer would (spec §35: "checked at stated branch"). Studio records the result; it calls nobody and shows no phone number.
- **FQ121. Who records a check in Studio?** Default: administrators; support reads the list and the checks done.

## 8. Risks

- **R1. The assortment is empty on the first day.** Studio follows packs one at a time, each a decision with a reason. The pilot starts with a short list (spec §6: rice, flour, oil, soap, school supplies); a batch would hide what each one starts.
- **R2. A page kept somewhere shows an old price.** The public page says when each price was confirmed and that it counts 24 hours, is never cached, and its share data has no price.
- **R3. A check read as an accusation.** The shop reads a fact, one for each result (« Le prix demandé en boutique n’est pas celui confirmé. », « Le produit n’était pas disponible en boutique. »), may confirm a price again at once, and gets no badge either way.
- **R4. Following, stopping and withdrawing on `dev`** change what the founder's test shops and buyers see. Each needs the founder's own yes and a `dev` claim.

## 9. The other lanes

- **api:** section 5. Slice 2's part first, before the app's price list on `dev`.
- **app:** handoff 6 holds W03's one frame, cut from the three of the first draft; its export came on 24 December, and the app lane brings it in (`app/st3-handoff-6`). M08 lists only followed packs, shows a withdrawn price's reason, and counts it with the prices to confirm.

## 10. What's needed from the founder

1. This plan's approval, with the three answers or the defaults.
2. On `dev`, after slice 2: a few packs to follow, from Studio, with the steps in its pull request.
