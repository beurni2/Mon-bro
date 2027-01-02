// @monbro/api: the API (docs/TECH-DESIGN.md section 6). The worker joins it in a later slice
// (ADR-024).
export { buildApp, BODY_LIMIT, type AppOptions } from "./app.ts";
export { NO_STORE } from "./answers.ts";
export { errorKind } from "./health.ts";
export { GUEST, STAFF_ROLES, STUDIO_ROLES } from "./authz/actor.ts";
export type { Actor, Guest, Person, StaffGrant, StaffRole, StudioRole, StudioStaff } from "./authz/actor.ts";
export {
  decide,
  isActive,
  rolesAt,
  type BranchFacts,
  type Decision,
  type Refusal,
  type Request,
} from "./authz/decide.ts";
export { project, WHITELISTS, type Audience } from "./authz/projections.ts";
export {
  admittedBuyingPlans,
  buyingPlanMatches,
  eligibleBranches,
  isEligible,
  matchingRegistrations,
  priceDemand,
  registrationCounts,
  requestMatches,
  type AcceptedCondition,
  type Demand,
  type DemandRequirement,
} from "./authz/eligibility.ts";
export { BUCKETS, PRIVATE_BUCKET, PRIVATE_CACHE_CONTROL, PUBLIC_BUCKET, type BucketSpec } from "./storage/buckets.ts";
export {
  API_LINK,
  connect,
  databaseTarget,
  HEALTH_LINK,
  POOLER_APP_USER,
  SCRIPT_LINK,
  SESSION_POOLER_HOST,
  SESSION_POOLER_PORT,
  WORKER_LINK,
  type DatabaseLink,
  type DatabaseTarget,
  type Pool,
} from "./db/connection.ts";
export { poolerTls, SUPABASE_ROOT_CA_PATH, supabaseRootCa, type PinnedTls } from "./db/tls.ts";
export {
  applyMigration,
  closedProblems,
  describe as describeDatabaseError,
  migrate,
  pendingMigrations,
  readMigrations,
} from "./db/migrate.ts";
export type { AppliedMigration, MigrationFile } from "./db/migrate.ts";
export type { Deps } from "./deps.ts";
export { runCommand, type Outcome, type Receipt, type Refusing } from "./command.ts";
export { newId } from "./ids.ts";
export {
  askedSince,
  askEvaluation,
  commitOfImage,
  evaluationAt,
  fingerprintOf,
  runsOf,
  type Evaluation,
  type EvaluationRun,
  type StoppedFor,
} from "./ai-evaluation.ts";
export { comparisonOf, publishedScores, publishedSpoken, reportOf, type Reported } from "./ai/eval/report.ts";
export { ACTIVE_PROMPTS, EVALUATED_MODELS, LANGUAGE_CANDIDATES, type EvaluatedModels } from "./ai/models.ts";
export { isAccountId, isApiToken, type WorkersAiKeys } from "./ai/workers-ai.ts";
export { fastifyPath, HANDLERS, PLANNED } from "./routes.ts";
export { LIMITS } from "./auth/limits.ts";
export { readKey, readTestCodes } from "./auth/config.ts";
export { actsOf, MONEY_ACTS, MoneyScriptError, playMoney, type MoneyDeps } from "./ops/money.ts";
export { simulatedPagesPresent, simulatedPartnerPresent, simulatedPlays } from "./money/simulated-partner.ts";
export {
  runStaffCommand,
  STAFF_COMMANDS,
  StaffCommandError,
  type StaffCommand,
  type StaffReport,
} from "./ops/staff.ts";
export { prepareClock, requireReadCommitted, sampled, toDate, toInstant } from "./time/clock.ts";
export type { Clock, ClockSql, Environment, ServerNow, WallNow } from "./time/clock.ts";
