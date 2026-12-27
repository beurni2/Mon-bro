-- 0080: since when the partner's record has had nothing of a refund or of a payout that left (spec §16, §17; T34, T41;
-- F13; docs/plans/stage-4-never-had.md). Two days of that, and its statements without it, close it as one that the
-- partner never had, and its money may then leave another way: so they're written down, never worked out from a history
-- that doesn't keep an answer which says the same again.
--
-- Each answer since that moment held no movement, or only ones that had failed. It ends when the instruction leaves
-- again; when a message speaks of it; when its record names a movement that moved the money or may, can't be read, or
-- wasn't heard for more than half a day (services/api/src/money/instruction-word.ts, `nothingSince`). Null for each one
-- already there: theirs begins with the partner's next answer.
ALTER TABLE app.refund ADD COLUMN nothing_since timestamptz;
ALTER TABLE app.payout ADD COLUMN nothing_since timestamptz;

-- Two of those ends the row shows by itself: a sending after it, and a last word other than `not_received` and `failed`.
-- Whoever writes them ends it, so a server that doesn't know this column, before this one in a deploy or after a rollback,
-- is refused nothing, and ends it too as it sends one or hears more of it (T59).
CREATE FUNCTION app.end_nothing_since() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.sent_at IS NULL OR NEW.sent_at > NEW.nothing_since
     OR NEW.partner_status IS NULL OR NEW.partner_status NOT IN ('not_received', 'failed') THEN
    NEW.nothing_since := NULL;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER refund_nothing_since BEFORE INSERT OR UPDATE ON app.refund
  FOR EACH ROW WHEN (NEW.nothing_since IS NOT NULL) EXECUTE FUNCTION app.end_nothing_since();
CREATE TRIGGER payout_nothing_since BEFORE INSERT OR UPDATE ON app.payout
  FOR EACH ROW WHEN (NEW.nothing_since IS NOT NULL) EXECUTE FUNCTION app.end_nothing_since();
