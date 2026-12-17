-- 0033: S04's accounts (spec §19, §32; ux S04; FQ75; T1, T7, T9, T13, T24, T54, T59; ADR-057, ADR-058;
-- docs/plans/stage-2-support.md section 3). Studio's support and admin find an account masked, open a case
-- for it, and open the account itself only through one of its cases with a recorded reason, for an hour at
-- most and never past that case's resolution (T13); through that access they revoke its app sessions (spec
-- §32: a lost or recycled number) or record a recovery or deletion request, which Stage 8 processes. Every
-- access and action is kept, in the case's history and the audit trail. Expansion only (T59).

-- ---- An access to an account (the contract's StudioAccountAccess): the operator's own, for one case of
-- that account not resolved when it's opened, with the reason; it lasts exactly an hour, and ends sooner if
-- its case is resolved (ADR-058: read at each use, never stored). Kept, as the audit trail is.
CREATE TABLE app.account_access (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  case_id app.id NOT NULL REFERENCES app.support_case (id),
  operator_id app.id NOT NULL REFERENCES app.app_user (id),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  opened_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (expires_at = opened_at + interval '1 hour'),
  -- Never the operator's own account (ADR-058; `decide`'s `account.open`).
  CHECK (operator_id <> user_id)
);
ALTER TABLE app.account_access ENABLE ROW LEVEL SECURITY;
CREATE INDEX account_access_by_case ON app.account_access (case_id);
CREATE INDEX account_access_by_user ON app.account_access (user_id);
CREATE TRIGGER account_access_kept BEFORE UPDATE OR DELETE ON app.account_access
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an account access is kept');
CREATE TRIGGER account_access_no_truncate BEFORE TRUNCATE ON app.account_access
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('account accesses are kept');

-- An access opens only for a case of its account's own that isn't resolved (the command checks it first,
-- under the case's lock, ADR-058).
CREATE FUNCTION app.check_account_access() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.support_case c
                 WHERE c.id = NEW.case_id AND c.user_id = NEW.user_id AND c.state <> 'resolved') THEN
    RAISE EXCEPTION 'app.account_access: insert refused: an account opens only through a case of its own not resolved'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER account_access_for_case BEFORE INSERT ON app.account_access
  FOR EACH ROW EXECUTE FUNCTION app.check_account_access();

