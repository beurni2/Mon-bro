// Stage 2A's operations (ai §4, §11, §13, §15 to §17; cat §11.2, §13; ADR-047 to ADR-049, ADR-060;
// T8, T54, T66 to T70): the guidance sessions, each on its own paths (T66), Le Prix du Jour's among them
// (Stage 3; docs/plans/stage-3-price-guidance.md), the voice consent and recordings, and Studio's AI pages. Every one is declared here first, with its examples, so the app
// and web lanes build on the mock; the API serves each from the slice `services/api/src/routes.ts`
// `PLANNED` names (docs/plans/stage-2a-api.md section 3), and answers as a path it doesn't serve
// until then. No AI operation publishes, registers, offers, reserves, pays or moves stock (T67).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as a from "../schemas/ai.ts";

// What every session's messages share (ai §13.1; T54, T68; FQ98).
const messageAs = (retry: string) =>
  `The \`Idempotency-Key\` is the app's message id, the same for every retry of these words; \`If-Match\` the session's version read, so a stale one answers VERSION_CONFLICT with \`current_version\` (ai §13.1's SESSION_VERSION_CONFLICT) and the app reads the session again. A retry under a key already answered ${retry}, with no second model call; one sent while the first is still processed answers STATE_CONFLICT, and the app reads the session again before sending the same key once more. The words reach the model only with the mode's own instructions and what its task needs (T68): contact-like text is taken out first, and the text is never logged. The answer is validated against the mode, the schema, the catalog's ids and ranges, repaired once, and otherwise becomes the step \`manual\`; nothing usable understood is the step \`manual\` too, and nothing published matching is \`no_match\` (ai §12.2). Counted (FQ98): a session takes 30 messages (\`messages_left\`), then STATE_CONFLICT with nothing sent, and the app offers the manual form or starts a new session; one model call at a time per account, a second, while the first runs, answering RATE_LIMITED with the seconds to wait, before anything is sent; a retry under a key already answered is never limited. With its workflow off or inference stopped, AI_UNAVAILABLE, nothing sent, and the session reads \`failed\` (T69), so the same key then answers STATE_CONFLICT. A model that fails, or takes longer than 8 seconds, answers AI_UNAVAILABLE at once with the session as it was (ai §15.3), and nothing is kept under the key: the same key sent again is read afresh, a new call.`;
const MESSAGE = messageAs("replays the answer");
const TAP =
  "A tap applied directly, with no language model (ai §4.2): `If-Match` the session's version read, one `Idempotency-Key` per tap. A value the same as an inferred one confirms it; another replaces it as explicit, and a value the person chose is never replaced by a later answer.";
const ANSWER = `${TAP} The candidates are retrieved again only when the terms they depend on changed, by meaning where the embedding answers and by the catalog's keyword search where it doesn't, never AI_UNAVAILABLE (T69).`;
const DISCARD =
  "Its owner ends it (ai §13's discard), whatever it holds, so it takes no `If-Match`: it takes no message or answer from then on. A retry with the same key answers the discard it made; a completed session answers STATE_CONFLICT.";
const RECORDING =
  "A recording's signed upload URL, for its session's owner with the account's consent current (VOICE_CONSENT_REQUIRED otherwise) and the voice workflow on (AI_UNAVAILABLE otherwise, before anything is issued: T69). The recording is the account's own, in its own private storage, never an upload any other operation can attach (ADR-060). A declared length past 30 seconds answers AUDIO_TOO_LONG. As `createMyUpload`, the receipt keeps the recording's id, never the URL: a replay signs a fresh URL until the file arrives, then answers STATE_CONFLICT, as it does 20 hours after the first URL. An account gets at most 30 recordings' URLs in ten minutes, across its sessions: past it, RATE_LIMITED with `retry_after_seconds`, before anything is issued; a key already answered is never limited.";
const TRANSCRIPTION =
  "Transcribes the session's recording once it arrived (MEDIA_NOT_READY before), and answers the transcript in the same call (ai §11.1), for its owner alone (T70): it goes nowhere until the person sends it as a message. The recording's audio is deleted as the call ends, whatever its outcome (ADR-060); its transcript is kept with it for the session's life and no longer (FQ60). Longer than 30 seconds as received (its AAC frames counted as a decoder plays them, whatever its headers state), AUDIO_TOO_LONG; speech not clear enough, or a file that isn't the recording declared (another size, or not one AAC audio track in an unfragmented MPEG-4 file), AUDIO_UNCLEAR; the consent withdrawn since, VOICE_CONSENT_REQUIRED; the workflow off, or the speech model failing or taking longer than 15 seconds, AI_UNAVAILABLE (the person records again: nothing is kept for a retry); a session completed, discarded or failed, or with no message left, or a recording already transcribed under another key, STATE_CONFLICT. One model call at a time per account, as for messages. The receipt keeps the recording's id, never the text: a retry under the same key reads the transcript kept with the recording, with no second call, and once the session ended answers STATE_CONFLICT.";

