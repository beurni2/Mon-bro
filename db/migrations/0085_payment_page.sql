-- 0085: where a buyer pays (spec §11, §15; B18; T9, T34, T35; docs/plans/stage-6-partner-page.md). The partner gives the
-- address of a page of its own for a payment it was asked for. Its buyer alone reads it, while their place is held; it's
-- kept here for that read, and says nothing of what was paid. A new column; expansion only (T59).
ALTER TABLE app.payment
  ADD COLUMN pay_url text
    CHECK (pay_url OPERATOR(pg_catalog.~) '^https://[a-z0-9][a-z0-9.-]*(:[0-9]{1,5})?/[^[:space:][:cntrl:]]*$'
           AND pg_catalog.length(pay_url) <= 2048),
  ADD CONSTRAINT payment_page_asked CHECK (pay_url IS NULL OR sent_at IS NOT NULL);
