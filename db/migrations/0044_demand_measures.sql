-- 0044: what the catalog doesn't answer, counted (Stage 2A slice 6, part 3; ai §17's "Unmet catalog demand";
-- cat §3.1, §13.3; FQ94, FQ102; T7, T13, T59, T65, T68; docs/plans/stage-2a-studio-ai.md section 4). Three
-- counts Studio's S13 reads, none of them naming a person: the searches that found nothing published, the
-- shops' reports of a request as not for them, and the attempts the eligibility predicate refused. Expansion
-- only (T59). The API's time module gives every day and instant (T1); no column has a time default.

-- ---- The searches that found nothing published (FQ94). `app.unmet_term`: a month, a category and a term,
-- under a keyed hash of the three (services/api/src/ai/unmet.ts). The term's words are written only once a
-- third account searched it in the month, by that search, which carries them: until then nothing here says
-- what was searched. They are the words folded as the catalog's search folds them (app.fold), without
-- amounts or any word holding a digit; a term that may hold a contact detail, a number in words or a place
-- never has its words. `app.unmet_search`: an account's search of a term, once a day, the account a keyed
-- hash of its id with the month, the category and the term, only so that distinct accounts can be counted:
-- it isn't the account, nor the same on two terms. Never the text searched, a zone or a time of day. The
-- worker deletes a month's rows at the end of the next month (`ai.purge`), since nothing reads an older one.
-- An account's turn below, which names it, goes once its 24 hours have passed.
CREATE TABLE app.unmet_term (
  key bytea PRIMARY KEY CHECK (pg_catalog.octet_length(key) = 32),
  month date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  category_id app.id REFERENCES app.category (id),
  term text CHECK (term ~ '^[a-z]+( [a-z]+)*$' AND pg_catalog.char_length(term) <= 80)
);
ALTER TABLE app.unmet_term ENABLE ROW LEVEL SECURITY;
CREATE INDEX unmet_term_by_month ON app.unmet_term (month);

CREATE TABLE app.unmet_search (
  term_key bytea NOT NULL REFERENCES app.unmet_term (key) ON DELETE CASCADE,
  account bytea NOT NULL CHECK (pg_catalog.octet_length(account) = 32),
  day date NOT NULL,
  PRIMARY KEY (term_key, account, day)
);
ALTER TABLE app.unmet_search ENABLE ROW LEVEL SECURITY;
CREATE INDEX unmet_search_by_day ON app.unmet_search (day);

-- How many of them an account adds in a day (services/api/src/read-limits.ts, `unmet_searches`).
ALTER TABLE app.read_limit
  DROP CONSTRAINT read_limit_scope_check,
  ADD CONSTRAINT read_limit_scope_check
    CHECK (scope IN ('catalog_counts', 'intent_preview', 'thread_messages', 'pickup_reissues', 'account_searches',
                     'thread_reports', 'intent_reports', 'guidance_sessions', 'voice_recordings',
                     'unmet_searches'));

-- ---- Mes produits' sessions of a period, for S13's selection completion: 0038's table has no index on when a
-- session started, and its rows are kept.
CREATE INDEX ai_session_selection_by_start ON app.ai_session (created_at)
  WHERE mode = 'merchant_product_selection';

-- ---- A branch's report that a request isn't for it (reportIntent's `not_relevant`; cat §13.3; FQ102): once
-- per branch and request, counted in S13 and never in S05's queue, which is moderation's (0024's
-- `app.intent_report`). It names the branch, so a second report of the same request counts once, and not the
-- person who sent it (T13).
CREATE TABLE app.irrelevant_report (
  id app.id PRIMARY KEY,
  intent_id app.id NOT NULL REFERENCES app.intent (id),
  branch_id app.id NOT NULL REFERENCES app.branch (id),
  created_at timestamptz NOT NULL,
  CONSTRAINT irrelevant_report_one UNIQUE (intent_id, branch_id)
);
ALTER TABLE app.irrelevant_report ENABLE ROW LEVEL SECURITY;
CREATE INDEX irrelevant_report_by_branch ON app.irrelevant_report (branch_id);
CREATE INDEX irrelevant_report_by_time ON app.irrelevant_report (created_at);
CREATE TRIGGER irrelevant_report_kept BEFORE UPDATE OR DELETE ON app.irrelevant_report
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change('a report is kept as received');
CREATE TRIGGER irrelevant_report_no_truncate BEFORE TRUNCATE ON app.irrelevant_report
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change('reports are kept');

-- ---- The attempts the eligibility predicate refused (T65): a branch's on a request, once a day, under a
-- keyed hash of the three (services/api/src/eligibility-denials.ts): never the branch, the person or the
-- request, which would say who tried to read what. The worker deletes them as the searches above.
CREATE TABLE app.eligibility_denial (
  day date NOT NULL,
  attempt bytea NOT NULL CHECK (pg_catalog.octet_length(attempt) = 32),
  PRIMARY KEY (day, attempt)
);
ALTER TABLE app.eligibility_denial ENABLE ROW LEVEL SECURITY;
