-- 0026: the private conversation between a request's buyer and one branch's staff (spec §5: "A conversation
-- attaches to an offer or request with one responding merchant. Only that buyer and authorized staff for
-- that branch can participate. Each message has an author, timestamp and durable delivery ID. Reopen the
-- same thread on retries."), and its reported messages, which Studio's S04 reads in slice 8 (spec §19).
-- FQ48; T10, T13, T46, T59; docs/plans/stage-2-threads.md section 2. Whether a thread is open or read-only
-- is read at each read by the server's clock (T1), from the request and the eligibility predicate: only
-- what a person did is stored. No name, phone or budget reaches these tables, and a message names its
-- side, never its author, to anyone reading it (FQ48). Expansion only (T59).

-- ---- The thread: one per request and branch, opened by the buyer (on an offer) or by the branch (on a
-- lead); the same one on every retry. Never changed.
CREATE TABLE app.thread (
  id app.id PRIMARY KEY,
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  opened_by text NOT NULL CHECK (opened_by IN ('buyer', 'branch')),
  created_at timestamptz NOT NULL,
  UNIQUE (intent_id, branch_id)
);
ALTER TABLE app.thread ENABLE ROW LEVEL SECURITY;
-- A branch's threads (`thread_id` on its leads and offers).
CREATE INDEX thread_by_branch ON app.thread (branch_id, intent_id);
CREATE TRIGGER thread_kept BEFORE UPDATE OR DELETE ON app.thread
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a thread is kept as opened');
CREATE TRIGGER thread_no_truncate BEFORE TRUNCATE ON app.thread
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('threads are kept');

-- ---- A message: its side, the account that sent it (for the audit, never shown: FQ48), the delivery id
-- its sender's app chose (the command's Idempotency-Key, durable beside the receipt: one message per
-- sender and delivery id, spec §5), the text, and when the server received it. Studio may hide it after a
-- report (slice 8): `hidden_at`, set once; the rest never changes.
CREATE TABLE app.thread_message (
  id app.id PRIMARY KEY,
  thread_id app.id NOT NULL REFERENCES app.thread (id),
  author text NOT NULL CHECK (author IN ('buyer', 'branch')),
  sent_by app.id NOT NULL REFERENCES app.app_user (id),
  delivery_id text NOT NULL CHECK (pg_catalog.char_length(delivery_id) BETWEEN 1 AND 255),
  body text NOT NULL CHECK (pg_catalog.char_length(body) BETWEEN 1 AND 1000
                            AND body OPERATOR(pg_catalog.~) '^\S(?:[\s\S]*\S)?$'),
  sent_at timestamptz NOT NULL,
  hidden_at timestamptz CHECK (hidden_at IS NULL OR hidden_at >= sent_at),
  UNIQUE (sent_by, delivery_id),
  -- For the reports' foreign key, which names its message's thread.
  UNIQUE (id, thread_id)
);
ALTER TABLE app.thread_message ENABLE ROW LEVEL SECURITY;
-- A thread's page: the newest first, then id (listThreadMessages); its latest message (listIntentThreads).
CREATE INDEX thread_message_by_thread ON app.thread_message (thread_id, sent_at DESC, id COLLATE "C");

-- A message is written whole, as received; only Studio's hiding sets `hidden_at`, once, and nothing else.
CREATE FUNCTION app.keep_thread_message() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.hidden_at IS NOT NULL THEN
      RAISE EXCEPTION 'app.thread_message: insert refused: a message is sent shown'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.hidden_at IS NOT NULL OR NEW.hidden_at IS NULL
     OR (NEW.id, NEW.thread_id, NEW.author, NEW.sent_by, NEW.delivery_id, NEW.body, NEW.sent_at)
        IS DISTINCT FROM (OLD.id, OLD.thread_id, OLD.author, OLD.sent_by, OLD.delivery_id, OLD.body, OLD.sent_at)
  THEN
    RAISE EXCEPTION 'app.thread_message: update refused: a message only becomes hidden, once'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER thread_message_kept BEFORE INSERT OR UPDATE ON app.thread_message
  FOR EACH ROW EXECUTE FUNCTION app.keep_thread_message();
