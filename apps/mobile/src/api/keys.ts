// Every query's key starts with its kind, so the cache can tell what it may keep on the phone
// (PERSISTED) and find everything of one branch or merchant to remove it (src/api/cache.ts).
// Espace Pro's data is always under its branch or its merchant: `["branch", id, …]`,
// `["merchant", id, …]`.
export const keys = {
  me: () => ["me"] as const,
  pro: () => ["pro"] as const,
  localities: () => ["localities"] as const,
  zones: (localityId: string) => ["zones", localityId] as const,
  categories: () => ["categories"] as const,
  branch: (branchId: string, ...rest: string[]) => ["branch", branchId, ...rest] as const,
  merchant: (merchantId: string, ...rest: string[]) => ["merchant", merchantId, ...rest] as const,
  /** An upload's ticket holds its signed URL: never persisted (T14). */
  upload: (uploadId: string) => ["upload", uploadId] as const,
};

/** The kinds kept on the phone for reading offline (T52): the account's own profile and zones, the
 * market's lists, and Espace Pro's data by branch and merchant. Never an upload's signed URL, a
 * document, a code or a token (T13, T14); a kind is added here only with its screen's slice, and
 * tests/api-cache.test.ts lists them. */
export const PERSISTED: ReadonlySet<string> = new Set([
  "me",
  "pro",
  "localities",
  "zones",
  "categories",
  "branch",
  "merchant",
]);
