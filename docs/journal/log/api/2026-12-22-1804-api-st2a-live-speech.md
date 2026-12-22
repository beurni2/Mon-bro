#### 2026-12-22 18:04 UTC · api · api/st2a-live-speech · PR none

**Did:** Stage 2A's slice 7c, part 3 (`docs/plans/stage-2a-live.md` section 8): `workersAiSpeech` in `services/api/src/ai/workers-ai.ts`, Cloudflare Workers AI's adapter for `@cf/openai/whisper-large-v3-turbo`; 60 of the evaluation's cases said by `espeak-ng` (`services/api/src/ai/eval/recordings/`, made by `services/api/scripts/recordings.ts`), heard after the written cases while `ai_voice` is on (`services/api/src/ai-evaluation.ts` `heardOne`); the numbers heard as the score (`ai/eval/spoken.ts` `numbersHeard`, `spokenScoreOf`); the report's speech part; `transcribed` (`ai/speech.ts`), shared with the app's recordings (`voice.ts`). Records PR #277's merge and its runs.

**Why:** ai §18.1 asks for 98 % of critical spoken values, and FQ97 says that the synthetic recordings are made in the session.

**Verified:** In the session: `services/api` (525) and `tools/ops` (310) unit tests, the evaluation's run and the app's voice (49), the evaluation's cases and the uploads' retention (24) on a database, types, eslint, the whole database suite (1,386) and the privacy suite (57); the API's image built and checked with the recordings in it. PR #274's runs on `main`: `ci` 51109429311 and `deploy-dev` 51109429333, green. Two fresh reviews, one on privacy and security: no must-fix, no leak; every finding fixed or answered.

**Not verified:** Nothing was sent to Cloudflare. Whether its model takes MPEG-4 is open until the first call. Nobody has listened to the recordings; their phonetics were read.

**Decisions and questions:** ADR-049 takes an update line. A run needs `ai_voice` on for its recordings, which also opens the microphone to everyone on `dev`, on the test adapter.

**Next:** Push; `ci`; the PR; the founder's card; the squash. Then the live run (`docs/plans/stage-2a-live.md` section 6).
