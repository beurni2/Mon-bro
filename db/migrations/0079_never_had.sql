-- 0079: since when the partner's record has had nothing of a refund or of a payout that left (spec §16, §17; T34, T41;
-- F13; docs/plans/stage-4-never-had.md). Two days of that, and its statements without it, close it as one that the
-- partner never had, and its money may then leave another way: so they're written down, never worked out from a history
-- that doesn't keep an answer which says the same again.
--
-- Each answer since that moment held no movement, or only ones that had failed. It ends when the instruction leaves
-- again; when a message speaks of it; when its record names a movement that moved the money or may, can't be read, or
-- wasn't heard for more than half a day (services/api/src/money/instruction-word.ts, `nothingSince`). The checks are the
-- part of it the database can see: it never begins before the last sending, and its last word is one of those two. Null
-- for each one already there: theirs begins with the partner's next answer.
ALTER TABLE app.refund
  ADD COLUMN nothing_since timestamptz,
  ADD CONSTRAINT refund_nothing_since
    CHECK (nothing_since IS NULL
           OR (sent_at IS NOT NULL AND nothing_since >= sent_at
               AND partner_status IS NOT NULL AND partner_status IN ('not_received', 'failed')));
ALTER TABLE app.payout
  ADD COLUMN nothing_since timestamptz,
  ADD CONSTRAINT payout_nothing_since
    CHECK (nothing_since IS NULL
           OR (sent_at IS NOT NULL AND nothing_since >= sent_at
               AND partner_status IS NOT NULL AND partner_status IN ('not_received', 'failed')));
