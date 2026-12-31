# Studio: what a shop says of a product, reported

Web lane, 29 December 2026. The founder chose, the same day at 19:50 UTC, to let a shop add its own words or a recording to a product, shown to buyers at once, « with a way to report one and Studio able to take it off » (`docs/plans/stage-6-shop-details.md`, ADR-092, FQ157). This is Studio's part: where an operator reads such a report, hears the recording, and keeps the details or hides them. Branch `web/st6-details-reports`, built on the contract's mock.

Sources: ADR-092; spec §19, §20; ux §19; the Studio specification §4.4, §8.4, §14.1; T6, T7, T9, T13, T14, T15, T52, T54; FQ71; ADR-066, ADR-073.

## The pages

| Where | What |
|---|---|
| À traiter | « Détails de produits signalés », after the messages, with how many wait (`getStudioOverview.details_reports`); nothing while the API doesn't count them |
| Assistance › Signalements › Détails (`/assistance/signalements/details`) | The list, as the reported messages': the oldest open first, « À examiner », « Décidés » or « Tous ». A line: the shop's words cut to one line, or « Enregistrement de 14 s »; the product and the branch; why; when; where it stands |
| One report (`/assistance/signalements/details/<id>`) | The product and the branch; « Ce que dit la boutique »: its words, quoted, and « Écouter l'enregistrement · 14 s »; when it added them, and whether they're still on the product; the report; the decision |

They're the reported messages' pages and their decision form (`report-decision.tsx`, `report-steps.ts`), with these words. No new design: built from Studio's components.

## The rules

- **Never who reported** (T9). The contract doesn't say it, and the page says only when the report came.
- **The recording is heard at the press, and only then** (T14, T52). The page holds its length. Pressed, Studio's server asks for the address and gives it to that page alone, which keeps it in memory; the browser's own player takes the button's place, without its download. The player goes a few seconds before the address stops working, counted from what it had left when the API answered (T1), and the button comes back. The address is in no page before the press, no log, no cookie and no address of Studio's.
- **Studio plays a sound only from an address the project's storage signed** (T15): `media-src` in its content security policy, and `underStorage` before the page gets it.
- **Hidden, the words and the recording go together**, wherever that shop used them for that product, an offer already sent included; the product, its price and the offers stay. The shop's other details of the product with the same words or the same recording, older or newer, go whole. The same words on another product, or at another branch, stay until they're reported there. The form says it's for this product before the choice. Kept, nothing changes. The check before confirming shows both what the shop wrote and that it recorded something.
- **An administrator decides; support reads and hears** (T6, FQ71). The decision is checked before it's sent, goes once under its key (T54), and settles every open report of the same details; hidden, those of the details that went with them too, and the check says so.
- **Where the details stand** is said in one line: still on the product; no longer, though an offer already sent, or the shop's newer details, may have the same words or recording; or hidden.
- Asking to hear waits for the page's scripts, as a shop's documents do; the decision doesn't. While the address is awaited, Studio's other pages open as usual; a decision sent then goes after it, since Next answers a page's actions one at a time.
- **Its browser sentences are in their own file** (`strings/studio.details.json`, `src/details-strings.ts`), which only the reports' pages download, so that every other page stays under its 206 KB.
- **It merges once the server is on `dev`**: before, its page there could only say it's unavailable, while À traiter says nothing.

## A shop's own photos (31 December 2026)

The founder, the same day at 18:25 UTC, lets a shop add up to three photos of its own to a product (ADR-104, FQ168; `docs/plans/stage-6-own-photos.md`). They're part of what it says of the product, so they come to these same pages, with the api lane's `api/st6-product-own-photos`:

- **The report shows them** under the shop's words, small and side by side, in the shop's order and as they were when reported, taken off or not. Each opens the whole photo in a tab of its own, with no referrer; one line says until when. The small copies are drawn when an operator opens the report; the whole ones wait for the press (T52).
- **Only from an address the project's storage signed** (T14, T15; `src/details-reports.ts` `pickReportPhotos`). Otherwise one line says that the photos couldn't be shown, and the rest of the page, the decision included, stands.
- **The list says how many**, « 3 photos », beside the words or in their place when there are none, and holds no address of theirs.
- **Hidden, they go with the words and the recording**, and so does every other set of that product's with one of the same photos. The choice and the check say so.

It goes to `dev` with the server that takes the photos, never after it: Studio's page before this one can't read a report of photos alone, nor the list it's in.

## Tests

- `src/details-reports.test.ts`: the fields picked from the contract's own examples and nothing more, each refusal, where the details stand, the addresses, the words.
- `src/details-reports.test.ts` and `e2e/details.spec.ts` for the photos: how many, never their addresses or ids in the list; the small ones drawn under the policy and the whole ones not asked for; a photo alone, one that can't be drawn, an address elsewhere; the check before confirming.
- `src/recording.test.ts`: what's asked, how long the address is good, an address elsewhere refused, each refusal.
- `src/review-steps.test.ts`, `src/work.test.ts`, `src/areas.test.ts`, `src/units.test.ts`, `src/roles.test.ts`: the decision's path and key, the count, the place in the menu, the policy, the roles the contract gives.
- `e2e/details.spec.ts`, at 1280, 390 and 320 points and at 200 % text: the list and its empty states; the recording asked for at the press and played under the policy; a decision; the address that runs out; a recording that can't be heard; leaving while it's awaited; a session that ended at the press; the list and a report refused or not answering; support; a report that isn't there. `e2e/forms.spec.ts`: the decision before the page's scripts run.

The tests' browser plays no AAC, which the shops' recordings are: it plays a silent file written by the test. A real recording is heard once the server is on `dev`.

## Not in it

- Taking details off without a report (the api lane's plan says when to add it).
- The shop's or the reporter's other reports, listed beside this one.
