-- 0050: the prices shops confirm each day, and whether one counts (spec §6, §26 `retail_quote`,
-- `quote_history`; cat §9.2; ADR-045, ADR-071; T1, T2, T6, T22, T24, T55, T59, T64, T72;
-- docs/plans/stage-3-confirm-prices.md). Expansion only (T59). The API's time module gives every instant,
-- after the locks (T1); no column has a time default, and no function here reads a clock.

-- ---- What a branch last said of a pack it sells new: one row per branch and variant, for good. In stock
-- at `amount_xof`, or unavailable, the amount kept to confirm again. `amount_version` is the version its
-- amount last changed at, so a price confirmed again unchanged isn't news to an alert.
CREATE TABLE app.retail_quote (
  id app.id PRIMARY KEY,
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  variant_id app.id NOT NULL REFERENCES app.variant (id),
  version app.version NOT NULL,
  availability text NOT NULL CHECK (availability IN ('in_stock', 'unavailable')),
  amount_xof bigint NOT NULL CHECK (amount_xof BETWEEN 1 AND 1000000000),
  amount_version app.version NOT NULL,
  catalog_version integer NOT NULL,
  confirmed_at timestamptz NOT NULL,
  UNIQUE (branch_id, variant_id),
  FOREIGN KEY (variant_id, catalog_version) REFERENCES app.catalog_version (entry_id, number),
  CHECK (amount_version <= version)
);
ALTER TABLE app.retail_quote ENABLE ROW LEVEL SECURITY;
CREATE INDEX retail_quote_by_variant ON app.retail_quote (variant_id);

-- Each time a branch said something of a price, for good: who, and in which request. It's the record: no
-- audit row stands beside it, as none does beside a stock movement. The person has no foreign key, so the
-- history outlives the account.
CREATE TABLE app.retail_quote_version (
  quote_id app.id NOT NULL REFERENCES app.retail_quote (id),
  version app.version NOT NULL,
  availability text NOT NULL,
  amount_xof bigint NOT NULL,
  amount_version app.version NOT NULL,
  catalog_version integer NOT NULL,
  confirmed_at timestamptz NOT NULL,
  person_id app.id NOT NULL,
  request_id text NOT NULL CHECK (request_id <> ''),
  PRIMARY KEY (quote_id, version),
  UNIQUE (quote_id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at)
);
ALTER TABLE app.retail_quote_version ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION app.number_retail_quote_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.version <> (SELECT COALESCE(max(v.version), 0) + 1 FROM app.retail_quote_version v
                     WHERE v.quote_id = NEW.quote_id) THEN
    RAISE EXCEPTION 'app.retail_quote_version: insert refused: a version is numbered one more than the last'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER retail_quote_version_numbered BEFORE INSERT ON app.retail_quote_version
  FOR EACH ROW EXECUTE FUNCTION app.number_retail_quote_version();
CREATE TRIGGER retail_quote_version_kept BEFORE UPDATE OR DELETE ON app.retail_quote_version
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('what a shop said of a price is written once');
CREATE TRIGGER retail_quote_version_no_truncate BEFORE TRUNCATE ON app.retail_quote_version
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('what a shop said of a price is kept');

-- The present row is its last version, word for word, checked at the commit since each names the other: the
-- row by the key below, and a version by the check after it, so none says what the row never did.
ALTER TABLE app.retail_quote
  ADD CONSTRAINT retail_quote_says_its_version
  FOREIGN KEY (id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at)
  REFERENCES app.retail_quote_version
    (quote_id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at)
  DEFERRABLE INITIALLY DEFERRED;
CREATE FUNCTION app.check_retail_quote_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.retail_quote q WHERE q.id = NEW.quote_id AND q.version >= NEW.version) THEN
    RAISE EXCEPTION 'app.retail_quote_version: refused: a version its price never had'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER retail_quote_version_was_said AFTER INSERT ON app.retail_quote_version
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_retail_quote_version();

