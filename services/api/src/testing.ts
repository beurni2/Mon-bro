// What the tests use beside the package's main entry (`@monbro/api/testing`): the fake clock, and the
// sign-in's doubles (fixed keys, a recording SMS adapter, a planted session, a TOTP code), and an
// in-memory Storage, and the catalog's text rules, its save rules, a schema draft's rules and part 3's
// checks (the seeds' forms, schemas and entries are checked against them), and a request's hash as a
// receipt keeps it (a test plants a receipt as another environment stored it), and the switches' lock
// (a test writes a platform switch as the API does), and the work left for after an answer (the privacy
// harness's test app runs it as the API does).
export { runAfterReplies } from "./after-reply.ts";
export { lockSwitches, requestHash, reserve } from "./command.ts";
export { fakeClock, type FakeClock } from "./time/testing.ts";
export {
  fakeAnswer,
  fakeLanguage,
  ModelFailure,
  type FakeLanguage,
  type LanguageAdapter,
  type LanguageCall,
  type Scripted,
} from "./ai/language.ts";
export * from "./money/partner.ts";
export { simulatedAdapter, SIGNATURE_LIFE_US } from "./money/simulated-adapter.ts";
export { OUTCOME_NAMES, type OutcomeName } from "./money/simulated-outcomes.ts";
export { devPartner } from "./money/dev-partner.ts";
export { financesOf } from "./branch-money.ts";
export { shareKept } from "./campaign-result.ts";
export { routeOf, runSender } from "./money/simulated-sender.ts";
export {
  SIGNATURE_HEADER,
  signedAt,
  simulatedPagesPresent,
  simulatedPartner,
  simulatedPartnerPresent,
  simulatedPlays,
  type SimulatedPages,
  type SimulatedPartner,
  type SimulatedPlays,
} from "./money/simulated-partner.ts";
export type { ServerNow } from "./time/clock.ts";
export { heldOf, post, postOutside, type DebitEvent, type Source } from "./money/journal.ts";
export {
  endOrder,
  giveBack,
  handOver,
  lockOrder,
  openOrder,
  recordDebit,
  setFinalPrice,
  type EndedBecause,
  type OrderTerms,
  type PaidOrder,
  type Taken,
  wouldGiveBack,
} from "./money/paid-orders.ts";
export { startPayment } from "./money/payments.ts";
export { coverTakenBack } from "./money/refund-word.ts";
export { applyMessage, keepMessage } from "./money/partner-messages.ts";
export {
  answerFromSide,
  answerSideAppeal,
  appealSide,
  decideSide,
  openSide,
  reopenSide,
  sideOf,
  takeSide,
  writeToSide,
} from "./shop-side.ts";
export { addEvent, attachEvidence, bumpCase, insertCase } from "./support-cases.ts";
export { backNow, keepPreview, recordDecision } from "./case-decisions.ts";
export { openDebtCase, recovered } from "./money-recovery.ts";
export { approveForCase, proposeForCase, refuseForCase } from "./case-corrections.ts";
export { attachProofs } from "./studio-proofs.ts";
export { gapMs, PATIENCE_MS, type PartnerReply } from "./money/partner-talk.ts";
export { askPartner } from "./money/payment-jobs.ts";
export { askRefund } from "./money/refund-jobs.ts";
export { askPayout, ensurePayouts } from "./money/payout-jobs.ts";
export { addDifferenceStep, changeDifference } from "./money/differences.ts";
export { accountLock } from "./money/partner-account.ts";
export { differenceRow } from "./money/difference-reads.ts";
export { lockCorrection } from "./money/correction-records.ts";
export { propose as proposeCorrection } from "./money/corrections.ts";
export { compareStatement, daysToAsk, ensureStatements, keepStatement, missingDays } from "./money/statements.ts";
export { attachDifferenceProofs } from "./studio-proofs.ts";
export { addPayoutStep, lockPayouts, makePayout } from "./money/payouts.ts";
export { reasonsOf, saleMoney, salesMoney, shareOf, type Hold, type SaleMoney } from "./money/shares.ts";
export { openNumber, payoutKeys, sealNumber } from "./money/payout-number.ts";
export { numbersIn } from "./ai/amounts.ts";
export { carriedAt, HOWS as FACT_HOWS, numberSaid, wordsOf } from "./ai/facts.ts";
export { categoriesNamed, lookedFor, meantProducts, namedProducts, vocabularyIn } from "./guidance-messages.ts";
export { ensureAiPurge, purgeAi, PURGE_SUBJECT } from "./ai/purge.ts";
export { countUnmetSearch } from "./ai/unmet.ts";
export {
  DISCLOSURE_VERSION,
  MOST_RECORDING_BYTES,
  MOST_RECORDING_MS,
  recordingPath,
  REISSUE_US,
  RECORDING_TYPE,
} from "./voice.ts";
export {
  ensureVoiceSweep,
  EXPIRE_US,
  SWEEP_BATCH,
  SWEEP_EVERY_MS,
  SWEEP_SUBJECT,
  sweepRecordings,
  URL_END_US,
} from "./voice-sweep.ts";
export {
  FAKE_CLEAR_MS,
  FAKE_TRANSCRIPT,
  fakeSpeech,
  SpeechFailure,
  type FakeSpeech,
  type ScriptedSpeech,
} from "./ai/speech.ts";
export {
  DIMENSIONS,
  EmbeddingFailure,
  fakeEmbedding,
  fakeVector,
  meaningDistance,
  validVector,
  type EmbeddingAdapter,
  type FakeEmbedding,
  type ScriptedEmbedding,
} from "./ai/embedding.ts";
export {
  embedCatalogVersion,
  ensureCatalogUpkeep,
  keepCatalogIndex,
  MAX_TRIES,
  UPKEEP_SUBJECT,
} from "./catalog-index.ts";
export { newSecret, plantSession, recordingSms, seal, testAuth, totpAt, type RecordingSms } from "./auth/testing.ts";
export type { AuthConfig } from "./auth/config.ts";
export { codeHash } from "./auth/tokens.ts";
export type { Client, IssuedSession } from "./auth/sessions.ts";
export { FAKE_STORAGE_BASE, fakeStorage, type FakeStorage, type StoredObject } from "./storage/testing.ts";
export {
  branchPhotoPath,
  derivativePath,
  PRIVATE_BUCKET,
  PUBLIC_BUCKET,
  PUBLIC_CACHE_CONTROL,
} from "./storage/buckets.ts";
export { ensureBranchPhotoCopies, REMOVE_BATCH } from "./branch-photo-jobs.ts";
export { FITTED_SIDE, SMALL_SIDE } from "./media/fitted.ts";
export {
  imageFacts,
  plainM4a,
  plainPng,
  PLANTED_PDF,
  PLANTED_TEXTS,
  plantedJpeg,
  plantedPhoto,
  plantedPng,
  type M4aOptions,
} from "./media/testing.ts";
export { mp4LengthMs } from "./media/mp4.ts";
export { marginOf, SQUARE_SIDES } from "./media/squares.ts";
export {
  ASKERS_AT_ONCE,
  failureKind,
  isTransient,
  PAYERS_AT_ONCE,
  runWorker,
  workOnce,
  type LogSink,
  type WorkerDeps,
} from "./worker-loop.ts";
export {
  ensureRetention,
  RETENTION_BATCH,
  RETENTION_EVERY_MS,
  RETENTION_SUBJECT,
  retainUploads,
  UNATTACHED_KEEP_MS,
} from "./upload-retention.ts";
export { lockCounters } from "./auth/code-limits.ts";
export {
  ANSWER_KEEP_MS,
  ensureRecordsSweep,
  GUIDED_COMMANDS,
  GUIDED_KEEP_MS,
  INVITATION_KEEP_MS,
  RECORDS_EVERY_MS,
  RECORDS_SUBJECT,
  sweepRecords,
} from "./records-sweep.ts";
export {
  backoffMs,
  claimJob,
  failJob,
  finishJob,
  jobDue,
  LEASE_MS,
  MAX_ATTEMPTS,
  waitJob,
  type ClaimedJob,
  type JobKind,
} from "./jobs.ts";
export { ensureSecondTries, LATE_MS, lateWork } from "./late-work.ts";
export { matchBranchPrices, matchPriceAlert, matchStockMove } from "./price-alert-jobs.ts";
export { CHECKS_A_DAY, DRAW_HOUR, DRAW_SUBJECT, drawPriceChecks, ensurePriceChecks } from "./price-check-jobs.ts";
export { lapseReservation } from "./reservation-lapse.ts";
export { drainPool, fillPool } from "./campaign-pool.ts";
export { endPurchase, finishPlace } from "./campaign-end.ts";
export { makePurchase } from "./campaign-purchases.ts";
export { endPlace } from "./campaign-places.ts";
export { openUnsupplied } from "./purchase-cases.ts";
export { lockLine, lockVariants, type Line } from "./stock-ledger.ts";
export { pickupCodeMatches, pickupDigest, pickupKeys, sealPickupCode } from "./pickup-codes.ts";
export { ARRIVAL_GRACE_MS, LIBRARY_MIN_SIDE, MAX_CRASHES, nextLookMs } from "./upload-check.ts";
export { UPLOADS_IN_TEN_MINUTES, UPLOADS_WAITING, URL_LIFE_US } from "./uploads.ts";
export { equivalenceKey, fold, searchText, variantLabel, type VariantFacts } from "./catalog-text.ts";
export { failedChecks, runChecks, sameFamilyName, sameVariant } from "./catalog-checks.ts";
export { contentOf, versionOf, type VersionJson } from "./catalog-entries.ts";
export {
  attributesFit,
  kindProblem,
  requiredKeysFit,
  requiredStated,
  valueDisplay,
  type Content,
} from "./catalog-entry-rules.ts";
export { draftAllowed, fixedBy, type Attribute } from "./category-schema.ts";
export { DUPLICATES_SHOWN } from "./studio-catalog.ts";
export {
  MONTHLY_LIMIT_USD_MICROS,
  monthOf,
  nextMonthStart,
  recordUsage,
  spendingAt,
  type MonthSpending,
  type Usage,
} from "./ai/budget.ts";
export type { ActiveModel } from "./ai/models.ts";
export { CASES, COUNTS, SAMPLE } from "./ai/eval/cases.ts";
export { categoriesOf, type EvalCase, type Labels, type Question, type Values } from "./ai/eval/case.ts";
export { evaluated, inputsOf, type EvalDeps, type EvaluatedAdapters, type Ran } from "./ai/eval/run.ts";
export { evaluateCases, FAILURES_STOP, NO_ANSWER_STOPS } from "./ai-evaluation.ts";
export { BY_ITSELF } from "./ai/eval/report.ts";
export { SPOKEN, type Spoken } from "./ai/eval/spoken.ts";
export { figuresOf, missedBy, scoreOf, type CaseScore } from "./ai/eval/score.ts";
