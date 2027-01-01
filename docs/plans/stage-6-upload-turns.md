# Stage 6: room for an account's files, and a place for each kind of the worker's work

`claude/upload-turns-179880504315256`, on 1 January 2027. No migration and no new route; three operations say a limit they can answer. Its sources: spec §31, §33; T14, T24, T46, T54, T55; `docs/plans/stage-1-uploads.md` section 7, `docs/plans/stage-2a-voice.md`.

## 1. An account's files

Stage 1 left a limit on uploads for later. It comes before the pilot, for the three commands that give an address for a file: `createUpload` (a shop's photos and documents), `createMyUpload` (a buyer's photos) and `createShopRecording` (a shop's recording about a product).

- **60 in ten minutes,** all three together, whatever became of the files. A shop that adds five photos to twelve products in ten minutes is at the limit.
- **20 waiting for their file** at once: those whose file hasn't come and whose address still works. The worker looks for each until its address ends, two hours later.
- Past either, `RATE_LIMITED` with the seconds until there's room, and nothing written: the same key may be sent again. The phone keeps its key on a 429, and says to try again with the words it has; for a request's photo and a case's, those of any send that failed.
- A key already answered is never limited (T54): a phone that tries a file again asks for the same upload. It gets a fresh address for a day after the first, then `STATE_CONFLICT`, so an account can't keep the worker looking for files that never come.
- The policy answers first: someone who can't see the shop reads `NOT_FOUND`, whatever they've sent (T7).

`roomForUpload` (`services/api/src/uploads.ts`) counts the uploads themselves, in the command's own transaction, under the account's lock (T24: the account comes first), so commands sent at once are counted one after the other. So there's no scope to add to `app.read_limit`, whose list is the database's.

Studio's own uploads (a catalog picture, a proof) have no limit, its people being few and named, and aren't counted with what the same person sends as a buyer or a shop. A request's recording keeps the one it has (`voice_recordings`).

## 2. The worker's places

The worker did one job at a time, beside those who are paying and what asks the partner (docs/plans/stage-6-partner-heard.md). A file to check and a model that takes its time were among the rest, so each could hold up a reservation past its time, an alert or a picture to take down.

Two places more, of one job each (`services/api/src/worker-loop.ts`, `services/api/src/jobs.ts`):

- **files:** `upload.check`, `catalog_image.derive`, `branch_photo.derive`. One at a time still: each opens a picture in memory, and the worker's Machine has 512 MB.
- **models:** `catalog.embed`, `ai.evaluate`.

A picture to take down (`catalog_image.withdraw`, `branch_photo.withdraw`) stays with the rest, so it waits behind no file. It can now run beside the making of the same picture's copies, whose files may land after the removal. The making looks again once they're put, and has them removed if the picture isn't shown any more. Should it fail in between, its next try does: a removal is recorded only when no making is open, so that try finds a copy that may still be public (`services/api/src/branch-photo-jobs.ts`).

The leases, the tries and the order are the same. No place keeps a connection while it waits for Storage or a model (T24), so the worker's four are enough.

## 3. Tests first

- `tests/src/uploads/uploads.test.ts`: 60 in ten minutes across the three commands, then `RATE_LIMITED` on each with the seconds left; the first key again answers as it did; the key refused is good once there's room; another account isn't counted with them. 20 waiting, the 21st refused with the seconds until the first address ends; a file that comes leaves room; six commands at once for the last place, one of them has it. A shop that's missing, or that isn't theirs, is `NOT_FOUND` past the limit too. What a person sends from Studio isn't counted. A fresh address for a day, and none after.
- `tests/src/uploads/worker.test.ts`: each kind is claimed by its own place, in the order of its hour; while Storage doesn't answer about a file, a payment, a refund, a catalog entry and a reservation past its time are all taken.
- `tests/src/counter/storefront-photos.test.ts`: a photo taken off and removed while its copy is put, whose second file then fails: the next try has the first one removed.
- The privacy matrix's rows of the three commands.

## 4. Not in it

- **A total per day.** An account may send 60 files every ten minutes all day. What's sent and never used goes after a day (FQ40), so a day's worth is the most that stays.
- **An index on an account's uploads by time.** The count reads the account's own rows, a few milliseconds for thousands of them.
- **The wait said may be longer than it is.** When 20 files have come and the worker hasn't looked at them yet, the answer says when the first address ends, though there's room a moment later. The app sends one file at a time.
- **A file larger than it said** is refused by the worker, as before, and Storage has its own limit of 10 MB.

## 5. The review

A fresh reader of the first version, corrected: a shop's photo taken off while its copy was being made could keep a public file for an hour or two, at an address nobody was given, if the making then failed; the test of the last place passed without the lock; what a person sent from Studio counted with what they send as a buyer; an account could renew addresses for weeks, past the 20.
