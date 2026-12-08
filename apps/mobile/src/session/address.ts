// The addresses a build may point the app at (`EXPO_PUBLIC_MONBRO_API_URL`, `…_SITE_URL`): https
// only, so a number, a code or a token never crosses the network in clear; plain http only to a
// mock on this machine or the Android emulator's host. Anything else is no address at all, and
// the app sends nothing rather than send it in clear.
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/;

export const isLocal = (address: string | null) => address !== null && LOCAL.test(address);

export function addressOf(fromBuild: unknown, fallback: string): string | null {
  if (typeof fromBuild !== "string" || fromBuild === "") return fallback;
  const address = fromBuild.replace(/\/+$/, "");
  return address.startsWith("https://") || isLocal(address) ? address : null;
}
