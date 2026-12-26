-- 0074: what a shop gave back of its debt, that the partner first said it refused and then has on a statement
-- (spec §16, §17; T34; F13; FQ128; docs/plans/stage-4-corrections.md section 6). Nothing written before changes.

-- As 0072, but a statement is the partner's own books: its line settles what a message we heard before it said, under the
-- same reference of the partner's, when nothing of it was counted yet, as no question can be asked about that money. Not
-- that it took it back, which may be later than what the line says. What a message says after the line still counts against
-- it, and a person looks.
CREATE OR REPLACE FUNCTION app.repayment_denied(message text) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.partner_message its
    JOIN app.partner_message other
      ON other.provider = its.provider AND other.environment = its.environment AND other.said ->> 'kind' = 'repayment'
         AND other.said ->> 'providerReference' = its.said ->> 'providerReference'
    WHERE its.id = message AND other.said ->> 'status' <> 'pending'
      AND (ROW(other.said ->> 'reference', other.said ->> 'merchant', other.said ->> 'amount', other.said ->> 'currency')
             IS DISTINCT FROM
             ROW(its.said ->> 'reference', its.said ->> 'merchant', its.said ->> 'amount', its.said ->> 'currency')
           OR (other.said ->> 'status' IS DISTINCT FROM its.said ->> 'status'
               AND NOT (other.said ->> 'status' = 'unknown' AND other.received_at < its.received_at)))
      AND NOT (its.statement_id IS NOT NULL AND other.statement_id IS NULL AND other.said ->> 'status' <> 'reversed'
               AND other.received_at < its.received_at)
      AND NOT EXISTS (
        SELECT 1 FROM app.difference f JOIN app.correction c ON c.difference_id = f.id
        JOIN app.partner_message heard
          ON heard.provider = f.provider AND heard.environment = f.environment AND heard.said ->> 'kind' = 'repayment'
             AND heard.said ->> 'providerReference' = f.provider_reference AND heard.handled_at <= c.decided_at
        WHERE f.provider = its.provider AND f.environment = its.environment AND f.movement = 'shop_return'
          AND f.provider_reference = its.said ->> 'providerReference' AND c.state = 'approved' AND c.kind = 'keep_ours'
          AND ROW(heard.said ->> 'status', heard.said ->> 'reference', heard.said ->> 'merchant', heard.said ->> 'amount',
                  heard.said ->> 'currency')
              IS NOT DISTINCT FROM
              ROW(other.said ->> 'status', other.said ->> 'reference', other.said ->> 'merchant', other.said ->> 'amount',
                  other.said ->> 'currency')))
$$;