/** Le Prix du Jour's search keeps the session's id in its receipts, and no answer (T2, T54, T68). */
const REREAD =
  "A retry under a key already answered answers with the search as it reads now: no receipt keeps the buyer's words, or a price to be shown again as today's.";

const SELECTION =
  "For staff of the branch holding a catalog task, as `registerBranchProducts` is (the owner, a manager, a sales clerk; FQ41; T20): others of its staff get FORBIDDEN, anyone else NOT_FOUND (T7).";
const OFFER =
  "For staff of the branch holding `answer_requests` (T20), as `createOffer` is: the predicate first, so a request the branch can't read answers NOT_FOUND exactly as a missing one (T7, T65), one the predicate doesn't admit it to, or no longer open, unless the branch offered on it, and it never learns of a newer revision; a lead of the branch's that ended answers STATE_CONFLICT (FQ69); then a session on a revision the request has left, OFFER_STALE, and the shop starts one on the current revision. Others of its staff get FORBIDDEN.";

const OFFER_READ =
  "For staff of the branch holding `answer_requests` while it can read the lead, as `getLead` is (T20, T65): otherwise NOT_FOUND (T7); others of its staff get FORBIDDEN.";

const PLAN =
  "For its maker, while they hold `publish_offers` at the branch (T20), as `previewBranchCampaign` is: other staff there get FORBIDDEN, anyone else NOT_FOUND, as for another's session (T7, T66).";