-- ---- What was done through an access (the contract's StudioAccountAction), numbered per account: its
-- sessions revoked (how many could still be used), or a recovery or deletion request recorded, with the
-- reason, the operator and the time, the account's state before and after (StudioAccountState) and its app
-- sessions still active after. A revocation leaves the state; a record sets its own, never the one the
-- account already has. Kept.
CREATE TABLE app.account_action (
  id app.id PRIMARY KEY,
  user_id app.id NOT NULL REFERENCES app.app_user (id),
  position integer NOT NULL CHECK (position >= 1),
  access_id app.id NOT NULL REFERENCES app.account_access (id),
  kind text NOT NULL CHECK (kind IN ('revoke_sessions', 'record_recovery', 'record_deletion')),
  reason text NOT NULL CHECK (app.is_reason(reason)),
  operator_id app.id NOT NULL REFERENCES app.app_user (id),
  at timestamptz NOT NULL,
  sessions_ended integer CHECK (sessions_ended >= 0),
  state_before text NOT NULL CHECK (state_before IN ('active', 'recovery_requested', 'deletion_requested')),
  state_after text NOT NULL CHECK (state_after IN ('active', 'recovery_requested', 'deletion_requested')),
  active_sessions_after integer NOT NULL CHECK (active_sessions_after >= 0),
  UNIQUE (user_id, position),
  CHECK ((kind = 'revoke_sessions') = (sessions_ended IS NOT NULL)),
  CHECK (kind <> 'revoke_sessions' OR state_after = state_before),
  CHECK (kind <> 'record_recovery' OR (state_after = 'recovery_requested' AND state_before <> 'recovery_requested')),
  CHECK (kind <> 'record_deletion' OR (state_after = 'deletion_requested' AND state_before <> 'deletion_requested'))
);
ALTER TABLE app.account_action ENABLE ROW LEVEL SECURITY;
CREATE INDEX account_action_by_access ON app.account_action (access_id);
CREATE TRIGGER account_action_kept BEFORE UPDATE OR DELETE ON app.account_action
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('an account action is kept');
CREATE TRIGGER account_action_no_truncate BEFORE TRUNCATE ON app.account_action
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('account actions are kept');

-- The account's state (StudioAccountState): its last action's, or active.
CREATE FUNCTION app.account_state(account app.id) RETURNS text
  LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE((SELECT a.state_after FROM app.account_action a WHERE a.user_id = account
                   ORDER BY a.position DESC LIMIT 1), 'active')
$$;

-- An action follows the account's last one (its position and its state before), through an access that is
-- its operator's own, of that account, and live at that instant: within its hour, its case not resolved since
-- it opened, an appeal reopening the case but never the access (ADR-058; `decide.ts` `accessLive`). The
-- command checks each first, under the case's and the account's locks.
CREATE FUNCTION app.check_account_action() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.position <> COALESCE((SELECT max(a.position) FROM app.account_action a WHERE a.user_id = NEW.user_id), 0) + 1
     OR NEW.state_before <> app.account_state(NEW.user_id)
     OR NOT EXISTS (SELECT 1 FROM app.account_access x JOIN app.support_case c ON c.id = x.case_id
                    WHERE x.id = NEW.access_id AND x.user_id = NEW.user_id AND x.operator_id = NEW.operator_id
                      AND x.opened_at <= NEW.at AND NEW.at < x.expires_at AND c.state <> 'resolved'
                      AND (c.resolved_at IS NULL OR c.resolved_at < x.opened_at)) THEN
    RAISE EXCEPTION 'app.account_action: insert refused: an action follows the account''s last, through its operator''s own live access'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER account_action_follows BEFORE INSERT ON app.account_action
  FOR EACH ROW EXECUTE FUNCTION app.check_account_action();

-- ---- An operator's searches are limited (./read-limits.ts `account_searches`; T13): the window's start and
-- count, never what was searched.
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches'));

-- ---- A session Studio's support revoked through an access (spec §32: old sessions revoked on recovery).
ALTER TABLE app.session DROP CONSTRAINT session_revoked_because_check;
ALTER TABLE app.session ADD CONSTRAINT session_revoked_because_check
  CHECK (revoked_because IN ('sign_out', 'refresh_reuse', 'second_factor_reset', 'studio_role_revoked',
                             'support_revocation'));

-- ---- The audit trail (spec §19, §32): Studio's case opened for an account; each search, with who and when
-- and no target, never what was searched (T13); each access opened and each action, with the reason.
ALTER TABLE app.audit_event ALTER COLUMN target_type DROP NOT NULL;
ALTER TABLE app.audit_event ALTER COLUMN target_id DROP NOT NULL;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_named
  CHECK ((target_type IS NULL) = (action = 'account.search') AND (target_id IS NULL) = (action = 'account.search'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_action_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_action_check CHECK (action IN (
  'geography.activate_locality', 'geography.deactivate_locality',
  'geography.activate_zone', 'geography.archive_zone',
  'verification.approve', 'verification.request_information', 'verification.restrict', 'verification.reject',
  'document.read',
  'catalog.accept', 'catalog.match', 'catalog.reject',
  'catalog.approve', 'catalog.request_information',
  'catalog.merge',
  'catalog_proposal.answer', 'catalog_proposal.withdraw',
  'catalog_suggestion.resolve', 'catalog_suggestion.request_information', 'catalog_suggestion.reject',
  'feature_switch.on', 'feature_switch.off',
  'category.create', 'category_schema.save', 'category_schema.publish',
  'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard', 'catalog_entry.publish',
  'catalog_entry.archive',
  'shop_type.create', 'shop_type.update',
  'catalog_image.create', 'catalog_image.approve', 'catalog_image.reject', 'catalog_image.revoke',
  'branch_product.register', 'branch_product.pause', 'branch_product.resume', 'branch_product.confirm',
  'branch_product.set_availability', 'branch_product.remove',
  'support_case.take', 'support_case.note', 'support_case.message', 'support_case.resolve',
  'support_case.answer_appeal', 'support_case.evidence_read', 'support_case.open',
  'account.search', 'account.open', 'account.revoke_sessions', 'account.record_recovery', 'account.record_deletion'
));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_target_type_check;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_target_type_check
  CHECK (target_type IN ('locality', 'zone', 'verification', 'document', 'catalog_proposal', 'catalog_suggestion',
                         'variant', 'feature_switch', 'category', 'catalog_entry', 'shop_type', 'catalog_image',
                         'branch_product', 'support_case', 'account'));
ALTER TABLE app.audit_event DROP CONSTRAINT audit_event_reason_given;
ALTER TABLE app.audit_event ADD CONSTRAINT audit_event_reason_given
  CHECK (reason IS NOT NULL OR action IN ('verification.approve', 'catalog.accept', 'catalog.match',
                                          'catalog.approve', 'catalog_proposal.answer',
                                          'catalog_proposal.withdraw', 'catalog_suggestion.resolve',
                                          'category.create', 'category_schema.save', 'category_schema.publish',
                                          'catalog_entry.create', 'catalog_entry.save', 'catalog_entry.discard',
                                          'catalog_entry.publish', 'shop_type.create', 'shop_type.update',
                                          'catalog_image.create', 'catalog_image.approve',
                                          'branch_product.register', 'branch_product.pause',
                                          'branch_product.resume', 'branch_product.confirm',
                                          'branch_product.set_availability', 'branch_product.remove',
                                          'support_case.take', 'support_case.note', 'support_case.message',
                                          'support_case.evidence_read', 'support_case.open', 'account.search'));
