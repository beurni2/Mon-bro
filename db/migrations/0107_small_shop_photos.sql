-- 0107: a small public copy of a shop's photo beside the one of 0031, for the pages that show it before anyone
-- opens it (T52; ADR-056; docs/plans/stage-6-small-shop-photos.md). It takes a number of its own, the one after the
-- large copy's, so it sits at `branch/<key>/<n + 1>.jpg` and a removal, which removes every number the photo took,
-- removes it with no change, by the worker that runs while this is deployed too. Expansion only (T59).
--
-- `small` is the number whose small copy is in the public bucket whole. It counts only beside the live copy it was
-- made with, `live + 1`: the worker from before this migration leaves it as it was when it removes a photo's copies
-- or makes a large one alone, at a later number, so an old one is never the live copy's.
ALTER TABLE app.branch_photo_copy
  ADD COLUMN small integer,
  ADD CONSTRAINT branch_photo_copy_small CHECK (small BETWEEN 2 AND made);