export const AI_OPERATIONS: Operation[] = [
  // ── Trouve-moi ça's guidance, for the buyer (Stage 2A slice 2; B05 to B07) ──
  {
    id: "createIntentGuidance",
    method: "post",
    path: "/v1/intent-guidance",
    summary: "Start a buyer's guidance session",
    description:
      "For the signed-in buyer composing a request (B05; ai §4.1, §7.1), when B05 opens, so the search key sends one message: a session in Trouve-moi ça's mode, bound to the buyer and never answered on another feature's route (T66). Its first step is `describe`, or with a product given, the next question. With `ai_request_guidance` off or inference stopped, AI_UNAVAILABLE before anything is kept, and B05 searches the catalog as it does today (T69). An added zone that isn't active answers ZONE_NOT_ACTIVE. A guest has no session (ai §16.2). Counted: an account starts 20 sessions in ten minutes from the first, and one that names a product, counted at once, also takes a turn at countCatalogRegistrations' limit; past either, RATE_LIMITED with `retry_after_seconds` and neither turn taken, before anything is looked up (nothing kept, so the same key may be sent again); a retry under a key already answered is never limited.",
    idempotent: true,
    body: a.IntentGuidanceCreate,
    ok: { status: 201, json: a.IntentGuidance },
    errors: ["AI_UNAVAILABLE", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "getIntentGuidance",
    method: "get",
    path: "/v1/intent-guidance/{guidance_id}",
    summary: "Read a buyer's guidance session",
    description:
      "For its buyer alone, to resume it (B05 / Reprise; ai §4.1): the session as it stands, with its last step and candidates, and no new model call. An expired one reads `expired`. Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: a.IntentGuidance },
  },
  {
    id: "sendIntentGuidanceMessage",
    method: "post",
    path: "/v1/intent-guidance/{guidance_id}/messages",
    summary: "Send the buyer's words to their session",
    description: `For its buyer: interprets the words in Trouve-moi ça's mode, merges what they say into the terms without touching a value the buyer chose, retrieves the candidates from the published catalog (ai §6.2) and answers the session with its next step (ai §4.2). ${MESSAGE} Each message also takes a turn at countCatalogRegistrations' limit, since its candidates are counted again (T73): past it, RATE_LIMITED with \`retry_after_seconds\`, before anything is looked up or sent. While the model reads, the session reads \`understanding\`; a tap or a discard meanwhile wins, and the message then answers VERSION_CONFLICT with nothing merged. The answers, in order: a stale or missing \`If-Match\` (VERSION_CONFLICT, INVALID_REQUEST), an expired session (SESSION_EXPIRED), a completed, discarded or failed one or no message left (STATE_CONFLICT), a \`recording_id\` that isn't one of the session's own transcribed recordings (NOT_FOUND naming it), the workflow off (AI_UNAVAILABLE), then the account's call in progress, a transcription's included (STATE_CONFLICT for the same key, RATE_LIMITED for another). Words sent with their recording's \`recording_id\` give values that each wait for a tap (\`confirmation_required\`) but the category: the product, the requirements, the condition, the quantity and the budget (T70), so misheard speech filters nothing until the buyer confirms it.`,
    idempotent: true,
    versioned: true,
    body: a.GuidanceMessageCreate,
    ok: { status: 201, json: a.IntentGuidance },
    errors: ["AI_UNAVAILABLE", "SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "answerIntentGuidance",
    method: "post",
    path: "/v1/intent-guidance/{guidance_id}/answers",
    summary: "Apply the buyer's tap to their session",
    description: `For its buyer: a category, a product, a value, "Je ne sais pas", a condition, a quantity or the budget chosen or confirmed, or a value removed (B05 / Question, Corriger l'extraction). ${ANSWER} The budget stays in the buyer's own session (T8). A condition a chosen variant doesn't allow answers INVALID_REQUEST naming \`condition\`; a value or a condition that rules out every candidate makes the next step \`no_match\`. A stale \`If-Match\` answers VERSION_CONFLICT first; then an expired session answers SESSION_EXPIRED, and a completed, discarded or failed one STATE_CONFLICT. A category, a product, a value, "Je ne sais pas", a condition or one of these removed takes a turn at \`countCatalogRegistrations\`' limit (its candidates are counted again), then RATE_LIMITED with \`retry_after_seconds\`, before anything is looked up; a quantity or a budget, given or removed, takes none, and a retry under a key already answered is never limited. Publishing is \`createIntent\`'s, with its own key (ai §4.3).`,
    idempotent: true,
    versioned: true,
    body: a.IntentGuidanceAnswer,
    ok: { status: 201, json: a.IntentGuidance },
    errors: ["SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "discardIntentGuidance",
    method: "post",
    path: "/v1/intent-guidance/{guidance_id}/discard",
    summary: "Discard a buyer's guidance session",
    description: `For its buyer, when the search is cleared or the draft deleted (ai §4.1). ${DISCARD}`,
    idempotent: true,
    ok: { status: 201, json: a.IntentGuidance },
    errors: ["STATE_CONFLICT"],
  },
  // ── Voice (Stage 2A slice 4; B05, M07, B29; ai §11; FQ96) ──
  {
    id: "getVoiceConsent",
    method: "get",
    path: "/v1/me/voice-consent",
    summary: "Read the account's voice consent",
    description:
      "The signed-in account's consent to cloud transcription (ai §11.1; FQ96), for every mode that takes voice, with the disclosure in force: B05 / Consentement, M07 / Consentement, B10's microphone and Moi's preferences (B29 / Transcription vocale) read it.",
    ok: { status: 200, json: a.VoiceConsent },
  },
  {
    id: "recordVoiceConsent",
    method: "post",
    path: "/v1/me/voice-consent",
    summary: "Give the account's voice consent",
    description:
      "After the disclosure, before a first recording (ai §11.1; FQ96): the version shown, which must be the one in force (STATE_CONFLICT otherwise). Kept with its time, for the account. A retry with the same key answers the consent it recorded.",
    idempotent: true,
    body: a.VoiceConsentCreate,
    ok: { status: 201, json: a.VoiceConsent },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "withdrawVoiceConsent",
    method: "post",
    path: "/v1/me/voice-consent/withdrawal",
    summary: "Withdraw the account's voice consent",
    description:
      "From Moi's preferences (B29 / Transcription vocale): no recording is issued or transcribed from then on, and any recording not yet transcribed is deleted (ADR-060). Typing works as before. A retry with the same key answers the withdrawal it made; with no consent given, it answers the consent as it is.",
    idempotent: true,
    ok: { status: 201, json: a.VoiceConsent },
  },
  {
    id: "createIntentGuidanceRecording",
    method: "post",
    path: "/v1/intent-guidance/{guidance_id}/recordings",
    summary: "Get a signed upload URL for a buyer's recording",
    description: `For its buyer, from B05's microphone (B05 / Enregistrement). ${RECORDING} An expired session answers SESSION_EXPIRED; a completed, discarded or failed one, or one with no message left to send a transcript as, STATE_CONFLICT.`,
    idempotent: true,
    body: a.VoiceRecordingCreate,
    ok: { status: 201, json: a.VoiceRecordingTicket },
    errors: ["AI_UNAVAILABLE", "VOICE_CONSENT_REQUIRED", "AUDIO_TOO_LONG", "SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "transcribeIntentGuidanceRecording",
    method: "post",
    path: "/v1/intent-guidance/{guidance_id}/recordings/{recording_id}/transcription",
    summary: "Transcribe a buyer's recording",
    description: `For its buyer (B05 / Transcription en cours, Transcription). ${TRANSCRIPTION}`,
    idempotent: true,
    ok: { status: 201, json: a.VoiceTranscript },
    errors: [
      "AI_UNAVAILABLE",
      "VOICE_CONSENT_REQUIRED",
      "MEDIA_NOT_READY",
      "AUDIO_TOO_LONG",
      "AUDIO_UNCLEAR",
      "SESSION_EXPIRED",
      "STATE_CONFLICT",
    ],
  },
  // ── Le Prix du Jour's search, for the buyer (Stage 3 slice 11; B10) ──
  {
    id: "createDailyPriceGuidance",
    method: "post",
    path: "/v1/daily-price-guidance",
    summary: "Start a buyer's search session in Le Prix du Jour",
    description:
      "For a signed-in buyer (B10; ai §8.1), when they send a sentence or press the microphone (typing alone needs none: `listDailyProducts`): a session in Le Prix du Jour's mode, bound to the buyer and to the zones given, never answered on another feature's route (T66). Its first step is `describe`. With its workflow switched off or inference stopped, AI_UNAVAILABLE before anything is kept, and B10 searches by words as it does today (`listDailyProducts`; T69). A zone that isn't active answers ZONE_NOT_ACTIVE. A guest has no session (ai §16.2). Counted with the account's other sessions: 20 started in ten minutes from the first, then RATE_LIMITED with `retry_after_seconds`, before anything is looked up; a retry under a key already answered is never limited. " +
      REREAD,
    idempotent: true,
    body: a.DailyPriceGuidanceCreate,
    ok: { status: 201, json: a.DailyPriceGuidance },
    errors: ["AI_UNAVAILABLE", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "getDailyPriceGuidance",
    method: "get",
    path: "/v1/daily-price-guidance/{guidance_id}",
    summary: "Read a buyer's search session in Le Prix du Jour",
    description:
      "For its buyer alone, to resume it: the session as it stands, with its last step, and its candidates' prices as they are now (T2), with no new model call. An expired one reads `expired`, and one that ended no longer carries the product's name. Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: a.DailyPriceGuidance },
  },
  {
    id: "sendDailyPriceGuidanceMessage",
    method: "post",
    path: "/v1/daily-price-guidance/{guidance_id}/messages",
    summary: "Send the buyer's words to their search in Le Prix du Jour",
    description: `For its buyer: interprets the words as filters on the packs Le Prix du Jour follows (the product's name, its brand, grade and size, and its category's values), and answers those found with their prices, which come from the shops alone and never reach the model (T67, T68). When several are found it asks one thing that tells them apart, the brand, the grade, the size or a value (ai §8.1). Words that ask for a pack nobody follows end at \`no_match\`: no other feature is proposed (T66). ${messageAs("answers with the search as it reads now (no receipt keeps the buyer's words, or a price to be shown again as today's)")} The answers, in order: a stale or missing \`If-Match\` (VERSION_CONFLICT, INVALID_REQUEST), an expired session (SESSION_EXPIRED), a discarded or failed one or no message left (STATE_CONFLICT), a \`recording_id\` that isn't one of the session's own transcribed recordings (NOT_FOUND naming it), the workflow off (AI_UNAVAILABLE), then the account's call in progress (STATE_CONFLICT for the same key, RATE_LIMITED for another). Words sent with their recording's \`recording_id\` give values that each wait for a tap but the category (T70).`,
    idempotent: true,
    versioned: true,
    body: a.GuidanceMessageCreate,
    ok: { status: 201, json: a.DailyPriceGuidance },
    errors: ["AI_UNAVAILABLE", "SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "answerDailyPriceGuidance",
    method: "post",
    path: "/v1/daily-price-guidance/{guidance_id}/answers",
    summary: "Apply the buyer's tap to their search in Le Prix du Jour",
    description: `For its buyer: everything that waits confirmed at once, or the product's name, a category, a brand, a grade, a size, a value or "Je ne sais pas" chosen or confirmed, or a filter removed. ${TAP} ${REREAD} The packs are found again with each tap by the catalog's own words, as \`listDailyProducts\`' \`q\` finds them, never AI_UNAVAILABLE (T69). A brand, a grade or a size no followed pack has answers INVALID_REQUEST naming \`brand\`, \`grade\` or \`size\`; but a size the step offers, or the session holds, is taken all the same, and ends at \`no_match\`, as a name that finds none does; a name that looks like contact details, naming \`name\` (T68); a value its category's schema doesn't take, naming \`value\`. An expired session answers SESSION_EXPIRED; a discarded or failed one, STATE_CONFLICT.`,
    idempotent: true,
    versioned: true,
    body: a.DailyPriceAnswer,
    ok: { status: 201, json: a.DailyPriceGuidance },
    errors: ["SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "discardDailyPriceGuidance",
    method: "post",
    path: "/v1/daily-price-guidance/{guidance_id}/discard",
    summary: "Discard a buyer's search session in Le Prix du Jour",
    description: `For its buyer, when B10's search is cleared or closed (ai §4.1). ${DISCARD} ${REREAD}`,
    idempotent: true,
    ok: { status: 201, json: a.DailyPriceGuidance },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "createDailyPriceGuidanceRecording",
    method: "post",
    path: "/v1/daily-price-guidance/{guidance_id}/recordings",
    summary: "Get a signed upload URL for a recording in Le Prix du Jour",
    description: `For its buyer, from B10's microphone. ${RECORDING} An expired session answers SESSION_EXPIRED; a discarded or failed one, or one with no message left to send a transcript as, STATE_CONFLICT.`,
    idempotent: true,
    body: a.VoiceRecordingCreate,
    ok: { status: 201, json: a.VoiceRecordingTicket },
    errors: ["AI_UNAVAILABLE", "VOICE_CONSENT_REQUIRED", "AUDIO_TOO_LONG", "SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "transcribeDailyPriceGuidanceRecording",
    method: "post",
    path: "/v1/daily-price-guidance/{guidance_id}/recordings/{recording_id}/transcription",
    summary: "Transcribe a recording in Le Prix du Jour",
    description: `For its buyer (B10). ${TRANSCRIPTION}`,
    idempotent: true,
    ok: { status: 201, json: a.VoiceTranscript },
    errors: [
      "AI_UNAVAILABLE",
      "VOICE_CONSENT_REQUIRED",
      "MEDIA_NOT_READY",
      "AUDIO_TOO_LONG",
      "AUDIO_UNCLEAR",
      "SESSION_EXPIRED",
      "STATE_CONFLICT",
    ],
  },
  // ── Mes produits' search, for a branch (Stage 2A slice 5; M07) ──
  {
    id: "createProductSelectionGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/product-guidance",
    summary: "Start a shop's Mes produits search session",
    description: `For M07's search (ai §3, §19; cat §5.2): a session in Mes produits' mode, bound to the branch. ${SELECTION} With \`ai_merchant_guidance\` off (one switch for Mon Bro as a whole, at the \`platform\` scope) or inference stopped, AI_UNAVAILABLE, and M07 searches by words as today (T69).`,
    idempotent: true,
    body: a.ProductSelectionGuidanceCreate,
    ok: { status: 201, json: a.ProductSelectionGuidance },
    errors: ["FORBIDDEN", "AI_UNAVAILABLE"],
  },
  {
    id: "getProductSelectionGuidance",
    method: "get",
    path: "/v1/branches/{branch_id}/product-guidance/{guidance_id}",
    summary: "Read a shop's Mes produits search session",
    description: `As it stands, with no new model call. ${SELECTION}`,
    ok: { status: 200, json: a.ProductSelectionGuidance },
    errors: ["FORBIDDEN"],
  },
  {
    id: "sendProductSelectionGuidanceMessage",
    method: "post",
    path: "/v1/branches/{branch_id}/product-guidance/{guidance_id}/messages",
    summary: "Send a shop's words to its search session",
    description: `Interprets the words in Mes produits' mode as filters on the published catalog and answers the candidates, ticking nothing (T65, T67). ${SELECTION} ${MESSAGE} An expired session answers SESSION_EXPIRED; a discarded or failed one, STATE_CONFLICT.`,
    idempotent: true,
    versioned: true,
    body: a.GuidanceMessageCreate,
    ok: { status: 201, json: a.ProductSelectionGuidance },
    errors: ["FORBIDDEN", "AI_UNAVAILABLE", "SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "answerProductSelectionGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/product-guidance/{guidance_id}/answers",
    summary: "Apply a shop's tap to its search session",
    description: `A category, a brand, a value, "Je ne sais pas" or a condition chosen, or a filter removed. ${ANSWER} ${SELECTION} An expired session answers SESSION_EXPIRED; a discarded or failed one, STATE_CONFLICT. Registering is \`registerBranchProducts\`'s alone.`,
    idempotent: true,
    versioned: true,
    body: a.ProductSelectionAnswer,
    ok: { status: 201, json: a.ProductSelectionGuidance },
    errors: ["FORBIDDEN", "SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "discardProductSelectionGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/product-guidance/{guidance_id}/discard",
    summary: "Discard a shop's search session",
    description: `When M07 closes, on a branch switch or at sign-out. ${DISCARD} ${SELECTION}`,
    idempotent: true,
    ok: { status: 201, json: a.ProductSelectionGuidance },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "createProductSelectionRecording",
    method: "post",
    path: "/v1/branches/{branch_id}/product-guidance/{guidance_id}/recordings",
    summary: "Get a signed upload URL for a shop's recording",
    description: `From M07's microphone (M07 / Enregistrement). ${RECORDING} ${SELECTION} An expired session answers SESSION_EXPIRED; a discarded or failed one, STATE_CONFLICT.`,
    idempotent: true,
    body: a.VoiceRecordingCreate,
    ok: { status: 201, json: a.VoiceRecordingTicket },
    errors: [
      "FORBIDDEN",
      "AI_UNAVAILABLE",
      "VOICE_CONSENT_REQUIRED",
      "AUDIO_TOO_LONG",
      "SESSION_EXPIRED",
      "STATE_CONFLICT",
    ],
  },
  {
    id: "transcribeProductSelectionRecording",
    method: "post",
    path: "/v1/branches/{branch_id}/product-guidance/{guidance_id}/recordings/{recording_id}/transcription",
    summary: "Transcribe a shop's recording",
    description: `M07 / Transcription. ${TRANSCRIPTION} ${SELECTION}`,
    idempotent: true,
    ok: { status: 201, json: a.VoiceTranscript },
    errors: [
      "FORBIDDEN",
      "AI_UNAVAILABLE",
      "VOICE_CONSENT_REQUIRED",
      "MEDIA_NOT_READY",
      "AUDIO_TOO_LONG",
      "AUDIO_UNCLEAR",
      "SESSION_EXPIRED",
      "STATE_CONFLICT",
    ],
  },
  // ── A lead's private offer, for a branch (Stage 2A slice 5; M06) ──
  {
    id: "createOfferGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/leads/{intent_id}/offer-guidance",
    summary: "Start a shop's guidance on a lead's offer",
    description: `From M06 (ai §7.2): a session in the private offer's mode, bound to the branch and the lead at its current revision, holding the lead as \`getLead\` shows it, never the budget or the buyer (T8, T68). ${OFFER} A lead whose \`matches\` are empty, sent to the shops of a category (ADR-094), answers STATE_CONFLICT until the branch has something to offer. With \`ai_merchant_guidance\` off (one switch for Mon Bro as a whole, at the \`platform\` scope) or inference stopped, AI_UNAVAILABLE, and M06's form works as built (T69). M06 takes no voice in Stage 2A.`,
    idempotent: true,
    ok: { status: 201, json: a.OfferGuidance },
    errors: ["FORBIDDEN", "AI_UNAVAILABLE", "STATE_CONFLICT"],
  },
  {
    id: "getOfferGuidance",
    method: "get",
    path: "/v1/branches/{branch_id}/offer-guidance/{guidance_id}",
    summary: "Read a shop's guidance on a lead's offer",
    description: `As it stands, with no new model call. ${OFFER_READ}`,
    ok: { status: 200, json: a.OfferGuidance },
    errors: ["FORBIDDEN"],
  },
  {
    id: "sendOfferGuidanceMessage",
    method: "post",
    path: "/v1/branches/{branch_id}/offer-guidance/{guidance_id}/messages",
    summary: "Send a shop's words about its offer",
    description: `Interprets the shop's words ("145 000 l'unité, garantie 6 mois, valable 3 jours") in the private offer's mode into the form's structured values for the lead's matching registrations: never the note or the fees, never a value the shop didn't state, and no stock moved (T22, T67). ${OFFER} ${MESSAGE} An expired session answers SESSION_EXPIRED; a discarded or failed one, STATE_CONFLICT.`,
    idempotent: true,
    versioned: true,
    body: a.GuidanceMessageCreate,
    ok: { status: 201, json: a.OfferGuidance },
    errors: ["FORBIDDEN", "AI_UNAVAILABLE", "SESSION_EXPIRED", "STATE_CONFLICT", "OFFER_STALE"],
  },
  {
    id: "answerOfferGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/offer-guidance/{guidance_id}/answers",
    summary: "Apply a shop's values to its offer guidance",
    description: `The registration, the unit price, the warranty or the validity chosen, typed or confirmed on M06's form. ${ANSWER} ${OFFER} An expired session answers SESSION_EXPIRED; a discarded or failed one, STATE_CONFLICT. Sending the offer is \`createOffer\`'s, with its own key.`,
    idempotent: true,
    versioned: true,
    body: a.OfferGuidanceAnswer,
    ok: { status: 201, json: a.OfferGuidance },
    errors: ["FORBIDDEN", "SESSION_EXPIRED", "STATE_CONFLICT", "OFFER_STALE"],
  },
  {
    id: "discardOfferGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/offer-guidance/{guidance_id}/discard",
    summary: "Discard a shop's offer guidance",
    description: `When M06 closes, on a branch switch or at sign-out, a lead ended or revised. ${DISCARD} ${OFFER_READ}`,
    idempotent: true,
    ok: { status: 201, json: a.OfferGuidance },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  // ── A Plan d'offre's terms, for a branch (Stage 6; M13) ──
  {
    id: "createCampaignGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/campaign-guidance",
    summary: "Start a shop's guidance on a plan's terms",
    description: `From M13, when the shop chooses to say its terms (ai §10.1): a session in this mode, bound to the branch, whatever the plan sells. ${PLAN} With \`ai_merchant_guidance\` off or inference stopped, AI_UNAVAILABLE before anything is kept, and the page's own fields work as they do without it (T69). It takes no voice.`,
    idempotent: true,
    ok: { status: 201, json: a.CampaignGuidance },
    errors: ["FORBIDDEN", "AI_UNAVAILABLE"],
  },
  {
    id: "getCampaignGuidance",
    method: "get",
    path: "/v1/branches/{branch_id}/campaign-guidance/{guidance_id}",
    summary: "Read a shop's guidance on a plan's terms",
    description: `As it stands, with no new model call. ${PLAN}`,
    ok: { status: 200, json: a.CampaignGuidance },
    errors: ["FORBIDDEN"],
  },
  {
    id: "sendCampaignGuidanceMessage",
    method: "post",
    path: "/v1/branches/{branch_id}/campaign-guidance/{guidance_id}/messages",
    summary: "Send a shop's words about a plan's terms",
    description: `Reads the shop's words (« 30 pièces, 15 000 au début, 12 000 à partir de 10 acheteurs, acompte 3 000, ça finit vendredi à 18 h ») into M13's fields: \`heard\` holds what this message says and nothing an earlier one did, \`unsure\` the fields it names without one value. A day is read by the server's clock, at the branch (T1); nothing is published, checked or kept as a plan (T67). ${PLAN} ${MESSAGE} An expired session answers SESSION_EXPIRED; a discarded or failed one, STATE_CONFLICT.`,
    idempotent: true,
    versioned: true,
    body: a.GuidanceMessageCreate,
    ok: { status: 201, json: a.CampaignGuidance },
    errors: ["FORBIDDEN", "AI_UNAVAILABLE", "SESSION_EXPIRED", "STATE_CONFLICT"],
  },
  {
    id: "discardCampaignGuidance",
    method: "post",
    path: "/v1/branches/{branch_id}/campaign-guidance/{guidance_id}/discard",
    summary: "Discard a shop's guidance on a plan's terms",
    description: `When M13 closes or its plan is published, on a branch switch or at sign-out. ${DISCARD} ${PLAN}`,
    idempotent: true,
    ok: { status: 201, json: a.CampaignGuidance },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  // ── Studio (Stage 2A slices 2 and 6; S01, S02, S13, S14) ──
  {
    id: "getStudioAiModels",
    method: "get",
    path: "/v1/studio/ai/models",
    summary: "Read the AI models and prompt versions in use",
    description:
      "For S14 / Modèles et consignes (ai §12.1, §17; FQ59): the one active model per role with its provider and since when, and each mode's prompt and response versions; the test adapter shown as `fake`. Read only; never an account id, a token or an endpoint (T57).",
    studioRoles: ["admin"],
    ok: { status: 200, json: a.StudioAiModels },
  },
  {
    id: "getStudioAiBudget",
    method: "get",
    path: "/v1/studio/ai/budget",
    summary: "Read the month's AI spending",
    description:
      "For S14 / Budget (ai §15.3; FQ63, FQ95, FQ98): the month's limit in US dollars, what is spent, the share used, each threshold with when it was crossed, and the stop at 100 % with when inference resumes. Read only: the limit is a server setting.",
    studioRoles: ["admin", "finance"],
    ok: { status: 200, json: a.StudioAiSpending },
  },
  {
    id: "getStudioAiUsage",
    method: "get",
    path: "/v1/studio/ai/usage",
    summary: "Read AI usage over a period",
    description:
      "For S13's AI overview (ai §17; cat §13.3): by mode, role and model, counts, latency and cost over the period, aggregates only (T68).",
    studioRoles: ["admin", "finance"],
    query: Type.Object({ period: a.AiUsagePeriod }),
    ok: { status: 200, json: a.StudioAiUsage },
  },
  {
    id: "listStudioUnmetSearches",
    method: "get",
    path: "/v1/studio/ai/unmet-searches",
    summary: "List searches that found nothing",
    description:
      "For S13 / Recherches sans résultat (ai §17; cat §3.1; FQ94): this month's unmet searches by category and normalized term, from three accounts each, naming none (T68): admin and support read it (FQ94).",
    studioRoles: ["admin", "support"],
    query: Type.Object({ category_id: opt(id("Only this category and its subcategories.")), ...pageQuery }),
    ok: { status: 200, json: a.StudioUnmetSearchPage },
  },
  {
    id: "getStudioCatalogMeasures",
    method: "get",
    path: "/v1/studio/catalog-measures",
    summary: "Read the catalog's measures over a period",
    description: "For S13 / Catalogue et demande (cat §13.3): counts only.",
    studioRoles: ["admin"],
    query: Type.Object({ period: a.AiUsagePeriod }),
    ok: { status: 200, json: a.StudioCatalogMeasures },
  },
  {
    id: "listStudioVocabulary",
    method: "get",
    path: "/v1/studio/ai/vocabulary",
    summary: "List the vocabulary's terms",
    description: "For S02 / Vocabulaire (ai §17): by kind, status or the start of a phrase.",
    studioRoles: ["admin"],
    query: Type.Object({
      kind: opt(Type.Enum(["category", "attribute_value", "clarify"])),
      status: opt(a.VocabularyStatus),
      q: opt(Type.String({ minLength: 1, maxLength: 60 })),
      ...pageQuery,
    }),
    ok: { status: 200, json: a.StudioVocabularyPage },
  },
  {
    id: "getStudioVocabularyTerm",
    method: "get",
    path: "/v1/studio/ai/vocabulary/{term_id}",
    summary: "Read a vocabulary term and its history",
    description: "Who changed it, when and why (ai §16.2).",
    studioRoles: ["admin"],
    ok: { status: 200, json: a.StudioVocabularyTermDetail },
  },
  {
    id: "createStudioVocabularyTerm",
    method: "post",
    path: "/v1/studio/ai/vocabulary",
    summary: "Add a vocabulary term",
    description:
      "A local word for a category or a value, or a phrase to clarify, with the reason (ai §17). A phrase another active term holds answers INVALID_REQUEST naming `phrase`; a category that isn't active, NOT_FOUND naming `category_id`. It makes no catalog version (ADR-041).",
    studioRoles: ["admin"],
    idempotent: true,
    body: a.StudioVocabularyTermInput,
    ok: { status: 201, json: a.StudioVocabularyTerm },
  },
  {
    id: "updateStudioVocabularyTerm",
    method: "put",
    path: "/v1/studio/ai/vocabulary/{term_id}",
    summary: "Change a vocabulary term",
    description:
      "The term restated whole, of the same kind (another answers INVALID_REQUEST naming `kind`), with `If-Match` the version read and the reason. A retired term answers STATE_CONFLICT.",
    studioRoles: ["admin"],
    versioned: true,
    body: a.StudioVocabularyTermInput,
    ok: { status: 200, json: a.StudioVocabularyTerm },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "retireStudioVocabularyTerm",
    method: "post",
    path: "/v1/studio/ai/vocabulary/{term_id}/retirement",
    summary: "Retire a vocabulary term",
    description:
      "Kept with its history, read by nothing from then on. A retry with the same key answers the retirement it made; one already retired, STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: a.StudioVocabularyRetirement,
    ok: { status: 201, json: a.StudioVocabularyTerm },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioIndexingJobs",
    method: "get",
    path: "/v1/studio/indexing-jobs",
    summary: "List the catalog's indexing jobs",
    description:
      "For S02 / Indexation (ai §17; ADR-048): jobs by state, newest first, with the counts, the oldest pending job and the latency (ai §17.1).",
    studioRoles: ["admin"],
    query: Type.Object({ state: opt(a.IndexingJobState), ...pageQuery }),
    ok: { status: 200, json: a.StudioIndexingJobPage },
  },
  {
    id: "getStudioIndexingJob",
    method: "get",
    path: "/v1/studio/indexing-jobs/{job_id}",
    summary: "Read an indexing job",
    description: "With its failure's reason in Studio's words (T13, T57).",
    studioRoles: ["admin"],
    ok: { status: 200, json: a.StudioIndexingJob },
  },
  {
    id: "retryStudioIndexingJob",
    method: "post",
    path: "/v1/studio/indexing-jobs/{job_id}/retry",
    summary: "Retry a failed indexing job",
    description:
      "S02 / Indexation's \"Relancer\": a failed job back to pending with three more tries, suspended while inference is stopped, with its reason kept in the job's history (F25's « Motif »). A retry with the same key answers the retry it made; a job that isn't failed (a stale one is never retried), STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: a.StudioIndexingRetry,
    ok: { status: 201, json: a.StudioIndexingJob },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "getStudioReindex",
    method: "get",
    path: "/v1/studio/ai/reindex",
    summary: "Read the catalog's reindex",
    description:
      "For S02 / Indexation (ai §17; F23, F26): when the embedding model changes, how many published searchable versions have the new model's vector, of how many, and whether the reindex runs, is suspended or is done.",
    studioRoles: ["admin"],
    ok: { status: 200, json: a.StudioReindex },
  },
];
