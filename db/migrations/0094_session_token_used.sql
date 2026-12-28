-- 0094: the first time an access token is used (ADR-080, FQ147; T13, T21; docs/plans/stage-4-session-renewal.md). A phone
-- whose renewal's answer was lost may ask again until the pair it never had is used. Additive (T59): a server that doesn't
-- know it leaves it empty, and says nothing of the tokens it reads.
ALTER TABLE app.session_token
  ADD COLUMN used_at timestamptz,
  ADD CONSTRAINT session_token_used_check
    CHECK (used_at IS NULL OR (kind = 'access' AND used_at >= issued_at AND used_at < expires_at));
-- What was issued before may have been used, and nothing kept it: a renewal of before is as it was.
UPDATE app.session_token SET used_at = issued_at WHERE kind = 'access';
