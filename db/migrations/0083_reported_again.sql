-- 0083: a sale reported again after its decision (T9, T42; FQ125, FQ128, FQ145; docs/plans/stage-4-reported-again.md). Such
-- a report holds none of the sale's money, and its buyer may still contest what was decided of that sale. So one dispute of
-- it may wait, not decided yet, beside those that are contested. Two indexes and a check, each a little wider: a server that
-- doesn't know them, before this one in a deploy or after a rollback, writes what it wrote (T59).
DROP INDEX app.support_case_one_dispute_per_payment;
CREATE UNIQUE INDEX support_case_one_dispute_per_payment ON app.support_case (payment_id)
  WHERE problem IN ('not_supplied', 'asked_more', 'defective', 'different') AND resolved_at IS NULL;
DROP INDEX app.branch_case_one_open_per_sale;
CREATE UNIQUE INDEX branch_case_one_open_per_sale ON app.branch_case (order_id, kind)
  WHERE order_id IS NOT NULL AND state IN ('open', 'in_review') AND decided_at IS NULL;

-- What would still hold the shop's money once a case doesn't: another dispute of that sale too, since then.
ALTER TABLE app.case_decision_preview
  DROP CONSTRAINT case_decision_preview_still_held_by_check,
  ADD CONSTRAINT case_decision_preview_still_held_by_check CHECK (still_held_by OPERATOR(pg_catalog.<@) ARRAY[
    'dispute', 'partner_difference', 'account_not_verified', 'shop_restricted', 'refund_open', 'payment_reversed']);
