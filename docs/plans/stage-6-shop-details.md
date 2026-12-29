# Stage 6: a shop's own details on a product, written or recorded

Api lane, 29 December 2026. The founder, the same day at 19:41 UTC: when a shop adds a product, let it « put other details he want to tell the buyers or add an audio recording option where merchant can record a few seconds audio of the product details so buyers can tap and listen ». Shown five screens, they chose at 19:50 UTC « Build it, shown at once »: « Buyers hear it as soon as the shop saves; a bad one may be heard first », with a way to report one and Studio able to take it off.

Sources: those two; M07, B09, B11; T6 to T9, T14, T15, T27, T54, T59, T62, T63, T65, T68, T70, T72; FQ35, FQ80, FQ89, FQ157; ADR-010, ADR-049, ADR-090, **ADR-092**. The app's screens are the app lane's; Studio's pages the web lane's.

Two branches: `api/st6-shop-details-contract` (this plan, the contract and its mock), then `api/st6-shop-details` (the server, migration `0108`).

## What it is

On the page where a shop lists a product, two more things it may add, both optional: a note of at most 300 characters, and one recording of at most 30 seconds. Buyers find them beside that shop's price in Le Prix du Jour (B11) and on that shop's offer in Trouve-moi ça (B09). Not on a Plan d'offre, whose terms are fixed when it's published; not on a shop's public web page.

| Operation | What it does |
|---|---|
| `getBranchProduct` (changed) | Each condition's `details`: the note, the recording's length and id, when they were saved, and when Studio took them off |
| `saveBranchProduct` (changed) | `details`, when sent, is the whole of it after the save: a note left out is taken away, and so is a recording. Left out, nothing changes. In the same transaction, under the same key and the registration's version |
| `createShopRecording`, `getShopRecordingUpload` | Where to put a recording, then whether it's ready and how long it lasts |
| `compareDailyPrices` (changed) | Each price with its shop's `details` (`ComparedPrice`): the note, and the recording's length |
| Every answer with a whole offer, the buyer's and the branch's (changed) | The `details` as they were when that version was sent |
| `getShopRecording` | The recording's address, signed when a buyer presses it |
| `reportShopDetails` | A report, with a reason |
| `listStudioDetailsReports`, `getStudioDetailsReport`, `getStudioDetailsRecording`, `decideStudioDetailsReport` | Studio reads a report, hears the recording, keeps the details or hides them |

A recording has calls of its own rather than a purpose of `createUpload`: it belongs to a branch and a role that photographs don't have, and has a length.

## The rules

- **Each change makes new details, with an id of their own,** and none is ever rewritten. So an offer keeps those it was sent with (T72), and a report names exactly what was read or heard. Saving the same ones again changes nothing: the id stays, and so does what Studio took off.
- **They hang on the registration,** under its version. A product taken out of the shop loses them, and listed again it starts with none. When Studio merges two products, they follow the registration that stays; the other's end with it.
- **An offer takes the product's details as they are when it's sent, and again when it's revised.** The list of an offer's versions doesn't show them: only the current version's are read or heard.
- **A list never carries a sound's address,** only how long it lasts. The address comes when someone presses, after the authorization module has asked whether they may still read these details (T6, T7), and works for ten minutes at most. So a page weighs nothing more on a weak connection (T52), no address stays in a cache or an offline copy, and what's taken off can't be heard from the next press on.
- **Who may read them:** anyone, while they stand beside a price of the day that counts, which a suspended or closed shop has none of; a buyer, on an offer `getOffer` gives them, for its current version, expired, withdrawn or declined included (T27); the branch's staff; Studio, through a report. An offer above the buyer's budget isn't one they read, so its recording answers as if it didn't exist, even to a buyer who knew its id from a price of the day that has ended (T8).
- **An answer about details can't tell a buyer anything the lists don't.** Only `getShopRecording` is open to guests; a session that ended answers UNAUTHENTICATED there rather than reading as a guest, or an offer's recording would seem gone until the app renews it.
- **What someone just heard can still be reported:** a report takes the product's details now, those it had until a day ago, and those of an offer the caller reads. The shop's own staff can't report them.
- **What Studio hides** leaves every place at once, an offer already sent included, with every other set of that product's that has the same recording, or the same note word for word: the shop may have changed the rest since the report. Every report still open on any of them is decided with it. That recording can't be saved again, and the registration's version moves, so neither the next save nor a page opened before brings them back: the page shows a shop that its details were taken off, and starts empty. The same details sent again as they are stay taken off. The shop may say something else, and the same words after that are its own act, to be reported again. A recording Studio didn't judge, in a set hidden for its words, stays where another set has it. Its price and its offers don't change.
- **The note:** as written, trimmed. A link or an e-mail address is refused, naming `details.note`; the app warns about what looks like a phone number and the server keeps it (FQ157, as FQ80).
- **The recording:** the file the phone wrote, AAC in MPEG-4, 1 MB and 30 seconds at most, a second at least. The worker reads its length, as it does for the search in words (`services/api/src/media/mp4.ts`), and keeps a copy with nothing in it but the sound: no place, no date, no name of a phone (T14). It stays in private storage. One no product took is removed after a day, as a photo is (FQ40).
- **Beside, not among:** on an offer they're on its own page, never a line of the comparison, whose cards stay alike (T73).
- **No model reads or hears any of it** (T63, T68): it's in no index, no prompt and no transcript, and it grants nothing (T65).
- **Who saves it:** whoever may list the product (owner, manager, sales clerk).

