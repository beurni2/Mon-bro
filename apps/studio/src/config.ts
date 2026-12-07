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
 * the mock for want of MONBRO_API_URL. The overview then says "Démonstration" (F47's badge), so
 * the specs' fixtures never pass for the market's figures. */
export function showsFixtures(env: NodeJS.ProcessEnv = process.env): boolean {
  if (mockMode(env)) return true;
  try {
    return apiUrl(env) === MOCK_API_URL;
  } catch {
    return false;
  }
}
