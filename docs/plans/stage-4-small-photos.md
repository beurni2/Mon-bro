# A private photo's small copy (`api/st4-small-photos`)

Written on 27 December 2026 by the api thread. A page that shows several private photos loads a small copy of each, and the whole photo only when its reader opens it (spec §33, "Load additional photos on demand"; ux §22; `docs/TECH-DESIGN.md` section 2, "Photos"; T52).

## 1. The rule

| | The whole photo (`url`) | The small copy (`small_url`) |
|---|---|---|
| What it is | The checked copy: at most 4 096 pixels a side | The same picture, whole and not cropped, at most 640 pixels a side, a JPEG |
| When a page loads it | When its reader opens it | In a list or a page, before anyone opens it |
| Who can read it | Whoever the answer is for, through an address signed for an hour at most (T14) | The same reader, the same answer, the same hour |
| Metadata | None | None |

- **Which photos have one:** a request's (`request_photo`), an offer's of the actual item (`offer_photo`) and a case's evidence (`case_evidence`): every place of the contract's `PrivatePhoto`.
- **Which don't:** a branch's photo and a catalog photograph have public copies in several sizes already; a shop's own preview of a branch photo, a proposal's photo, a verification document and a refund's proof are opened one at a time, and stay as they are.
- **A photo checked before this slice** has no small copy: `small_url` is then `url` itself, so a reader never has a case to handle. Only `dev` holds such photos, so nothing is made again.

What it weighs, on one public photograph sent at three sizes (the server's own two functions):

| Sent | Whole | Small |
|---|---|---|
| 1 600 pixels wide, 420 KB | 374 KB | 68 KB |
| 2 725 pixels wide, 829 KB | 739 KB | 67 KB |
| 4 000 pixels wide, 1 670 KB | 1 479 KB | 65 KB |

## 2. The server

- **The worker** (`services/api/src/upload-check.ts`) puts `small/<id>` beside `checked/<id>` in the private bucket, then says the upload is ready. A put that fails is tried again, both copies with it, so a ready photo that says `small_copy` always has it. A small copy that can't be made never costs the buyer or the shop a good photo: it becomes ready without one, and is shown whole.
- **Migration 0076:** `app.upload.small_copy`, true only for those three purposes once the upload is ready, and frozen with its other facts.
- **The retention job** (`upload-retention.ts`) removes both copies.
- **Signing** (`photos.ts`, `signPrivatePhotos`): one function for the buyer's request, an offer, a lead, a case and Studio's reads. A list of photos is signed in one call to Storage, both copies together.
- **The contract:** `PrivatePhoto` gains `small_url`, optional until both apps read it, always sent. The scanner knows its address as a form of its own: a small copy, of its own photo, only at that field.

## 3. Tests

- `tests/src/uploads/worker.test.ts`: each purpose's small copy, from a JPEG and a PNG, whole, upright, within 640 pixels and never enlarged, with none of the planted metadata, `no-store`; none for a branch's photo or a document; a photo isn't ready while its small copy isn't put.
- `tests/src/uploads/retention.test.ts`: the small copy goes with the rest; the database refuses to change it on a ready upload, or to say it of another purpose.
- `tests/src/requests/requests.test.ts`: the buyer reads both addresses, one call signs them, and an older photo's are the same one.
- `tests/src/privacy/scanner.test.ts`: a small copy's address anywhere but its own field, or of another photo, is found. Every row of the matrix that answers a private photo has one.

## 4. For the other lanes

- **App:** show `small_url ?? url` in a list and on a page, and `url` when the photo is opened. Each answer signs new addresses for an hour: keep the one a page already shows until its `url_expires_at` rather than load the picture again after a refresh. A photo shrunk on the phone before it's sent (`docs/TECH-DESIGN.md` section 2) makes the whole one lighter too.
- **Web:** Studio may show `small_url` for a request's photos and a case's evidence, and open `url`.
- Once both read it, the field becomes required in the contract.
