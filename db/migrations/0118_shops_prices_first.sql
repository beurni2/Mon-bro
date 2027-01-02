-- Le Prix du Jour's lines, read from what the shops list (docs/plans/stage-6-quick-lists.md; spec §33). The rule is
-- 0056's, word for word: only the order it's worked out in changes. It looked for every pack Le Prix du Jour follows in
-- each of the shops, so a list over many shops took as long as the shops times the packs, whatever they sell. Now it reads
-- the shops' own registrations first, of the packs asked for alone when some are, then asks of those packs whether Le Prix
-- du Jour compares them.
CREATE OR REPLACE FUNCTION app.price_lines(asked_branches app.id[], asked_variants app.id[], asked_at timestamptz)
  RETURNS TABLE (branch_id app.id, variant_id app.id, standing text)
  LANGUAGE sql STABLE SET search_path = '' AS $$
  -- Two halves of which one runs, so that each is planned for what it's asked.
  WITH listed AS MATERIALIZED (
    SELECT r.branch_id, r.variant_id, r.availability
    FROM app.branch_product r
    WHERE asked_variants IS NULL
      AND r.branch_id = ANY (asked_branches) AND r.condition = 'new' AND r.state = 'active'
    UNION ALL
    SELECT r.branch_id, r.variant_id, r.availability
    FROM app.branch_product r
    WHERE asked_variants IS NOT NULL AND r.variant_id = ANY (asked_variants)
      AND r.branch_id = ANY (asked_branches) AND r.condition = 'new' AND r.state = 'active'
  ),
  compared AS MATERIALIZED (
    SELECT p.variant_id
    FROM (SELECT DISTINCT l.variant_id FROM listed l) sold
    JOIN app.daily_pack p ON p.variant_id = sold.variant_id
    WHERE app.pack_compared(p.variant_id)
  )
  SELECT r.branch_id, r.variant_id,
         CASE
           WHEN r.availability = 'unavailable' THEN 'product_unavailable'
           WHEN q.id IS NULL THEN 'never_priced'
           WHEN NOT (q.confirmed_at <= asked_at AND asked_at < q.confirmed_at + interval '24 hours') THEN 'expired'
           WHEN q.availability = 'unavailable' THEN 'unavailable'
           WHEN EXISTS (SELECT FROM app.price_check c WHERE c.price_id = q.id AND c.withdrawn_version = q.version)
             THEN 'withdrawn'
           WHEN COALESCE(s.free, 1) = 0
                AND app.lapsed_units(r.branch_id, r.variant_id, 'new', asked_at) <= s.uncovered THEN 'no_free_unit'
           ELSE 'current'
         END
  FROM listed r
  JOIN compared c ON c.variant_id = r.variant_id
  LEFT JOIN app.retail_quote q ON q.branch_id = r.branch_id AND q.variant_id = r.variant_id
  LEFT JOIN app.branch_stock s ON s.branch_id = r.branch_id AND s.variant_id = r.variant_id AND s.condition = 'new'
$$;
