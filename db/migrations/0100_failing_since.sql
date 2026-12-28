-- 0100: since when a job has failed (T55; docs/plans/stage-6-service-page.md). Studio says which work waits too long and
-- since when (`getStudioServiceHealth`), which a job's last failure alone can't tell. Expansion only (T59): the worker
-- before this one leaves the column as it finds it, so whoever reads it reads the job's state and its last failure too
-- (services/api/src/late-work.ts).

ALTER TABLE app.job ADD COLUMN failing_since timestamptz;

-- What failed before, and hasn't been done since.
UPDATE app.job SET failing_since = updated_at WHERE last_error IS NOT NULL AND state <> 'done';

-- The few that fail, among the many done, and a subject's other jobs: anyone may ask whether something is late
-- (`getWorkHealth`), so the question never reads the whole table.
CREATE INDEX job_failing ON app.job (failing_since) WHERE failing_since IS NOT NULL;
CREATE INDEX job_subject ON app.job (kind, subject_id);
