// Where the site's server finds the API and the photos (docs/TECH-DESIGN.md section 5). Only the
// server calls the API, for the public pages, with no cookie and no token: the site holds no session,
// and writes nothing but one more visit to a shop's page. Both settings are public (T57). And where this
// server finds itself (proxy.ts).

/** The contract's Prism mock (`pnpm --filter @monbro/contracts mock`), the default outside production. */
export const MOCK_API_URL = "http://127.0.0.1:4010";

/** The API's base URL: MONBRO_API_URL, or the mock outside production. Null in production without
 * it: the site still starts and serves its other pages, and a public page shows "Service
 * indisponible". */
export function apiUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = env["MONBRO_API_URL"];
  if (configured) return configured.replace(/\/+$/u, "");
  return env["NODE_ENV"] === "production" ? null : MOCK_API_URL;
}

/** The one place photos and a shop's recording load from (spec §21; T14): the project's Storage objects,
 * `https://<ref>.supabase.co/storage/v1/object/`, from SUPABASE_URL. Null when it isn't an HTTPS
 * address of its own: then the CSP allows no photo, each reads as missing, and no recording is heard. */
export function storagePrefix(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = env["SUPABASE_URL"];
  if (!configured) return null;
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") return null;
  return `${url.origin}/storage/v1/object/`;
}

/** The address this server listens on, by the two settings its start reads (the standalone server.js): the
 * machine's own address when it listens on all of them, and no other than the one it was given, since
 * « localhost » is only ::1 on some machines. */
export function ownUrl(env: NodeJS.ProcessEnv = process.env): string {
  const given = env["HOSTNAME"] || "0.0.0.0";
  const host = given === "0.0.0.0" ? "127.0.0.1" : given === "::" ? "::1" : given;
  return `http://${host.includes(":") ? `[${host}]` : host}:${env["PORT"] || "3000"}`;
}
