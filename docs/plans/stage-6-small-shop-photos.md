# Stage 6: a small public copy of a shop's photos

The api lane's plan, 29 December 2026 (`api/st6-small-shop-photos`). Asked by the app lane for its redrawn shop page (B31), which shows a shop's own photos: on a weak connection the page loads each one whole, at up to 1 200 pixels, where 640 would do (T52). Catalog images already have their sizes (ADR-046), and private photos their small copy (migration 0076).

Sources: T52 (a useful page on a weak connection), T14 and ADR-010 (public derivatives only, stripped of their metadata), T9 (no id of the shop's in a public address), ADR-056 (the worker makes a branch photo's public copy while it's shown, and removes it once it isn't), T59.

## What changes

- **The contract:** `StorefrontPhoto` gains an optional `small_url`: the same photo, whole, at most 640 pixels a side. `url`, `width` and `height` stay what they were. It's absent until the worker has made it, and in the owner's preview, which shows the photo itself. Nothing breaks for an app or a page that doesn't read it.
- **The worker** (`services/api/src/branch-photo-jobs.ts`): a public copy is now two files made from the same checked copy, the large one at the next number the photo takes and the small one at the number after it: `branch/<key>/<n>.jpg` and `branch/<key>/<n + 1>.jpg`. They're put one after the other and recorded together, so the page names a copy only once both are there. The rest is ADR-056's, unchanged: when a copy may exist, who takes it away, and the hourly look.
- **A removal takes both files away with no change to what it removes,** because that's already every number the photo took. So the worker from before this change removes the small file too, during a deploy or after one is undone. A name of the small file's own, like `<n>-small.jpg`, would have been left public by that worker.
- **Photos already public:** the hourly look counts a live copy without its small one as missing, and makes both afresh at the next two numbers. Until then the page names the large one alone, as today. The older number's file stays until the photo is taken off, and goes with the others.
- **Migration 0107**, an expansion: `small`, the number whose small copy is there whole. The page names it only when it's the live copy's own, the number just after it: the earlier worker leaves an old one behind when it removes a photo's copies or makes a large one alone.

With it, two descriptions of the contract say « Peut encore baisser à … », as the pages do since the app's PR #556 and the web's PR #557.

## Tests

`tests/src/counter/storefront-photos.test.ts`: both files' sizes, their metadata gone, their cache time; both named, the same for anyone; neither named until both are put, and what a failed put left removed with the rest; a copy from before 0107 completed, then removed whole; what the earlier worker removes and what it leaves in the record; a removal in batches; the record's own rules. The scanner's and the server's lists name the new field for the public storefront alone, and `services/api/src/media/fitted.test.ts` covers the 640-pixel copy.

## Not in it

No page: the app reads `small_url` when it's there. The public page W03 goes on with `url` until the web lane reads the small one.
