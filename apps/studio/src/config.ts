// Where Studio's server finds the API. Studio's server alone calls it, with the staff session held
// in an HttpOnly cookie (the contract's Session schema; docs/TECH-DESIGN.md section 5): no API
// address, token or response ever reaches the page's JavaScript.

/** The contract's Prism mock (`pnpm --filter @monbro/contracts mock`), the default outside production. */
export const MOCK_API_URL = "http://127.0.0.1:4010";

export class ConfigError extends Error {}

/** The API's base URL: MONBRO_API_URL, or the mock outside production. */
export function apiUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env["MONBRO_API_URL"];
  if (configured) return configured.replace(/\/+$/u, "");
  if (env["NODE_ENV"] === "production" && env["MONBRO_MOCK"] !== "1") {
    throw new ConfigError("MONBRO_API_URL is not set");
  }
  return MOCK_API_URL;
}

/** True only when MONBRO_MOCK=1 and the API is on this machine: then a test may choose the mock's
 * fixture through the `mb_mock` cookie (Prism's `Prefer` header). Never true against a real API. */
export function mockMode(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env["MONBRO_MOCK"] !== "1") return false;
  let host: string;
  try {
    host = new URL(apiUrl(env)).hostname;
  } catch {
    return false;
  }
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
}

/** True when Studio's data come from the contract's mock: in mock mode, or when it falls back to
 * the mock for want of MONBRO_API_URL. Only then may Studio seal its cookies with the fixed test key
 * (src/seal.ts), since no real data flow. */
export function showsFixtures(env: NodeJS.ProcessEnv = process.env): boolean {
  if (mockMode(env)) return true;
  try {
    return apiUrl(env) === MOCK_API_URL;
  } catch {
    return false;
  }
}

/** An address's origin when it is an HTTPS address of its own, without a path, a query or credentials;
 * null for anything else. */
function originOf(configured: string | undefined): string | null {
  if (!configured) return null;
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") return null;
  return url.origin;
}

/**
 * The one storage origin Studio's pages may reach (S02 / Photothèque; ADR-046; T14, T15): the
 * project's Storage, `https://<ref>.supabase.co`, from SUPABASE_URL, which serves the signed upload
 * URL, the short-lived reads of an original and the public derivatives alike. Null when it isn't an
 * HTTPS address of its own: then the CSP names no other origin, no image shows and no upload is
 * offered. Public, as the site's (T57).
 */
export const storageOrigin = (env: Readonly<Record<string, string | undefined>> = process.env): string | null =>
  originOf(env["SUPABASE_URL"]);

/** The public site's address, from MONBRO_SITE_URL, which a shop's page links its public page to (studio
 * §7.3). Null when it isn't set: the page then says what guests see, without the link. */
export const siteUrl = (env: Readonly<Record<string, string | undefined>> = process.env): string | null =>
  originOf(env["MONBRO_SITE_URL"]);
