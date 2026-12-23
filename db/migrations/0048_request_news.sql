-- 0048: what a buyer has had on their page of a request's offers and messages, so that « Recherches » counts
-- what is new since (B08 / Nouvelle offre; spec §3's "unread offers"; T8, T13, T59; docs/plans/
-- stage-2-request-news.md section 2). Written by the buyer's own command alone (markIntentSeen), read by
-- their own list alone: no shop is told that its offer or message was read. Expansion only (T59).

-- ---- The version of an offer last on its buyer's page. An offer never shown has no row: one above the
-- budget is never shown, so it counts as new once the buyer can see it (T8).
CREATE TABLE app.offer_seen (
  offer_id app.id PRIMARY KEY REFERENCES app.offer (id),
  version integer NOT NULL,
  FOREIGN KEY (offer_id, version) REFERENCES app.offer_version (offer_id, version)
);
ALTER TABLE app.offer_seen ENABLE ROW LEVEL SECURITY;

-- ---- How far the buyer has read a thread: the time of the newest message that was on their page.
CREATE TABLE app.thread_seen (
  thread_id app.id PRIMARY KEY REFERENCES app.thread (id),
  seen_until timestamptz NOT NULL
);
ALTER TABLE app.thread_seen ENABLE ROW LEVEL SECURITY;

-- ---- A mark only moves forward, for the same offer or thread, whatever page is sent late.
CREATE FUNCTION app.keep_offer_seen() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.offer_id <> OLD.offer_id OR NEW.version <= OLD.version THEN
    RAISE EXCEPTION 'app.offer_seen: update refused: a mark only moves forward'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER offer_seen_forward BEFORE UPDATE ON app.offer_seen
  FOR EACH ROW EXECUTE FUNCTION app.keep_offer_seen();

CREATE FUNCTION app.keep_thread_seen() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.thread_id <> OLD.thread_id OR NEW.seen_until <= OLD.seen_until THEN
    RAISE EXCEPTION 'app.thread_seen: update refused: a mark only moves forward'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER thread_seen_forward BEFORE UPDATE ON app.thread_seen
  FOR EACH ROW EXECUTE FUNCTION app.keep_thread_seen();
