// Runs once as Studio's server starts, before it answers anything (Next's `register`): a server
// without its API address or its cookie key refuses to start, rather than refusing every page once
// it's up (ADR-033). The build doesn't need either: the key is read at run time, never built in.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { apiUrl } = await import("./src/config.ts");
  const { cookieKey } = await import("./src/seal.ts");
  apiUrl();
  cookieKey();
}