-- A price is made in stock, at version 1. Each change raises its version by one, never back in time, and keeps
-- its id, branch and variant: a price is of the pack it was confirmed for, a merge moves none. An
-- unavailability keeps the amount it takes down, and the amount's version moves with the amount alone.
CREATE FUNCTION app.keep_retail_quote() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.version <> 1 OR NEW.amount_version <> 1 OR NEW.availability <> 'in_stock' THEN
      RAISE EXCEPTION 'app.retail_quote: insert refused: a price is first confirmed in stock, at version 1'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.branch_id, NEW.variant_id) IS DISTINCT FROM ROW(OLD.id, OLD.branch_id, OLD.variant_id)
     OR NEW.version <> OLD.version + 1 OR NEW.confirmed_at < OLD.confirmed_at THEN
    RAISE EXCEPTION 'app.retail_quote: update refused: a price keeps its branch and pack, one version up at a time, never back in time'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (NEW.availability = 'unavailable' AND NEW.amount_xof <> OLD.amount_xof)
     OR NEW.amount_version <> (CASE WHEN NEW.amount_xof = OLD.amount_xof THEN OLD.amount_version ELSE NEW.version END)
  THEN
    RAISE EXCEPTION 'app.retail_quote: update refused: an amount changes only in stock, and its version with it'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER retail_quote_kept BEFORE INSERT OR UPDATE ON app.retail_quote
  FOR EACH ROW EXECUTE FUNCTION app.keep_retail_quote();
CREATE TRIGGER retail_quote_never_deleted BEFORE DELETE ON app.retail_quote
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a price is kept');
CREATE TRIGGER retail_quote_no_truncate BEFORE TRUNCATE ON app.retail_quote
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('prices are kept');

-- ---- Two rules the API kept until now, which a price's needs here: whether a storefront is published, and what
-- a line's lapsed reservations hold, each written here alone, and the API asks for it.

-- Whether guests read a branch's storefront (spec §18, §32; FQ88): its merchant's verification approved or
-- restricted, and the branch there when Studio decided it (for one approved with no decision recorded, dev's
-- seed, when it was made). False for a branch that isn't there.
CREATE FUNCTION app.branch_published(asked_branch app.id) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.branch b JOIN app.verification v ON v.merchant_id = b.merchant_id
    WHERE b.id = asked_branch AND v.status IN ('approved', 'restricted')
      AND b.created_at <= COALESCE(v.decided_at, v.created_at))
$$;

-- The units of a line that reservations past their deadline at `asked_at` still hold until a release. 0 for none.
CREATE FUNCTION app.lapsed_units(asked_branch app.id, asked_variant app.id, asked_condition text, asked_at timestamptz)
  RETURNS integer
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT COALESCE(pg_catalog.sum(r.quantity), 0)::int4 FROM app.reservation r
  WHERE r.branch_id = asked_branch AND r.variant_id = asked_variant AND r.condition = asked_condition
    AND r.state = 'reserved' AND NOT r.on_hold AND r.deadline <= asked_at
$$;

-- ---- Whether a price counts, now (docs/plans/stage-3-api.md section 2): the one rule the comparison,
-- B10's list, the storefront, an alert, a reservation and Studio's counts ask, only through
-- services/api/src/authz/prices.ts (T6). Two halves, each answering a word, so the shop's list says why
-- with the rule itself, and the prices both let through. Each answers for a whole set of branches and packs,
-- one line included, so a comparison asks once whatever it holds; reads at the caller's statement time; and
-- takes no lock.

-- Whether a pack is compared: Studio follows it (which only an active variant is: 0049), and its latest
-- published version is still sold new (FQ108).
CREATE FUNCTION app.pack_compared(asked_variant app.id) RETURNS boolean
  LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.daily_pack p
    CROSS JOIN LATERAL (SELECT cv.conditions FROM app.catalog_version cv
                        WHERE cv.entry_id = p.variant_id AND cv.state = 'published'
                        ORDER BY cv.number DESC LIMIT 1) latest
    WHERE p.variant_id = asked_variant AND 'new' = ANY (latest.conditions))
$$;

-- Whether these branches' prices reach buyers: for each, `shown`, or the first of the contract's
-- PricesHiddenReason that applies. No row for a branch that isn't there.
CREATE FUNCTION app.prices_shown(asked_branches app.id[]) RETURNS TABLE (branch_id app.id, shown text)
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT b.id,
         CASE
           WHEN app.branch_suspended(b.id) THEN 'branch_suspended'
           WHEN (v.status IN ('approved', 'restricted')
                 AND 'confirm_daily_prices' = ANY (v.permitted_activities)) IS NOT TRUE THEN 'not_permitted'
           WHEN NOT (z.active AND l.active) THEN 'zone_closed'
           WHEN NOT app.feature_available('daily_prices', b.id) THEN 'prices_off'
           WHEN NOT app.branch_published(b.id) THEN 'branch_not_published'
           ELSE 'shown'
         END
  FROM app.branch b
  JOIN app.zone z ON z.id = b.zone_id
  JOIN app.locality l ON l.id = b.locality_id
  LEFT JOIN app.verification v ON v.merchant_id = b.merchant_id
  WHERE b.id = ANY (asked_branches)
