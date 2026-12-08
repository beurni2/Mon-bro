// metro.config.js (docs/TECH-DESIGN.md section 2): which builds keep the Lab, the same as the app's
// own LAB_ENABLED; what Metro is told to leave out, the same as the release check reads; and the
// block patterns, on either separator. Metro reads the file with Node's require, so the tests do too.
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const app = join(__dirname, "..");
const config = join(app, "metro.config.js");
const check = join(app, "scripts/release-check.mts");

/** The config loaded under `env`, and `expression` evaluated with it as `c`. */
function withConfig(env: Record<string, string>, expression: string): unknown {
  const code = `const c = require(${JSON.stringify(config)}); process.stdout.write(JSON.stringify(${expression}));`;
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("EXPO_PUBLIC_MONBRO_")),
  );
  const out = execFileSync(process.execPath, ["-e", code], {
    cwd: app,
    encoding: "utf8",
    env: { ...clean, ...env } as NodeJS.ProcessEnv,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(out);
}

const blocked = (env: Record<string, string>) =>
  withConfig(env, "[].concat(c.resolver.blockList ?? []).map((pattern) => pattern.source)") as string[];

const BUILDS: [Record<string, string>, boolean][] = [
  [{}, true],
  [{ EXPO_PUBLIC_MONBRO_ENV: "dev" }, true],
  [{ EXPO_PUBLIC_MONBRO_API_URL: "https://monbro-api-dev.fly.dev/" }, true],
  [{ EXPO_PUBLIC_MONBRO_API_URL: "http://127.0.0.1:4010" }, true],
  [{ EXPO_PUBLIC_MONBRO_API_URL: "http://10.0.2.2:4010" }, true],
  [{ EXPO_PUBLIC_MONBRO_ENV: "prod" }, false],
  [{ EXPO_PUBLIC_MONBRO_ENV: "prod", EXPO_PUBLIC_MONBRO_API_URL: "http://127.0.0.1:4010" }, false],
  [{ EXPO_PUBLIC_MONBRO_API_URL: "https://api.monbro.example" }, false],
  [{ EXPO_PUBLIC_MONBRO_API_URL: "http://monbro-api-dev.fly.dev" }, false],
];

describe("which builds keep the Lab", () => {
  test.each(BUILDS)("%j keeps it: %s, as the app's LAB_ENABLED decides", (env, keeps) => {
    expect(withConfig({}, `c.keepsLab(${JSON.stringify(env)})`)).toBe(keeps);
    jest.isolateModules(() => {
      const saved = { ...process.env };
      Object.assign(process.env, { EXPO_PUBLIC_MONBRO_ENV: "", EXPO_PUBLIC_MONBRO_API_URL: "", ...env });
      try {
        const { LAB_ENABLED } = jest.requireActual<{ LAB_ENABLED: boolean }>("../src/lab/registry.tsx");
        expect(LAB_ENABLED).toBe(keeps);
      } finally {
        process.env = saved;
      }
    });
  });

  test("a value other than dev or prod stops the build, so a misspelt prod can't keep the Lab", () => {
    for (const mode of ["production", "PROD", "staging"])
      expect(() => withConfig({ EXPO_PUBLIC_MONBRO_ENV: mode }, "true")).toThrow(/EXPO_PUBLIC_MONBRO_ENV is/);
  });

  test("dev's address is the app's", () => {
    const { DEV_API_URL } = jest.requireActual<{ DEV_API_URL: string }>("../src/session/api.ts");
    expect(withConfig({}, "c.DEV_API_URL")).toBe(DEV_API_URL);
  });
});

describe("what Metro is told to leave out", () => {
  test("nothing more than Expo's own in a build that keeps the Lab; the Lab's paths besides in one that doesn't", () => {
    const expo = blocked({});
    expect(expo.length).toBeGreaterThan(0);
    const prod = blocked({ EXPO_PUBLIC_MONBRO_ENV: "prod" });
    expect(prod.slice(0, expo.length)).toEqual(expo);
    expect(prod).toHaveLength(expo.length + 4);
  });

  test("the same paths the release check looks for", () => {
    const code = `import { LAB_PATHS } from ${JSON.stringify(check)}; process.stdout.write(JSON.stringify(LAB_PATHS));`;
    const checked = JSON.parse(
      execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }),
    ) as unknown;
    expect(withConfig({}, "c.LAB_PATHS")).toEqual(checked);
  });

  test("the patterns take each folder's files on either separator, the one file, and nothing beside them", () => {
    const matches = (root: string, files: string[]) =>
      withConfig(
        {},
        `files.map((f) => c.labPatterns(${JSON.stringify(root)}).some((p) => p.test(f)))`.replace(
          "files",
          JSON.stringify(files),
        ),
      );
    expect(
      matches("/w/apps/mobile", [
        "/w/apps/mobile/app/lab/index.tsx",
        "/w/apps/mobile/app/lab/[state].tsx",
        "/w/apps/mobile/app/lab",
        "/w/apps/mobile/src/lab/registry.tsx",
        "/w/apps/mobile/fixtures/lab.ts",
        "/w/apps/mobile/strings/shared.lab.json",
        "/w/apps/mobile/app/lab\\index.tsx",
      ]),
    ).toEqual([true, true, true, true, true, true, true]);
    expect(
      matches("/w/apps/mobile", [
        "/w/apps/mobile/app/labs.tsx",
        "/w/apps/mobile/app/(acheteur)/lab.tsx",
        "/w/apps/mobile/fixtures-other/x.ts",
        "/w/apps/mobile/strings/shared.json",
        "/w/apps/mobile/strings/shared.lab.json.bak",
        "/x/w/apps/mobile/app/lab/index.tsx",
        "/w/apps/mobileXapp/lab/index.tsx",
      ]),
    ).toEqual([false, false, false, false, false, false, false]);
  });
});