## Until the server keeps them

Between the two branches, `dev` has this contract without the server. `saveBranchProduct` refuses `details` there, INVALID_REQUEST naming `details`, rather than answer « saved » and drop them; the four calls of a shop and Studio's four answer as unknown routes, as every planned one.

## Migration 0108

The details, one row for each change, tied to a registration, with what ended them; the details an offer's version was sent with; the reports and their decisions; a recording among the uploads, with its length. It only adds, and the server before this one runs on it.

## Tests first

- `packages/contracts/src/contract.test.ts`: each answer's fields, whole; no address and no file's id where buyers read; who may call each of Studio's operations.
- `services/api/src/media/mp4.test.ts`: a file written again with its sound alone, still the same length, whatever the order of its parts; a place or a name in it gone.
- `tests/src/db/shop-details.test.ts` (new): one current set for a registration; nothing rewritten; an offer's kept; the server before this one.
- `tests/src/catalog/shop-details.test.ts` (new): each save (a note, a recording, both, one kept, one taken away, neither), each refusal with its `param` and nothing written, the same key again, two people at once; a recording not ready, too long, somebody else's, used already.
- `tests/src/requests/daily-prices.test.ts` and `offers.test.ts`: buyers read them beside the price, to its last second; an offer keeps its own after the shop changes them; nothing of a hidden one, anywhere, nor of what the shop kept from it since.
- The recording's address: each reader above, and NOT_FOUND for everybody else, at each moment that matters: a price's last second and the next, an offer above the budget whose price of the day has ended, an earlier version's, a product taken out of the shop, a merge.
- Reports: once per account, counted, never the shop's own; Studio's decision, for each role.
- The privacy matrix and world for every operation and role, with a sentinel in a note, in a taken-off one and in a reporter's words (T9). Four sets are planted (`tests/src/privacy/world.ts`, `PlantedWorld["details"]`): beside a price that counts, sent with an offer and taken away since, on a product without a price, and taken off by Studio. A recording's id is its branch's staff's; within its address, whoever may hear it.

## Not in it

- A shop's details in the search, in a guided session or on a Plan d'offre.
- A copy of them on a reservation made at a price of the day: it keeps its product, price and pickup, as today.
- Words written from the recording, and any reading aloud (T62, T70).
- Hiding across a merge: when Studio merges two products a shop had both of, the ended one's details keep its old product, so taking off the kept one's leaves an offer sent from the other as it was. That one has its own report.
- A limit on hearing: any guest may press as often as they like, as they may read the prices. It comes with the limits by caller planned before the pilot.
- Taking details off without a report: an operator who finds one reports it from the app, then decides. To add if Studio needs it.
