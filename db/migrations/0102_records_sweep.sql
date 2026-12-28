-- 0102: what was kept to serve a moment goes once it has passed (spec §32; FQ151; T1, T13, T54, T55;
-- docs/plans/stage-6-records-sweep.md). The worker's `records.sweep` job deletes the codes that expired, the counters
-- of codes whose window has passed, the answers kept with commands' keys past their time, and the number of staff
-- invitations that have been over for 30 days. No column changes.

-- The answers by age, for the sweep: the table grows with every command.
CREATE INDEX idempotency_record_by_age ON app.idempotency_record (stored_at);

ALTER TABLE app.job
  DROP CONSTRAINT job_kind_check,
  ADD CONSTRAINT job_kind_check
    CHECK (kind IN ('upload.check', 'upload.retention', 'catalog_image.derive', 'catalog_image.withdraw',
                    'reservation.lapse', 'branch_photo.derive', 'branch_photo.withdraw', 'ai.purge',
                    'catalog.embed', 'catalog.reindex', 'voice.sweep', 'ai.evaluate', 'price_alert.match',
                    'branch_prices.match', 'stock_move.match', 'price_checks.draw',
                    'payment.follow', 'partner.message', 'refund.follow', 'money_recovery.end',
                    'payout_account.check', 'payouts.prepare', 'payout.follow', 'case_decision.apply',
                    'statements.fetch', 'statement.compare', 'campaign.close', 'campaign.units', 'campaign.place',
                    'campaign.purchase', 'purchase.uncollected', 'purchase_case.end', 'records.sweep'));