CREATE TRIGGER thread_message_not_deleted BEFORE DELETE ON app.thread_message
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a message is kept');
CREATE TRIGGER thread_message_no_truncate BEFORE TRUNCATE ON app.thread_message
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('messages are kept');

-- ---- A reported message (spec §19): the message as it was when reported (Studio reads this snapshot, never
-- the rest of the thread), who reported it (the buyer, or the branch's account, never told to the author),
-- the reason and the reporter's note (Studio's alone, T13). Never changed; slice 8 adds the decisions.
CREATE TABLE app.thread_message_report (
  id app.id PRIMARY KEY,
  message_id app.id NOT NULL,
  thread_id app.id NOT NULL,
  reported_by text NOT NULL CHECK (reported_by IN ('buyer', 'branch')),
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  reason text NOT NULL CHECK (reason IN ('prohibited', 'contact_details', 'abusive', 'spam', 'other')),
  note text CHECK (note IS NULL OR app.is_reason(note)),
  body text NOT NULL,
  created_at timestamptz NOT NULL,
  FOREIGN KEY (message_id, thread_id) REFERENCES app.thread_message (id, thread_id)
);
ALTER TABLE app.thread_message_report ENABLE ROW LEVEL SECURITY;
-- Studio's queue (slice 8): the oldest first.
CREATE INDEX thread_message_report_by_time ON app.thread_message_report (created_at, id COLLATE "C");
CREATE INDEX thread_message_report_by_message ON app.thread_message_report (message_id);

-- A report is of the thread's other side's message, and keeps its text as it was.
CREATE FUNCTION app.check_thread_message_report() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.thread_message m
                 WHERE m.id = NEW.message_id AND m.author <> NEW.reported_by AND m.body = NEW.body) THEN
    RAISE EXCEPTION 'app.thread_message_report: insert refused: a report is of the other side''s message, as sent'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER thread_message_report_checked BEFORE INSERT ON app.thread_message_report
  FOR EACH ROW EXECUTE FUNCTION app.check_thread_message_report();
CREATE TRIGGER thread_message_report_kept BEFORE UPDATE OR DELETE ON app.thread_message_report
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a report is kept as received');
CREATE TRIGGER thread_message_report_no_truncate BEFORE TRUNCATE ON app.thread_message_report
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reports are kept');

-- ---- The read limit's third scope: an account's messages (services/api/src/read-limits.ts;
-- docs/TECH-DESIGN.md section 6: rate limits on thread messages).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages'));

-- ---- A thread's events, ids only (T46): opened, a message sent (with its side, so the push slice knows
-- whom to tell, Stage 5), a message reported (for S04's queue, slice 8). Never a body (T13).
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_event_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_event_type_check
  CHECK (event_type IN ('geography.changed', 'verification.decided', 'catalog_proposal.decided',
                        'catalog_proposal.information_requested', 'catalog_proposal.answered',
                        'catalog_proposal.withdrawn', 'catalog_suggestion.decided',
                        'catalog_suggestion.information_requested', 'catalog_suggestion.answered',
                        'variant.merged', 'feature_switch.changed', 'category_schema.published',
                        'catalog_entry.published', 'catalog_entry.archived', 'catalog_image.approved',
                        'catalog_image.revoked', 'branch_product.registered', 'branch_product.changed',
                        'intent.published', 'intent.revised', 'intent.renewed', 'intent.closed',
                        'intent.dispatched', 'intent.reported', 'offer.sent', 'offer.revised', 'offer.withdrawn',
                        'offer.declined', 'thread.opened', 'thread.message_sent', 'thread.message_reported'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread'));
