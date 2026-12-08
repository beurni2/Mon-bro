// Metro's settings: Expo's defaults, and a production build without the Lab (docs/TECH-DESIGN.md
// section 2: "present only in builds that point at `dev` or at the mock. … Production builds leave
// it out, and `app-release` checks that"). A build that doesn't keep the Lab (`keepsLab`) leaves
// its route, its registry, its words and the fixtures out of the files Metro sees, so Expo Router
// has no `lab` route to list and nothing can bundle them: a file that still imports one fails the
// build instead of shipping it. `scripts/release-check.mts` proves it on the bundle, and
// tests/metro-config.test.ts tests this file.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

/** What a build without the Lab leaves out, from the app's folder. scripts/release-check.mts's
 * LAB_PATHS names the same (tests/metro-config.test.ts). */
const LAB_PATHS = ["app/lab/", "src/lab/", "fixtures/", "strings/shared.lab.json"];

// `dev`'s API and a mock on this machine, as src/session/api.ts (DEV_API_URL) and
// src/session/address.ts (isLocal) name them (tests/metro-config.test.ts).
const DEV_API_URL = "https://monbro-api-dev.fly.dev";
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/;

/** Whether a build keeps the Lab, as src/lab/registry.tsx's LAB_ENABLED decides at run time: only
 * one that points at `dev`'s API or a local mock and isn't marked `prod`. A value of
 * EXPO_PUBLIC_MONBRO_ENV other than `dev` or `prod` stops the build, so a misspelt `prod` can't
 * keep the Lab. */
function keepsLab(env) {
  const mode = env.EXPO_PUBLIC_MONBRO_ENV ?? "";
  if (!["", "dev", "prod"].includes(mode))
    throw new Error(`EXPO_PUBLIC_MONBRO_ENV is ${JSON.stringify(mode)}: set dev or prod, or leave it unset`);
  if (mode === "prod") return false;
  const api = (env.EXPO_PUBLIC_MONBRO_API_URL ?? "").replace(/\/+$/, "");
  return api === "" || api === DEV_API_URL || LOCAL.test(api);
}

/** LAB_PATHS as Metro block patterns for the app at `root`: a folder and everything in it, or the
 * one file, whichever separator the path uses. */
function labPatterns(root) {
  return LAB_PATHS.map((relative) => {
    const absolute = path
      .join(root, relative)
      .replace(/[\\/]+$/, "")
      .replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    return new RegExp(relative.endsWith("/") ? `^${absolute}(?:[\\\\/].*)?$` : `^${absolute}$`);
  });
}

const config = getDefaultConfig(__dirname);
if (!keepsLab(process.env)) {
  const existing = config.resolver.blockList;
  const list = existing === undefined ? [] : Array.isArray(existing) ? existing : [existing];
  config.resolver.blockList = [...list, ...labPatterns(__dirname)];
}

module.exports = config;
// For the tests, unseen by Metro, which reads only the config's own keys.
Object.defineProperties(module.exports, {
  LAB_PATHS: { value: LAB_PATHS },
  DEV_API_URL: { value: DEV_API_URL },
  keepsLab: { value: keepsLab },
  labPatterns: { value: labPatterns },
});
