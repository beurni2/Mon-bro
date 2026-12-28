-- 0101: money taken for another shop, and a day of the partner's that can't be read (spec §16; S09, S12; F13; T13, T34, T56;
-- docs/plans/stage-6-money-elsewhere.md). A new column, two new tables and an index; expansion only (T59).

-- The partner says it took it under our reference for another shop than its order's, or for one it doesn't name: it pays
-- for nothing, and goes back once a person has looked into it.
ALTER TABLE app.payment
  ADD COLUMN for_another_shop boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT payment_for_another CHECK (NOT for_another_shop OR (order_id IS NOT NULL AND debit_id IS NOT NULL));

-- As before, and whom it was taken for stays as it was recorded, with its debit.
CREATE OR REPLACE FUNCTION app.keep_payment() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.id, NEW.reference, NEW.provider, NEW.environment, NEW.simulated, NEW.order_id, NEW.repeats, NEW.started_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.reference, OLD.provider, OLD.environment, OLD.simulated, OLD.order_id, OLD.repeats, OLD.started_at)
     OR (OLD.sent_at IS NOT NULL AND NEW.sent_at IS DISTINCT FROM OLD.sent_at)
     OR (OLD.debit_id IS NOT NULL AND ROW(NEW.debit_id, NEW.provider_reference, NEW.for_another_shop)
                                      IS DISTINCT FROM ROW(OLD.debit_id, OLD.provider_reference, OLD.for_another_shop))
     OR (OLD.settled_at IS NOT NULL AND NEW.settled_at IS DISTINCT FROM OLD.settled_at)
     OR (OLD.reversed_at IS NOT NULL AND NEW.reversed_at IS DISTINCT FROM OLD.reversed_at)
     OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'app.payment: update refused: a payment keeps what it is and what was taken for it, and only moves on'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

-- The payments that the partner's record says, at each answer since then, it took under this one's reference for another
-- shop, or for one it doesn't name. One that it says otherwise of goes: its day begins again.
CREATE TABLE app.payment_elsewhere (
  payment_id text NOT NULL REFERENCES app.payment (id),
  provider_reference text NOT NULL,
  since timestamptz NOT NULL,
  PRIMARY KEY (payment_id, provider_reference)
);
ALTER TABLE app.payment_elsewhere ENABLE ROW LEVEL SECURITY;

-- A day's statement that came and can't be read: its last text, kept as evidence and read by nobody (T56), with why, while
-- the day misses one that can.
CREATE TABLE app.unread_statement (
  provider text NOT NULL CHECK (provider OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  environment text NOT NULL CHECK (environment OPERATOR(pg_catalog.~) '^[a-z][a-z0-9_]{0,31}$'),
  day date NOT NULL,
  -- `another_day`, a line of it is dated another day; `sums`, its lines don't make its closing balance; `lines`, a line of
  -- it isn't one of a statement's; `text`, nothing in it can be read.
  why text NOT NULL CHECK (why IN ('another_day', 'sums', 'lines', 'text')),
  raw bytea NOT NULL,
  digest text NOT NULL CHECK (digest = pg_catalog.encode(pg_catalog.sha256(raw), 'hex')),
  first_heard_at timestamptz NOT NULL,
  heard_at timestamptz NOT NULL CHECK (heard_at >= first_heard_at),
  PRIMARY KEY (provider, environment, day)
);
ALTER TABLE app.unread_statement ENABLE ROW LEVEL SECURITY;

-- The partner's messages nobody understood are counted on S09 at each visit.
CREATE INDEX partner_message_unread ON app.partner_message (provider, environment, received_at) WHERE outcome = 'unread';
