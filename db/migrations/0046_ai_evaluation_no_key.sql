-- 0046: the AI evaluation's reading by a live model (Stage 2A slice 7c, part 1; ADR-047; FQ59, FQ93; T57, T59,
-- T69; docs/plans/stage-2a-live.md section 2). A run stops with its own reason when `dev`'s worker holds no
-- key for the provider, and nothing is called. Expansion only (T59): every row that was valid stays so.
ALTER TABLE app.ai_evaluation
  DROP CONSTRAINT ai_evaluation_stopped_for_check,
  ADD CONSTRAINT ai_evaluation_stopped_for_check
    CHECK (stopped_for IN ('other_version', 'ai_off', 'no_answer', 'failed', 'no_key'));