$$;

-- These branches' price lists at `asked_at`, whole or for `asked_variants` alone (every pack when it's null):
-- a line for each compared pack a branch registered new, active, and `current`, or the first of the contract's
-- PriceNotCurrentReason that applies. A pack without a line isn't listed there, and has no price. A price
-- lasts from its confirmation until 24 hours after, that instant excluded (T2), whatever any job has done. A
-- line's free units are what it has free and what its lapsed reservations will give back once the units they
-- hold that the branch doesn't have are covered (spec §9); a line no movement has made has none to look at:
-- the branch doesn't count it, and its word stands.
CREATE FUNCTION app.price_lines(asked_branches app.id[], asked_variants app.id[], asked_at timestamptz)
  RETURNS TABLE (branch_id app.id, variant_id app.id, standing text)
  LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH compared AS MATERIALIZED (
    SELECT p.variant_id FROM app.daily_pack p
    WHERE (asked_variants IS NULL OR p.variant_id = ANY (asked_variants)) AND app.pack_compared(p.variant_id)
  )
  SELECT r.branch_id, r.variant_id,
         CASE
           WHEN r.availability = 'unavailable' THEN 'product_unavailable'
           WHEN q.id IS NULL THEN 'never_priced'
           WHEN NOT (q.confirmed_at <= asked_at AND asked_at < q.confirmed_at + interval '24 hours') THEN 'expired'
           WHEN q.availability = 'unavailable' THEN 'unavailable'
           WHEN COALESCE(s.free, 1) = 0
                AND app.lapsed_units(r.branch_id, r.variant_id, 'new', asked_at) <= s.uncovered THEN 'no_free_unit'
           ELSE 'current'
         END
  FROM app.branch_product r
  JOIN compared c ON c.variant_id = r.variant_id
  LEFT JOIN app.retail_quote q ON q.branch_id = r.branch_id AND q.variant_id = r.variant_id
  LEFT JOIN app.branch_stock s ON s.branch_id = r.branch_id AND s.variant_id = r.variant_id AND s.condition = 'new'
  WHERE r.branch_id = ANY (asked_branches) AND r.condition = 'new' AND r.state = 'active'
$$;

-- The prices that count at `asked_at` among these branches' (for `asked_variants`, or every pack when it's
-- null): those of a branch whose prices are shown, on a line that's current, and no other.
CREATE FUNCTION app.prices_counted(asked_branches app.id[], asked_variants app.id[], asked_at timestamptz)
  RETURNS SETOF app.retail_quote
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT q.*
  FROM app.prices_shown(asked_branches) b
  JOIN app.price_lines(asked_branches, asked_variants, asked_at) l ON l.branch_id = b.branch_id
  JOIN app.retail_quote q ON q.branch_id = l.branch_id AND q.variant_id = l.variant_id
  WHERE b.shown = 'shown' AND l.standing = 'current'
$$;

-- The outbox takes a price confirmed in stock, with ids and a version only (T55).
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
                        'offer.declined', 'thread.opened', 'thread.message_sent', 'thread.message_reported',
                        'reservation.created', 'reservation.cancelled', 'reservation.expired',
                        'reservation.held', 'reservation.hold_lifted', 'reservation.resolved',
                        'purchase.redeemed', 'review.created', 'review.responded', 'review.reported',
                        'support_case.opened', 'support_case.updated', 'support_case.resolved',
                        'support_case.appealed', 'review.hidden', 'thread.message_hidden', 'intent.removed',
                        'daily_pack.followed', 'daily_pack.ended', 'price.confirmed'));
ALTER TABLE app.outbox_event DROP CONSTRAINT outbox_event_aggregate_type_check;
ALTER TABLE app.outbox_event ADD CONSTRAINT outbox_event_aggregate_type_check
  CHECK (aggregate_type IN ('locality', 'zone', 'verification', 'catalog_proposal', 'catalog_suggestion', 'variant',
                            'feature_switch', 'category', 'catalog_entry', 'catalog_image', 'branch_product',
                            'intent', 'offer', 'thread', 'reservation', 'purchase', 'review', 'support_case',
                            'daily_pack', 'retail_quote'));
