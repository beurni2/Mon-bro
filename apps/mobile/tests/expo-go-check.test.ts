// The Expo Go check (scripts/expo-go-check.mts; T61; docs/TECH-DESIGN.md section 4) on small made-up
// apps, and on the app itself: expo-go.json's packages, what reaches native code from the app's
// dependencies or its bundle, the config plugins, and native projects.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(__dirname, "../scripts/expo-go-check.mts");

function call(name: string, ...args: unknown[]): unknown {
  const code = `import { ${name} } from ${JSON.stringify(script)};
process.stdout.write(JSON.stringify(${name}(...${JSON.stringify(args)})));`;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(out);
}

const checkOf = (app: string, tracked: string[] = [], bundled: string[] = []) =>
  call("check", app, tracked, bundled) as string[];

let root: string;

function pkg(dir: string, manifest: object, files: string[] = []) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
  for (const file of files) mkdirSync(join(dir, file), { recursive: true });
}

/** An app on SDK 58: its dependencies, expo-go.json's list, and app.json's plugins. */
function app(deps: Record<string, string>, listed: string[], plugins: unknown[] = ["expo-router"]) {
  pkg(root, { name: "app", dependencies: { expo: "~58.1.1", ...deps } });
  writeFileSync(join(root, "app.json"), JSON.stringify({ expo: { plugins } }));
  writeFileSync(
    join(root, "expo-go.json"),
    JSON.stringify({ sdk: 58, packages: Object.fromEntries(listed.map((name) => [name, "why"])) }),
  );
  pkg(join(root, "node_modules/expo"), { name: "expo", version: "58.1.1" }, ["android"]);
  writeFileSync(
    join(root, "node_modules/expo/bundledNativeModules.json"),
    JSON.stringify({
      "expo-router": "~58.0.34",
      "react-native-svg": "15.16.0",
      "expo-dev-client": "~58.0.1",
      "expo-build-properties": "~58.0.1",
      "react-native-keyboard-controller": "1.20.0",
      "expo-maps": "~58.0.11",
    }),
  );
}

const router = () => {
  pkg(join(root, "node_modules/expo-router"), { name: "expo-router", version: "58.0.40" }, ["android", "ios"]);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "expo-go-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

test("passes an app made of listed Expo Go modules and plain JavaScript", () => {
  app({ "expo-router": "~58.0.34", "plain-js": "1.0.0" }, ["expo-router"]);
  router();
  pkg(join(root, "node_modules/plain-js"), { name: "plain-js", version: "1.0.0" });
  expect(checkOf(root)).toEqual([]);
});

test("fails a package with native code that isn't listed, even behind a JavaScript one", () => {
  app({ "plain-js": "1.0.0" }, [], []);
  pkg(join(root, "node_modules/plain-js"), {
    name: "plain-js",
    version: "1.0.0",
    dependencies: { "native-thing": "1" },
  });
  pkg(join(root, "node_modules/native-thing"), { name: "native-thing", version: "1.0.0" }, ["ios"]);
  expect(checkOf(root)).toEqual(["native-thing (from plain-js) has native code and isn't in expo-go.json"]);
});

test("fails a direct dependency with native code that isn't listed, even one Expo versions", () => {
  app({ "react-native-svg": "15.16.0" }, [], []);
  pkg(join(root, "node_modules/react-native-svg"), { name: "react-native-svg", version: "15.16.0" }, ["android"]);
  expect(checkOf(root)).toEqual(["react-native-svg (from the app) has native code and isn't in expo-go.json"]);
});

test("fails packages Expo versions but Expo Go can't run", () => {
  app(
    { "expo-dev-client": "~58.0.1", "expo-build-properties": "~58.0.1", "expo-maps": "~58.0.11" },
    ["expo-dev-client", "expo-build-properties", "expo-maps"],
    [],
  );
  pkg(join(root, "node_modules/expo-maps"), { name: "expo-maps", version: "58.0.11" }, ["ios"]);
  pkg(join(root, "node_modules/expo-dev-client"), { name: "expo-dev-client", version: "58.0.2" }, ["android"]);
  pkg(join(root, "node_modules/expo-build-properties"), { name: "expo-build-properties", version: "58.0.2" });
  expect(checkOf(root)).toEqual([
    "expo-go.json lists expo-dev-client, which Expo Go can't run: it makes a development build, not an Expo Go app",
    "expo-go.json lists expo-build-properties, which Expo Go can't run: its config plugin changes the native build files",
    "expo-go.json lists expo-maps, which Expo Go can't run: Expo's docs: not available in Expo Go, development builds only",
  ]);
});

test("fails a listed package Expo doesn't version for the SDK, and one the app doesn't depend on", () => {
  app({ "native-thing": "1.0.0" }, ["native-thing", "expo-router"], []);
  pkg(join(root, "node_modules/native-thing"), { name: "native-thing", version: "1.0.0" }, ["ios"]);
  router();
  expect(checkOf(root)).toEqual([
    "expo-go.json lists native-thing, which Expo doesn't version for SDK 58",
    "expo-go.json lists expo-router, which the app doesn't depend on",
  ]);
});

test("fails a listed package at another version than the SDK's", () => {
  app({ "react-native-svg": "15.17.0" }, ["react-native-svg"], []);
  pkg(join(root, "node_modules/react-native-svg"), { name: "react-native-svg", version: "15.17.0" }, ["android"]);
  expect(checkOf(root)).toEqual(["react-native-svg is 15.17.0; SDK 58 has 15.16.0"]);
});

test("fails a package in the bundle with native code that nothing listed brings (a peer, say)", () => {
  app({ "expo-router": "~58.0.34" }, ["expo-router"]);
  router();
  pkg(join(root, "node_modules/peer-native"), { name: "peer-native", version: "1.0.0" }, ["android"]);
  pkg(join(root, "node_modules/plain-js"), { name: "plain-js", version: "1.0.0" });
  const bundled = [
    realpathSync(join(root, "node_modules/peer-native")),
    realpathSync(join(root, "node_modules/plain-js")),
  ];
  expect(checkOf(root, [], bundled)).toEqual([
    "peer-native is in the bundle with native code, and neither expo-go.json nor its packages bring it",
  ]);
});

test("a package in the bundle that a listed package brings passes", () => {
  app({ "expo-router": "~58.0.34" }, ["expo-router"]);
  pkg(
    join(root, "node_modules/expo-router"),
    { name: "expo-router", version: "58.0.40", dependencies: { "screens-native": "1" } },
    ["android"],
  );
  pkg(join(root, "node_modules/screens-native"), { name: "screens-native", version: "1.0.0" }, ["ios"]);
  expect(checkOf(root, [], [realpathSync(join(root, "node_modules/screens-native"))])).toEqual([]);
});

test("fails another SDK", () => {
  app({}, [], []);
  pkg(join(root, "node_modules/expo"), { name: "expo", version: "59.0.1" }, ["android"]);
  writeFileSync(join(root, "node_modules/expo/bundledNativeModules.json"), "{}");
  expect(checkOf(root)).toEqual(["expo is 59.0.1, not the SDK expo-go.json pins (58)"]);
});

test("fails a local config plugin, an unlisted package's plugin, and native projects kept", () => {
  app({ "expo-router": "~58.0.34" }, ["expo-router"], ["./plugins/withThing.js", ["other-plugin", {}], "expo-router"]);
  router();
  expect(checkOf(root, ["android/build.gradle", "app/index.tsx"])).toEqual([
    'app.json\'s plugin "./plugins/withThing.js" is a local config plugin',
    "app.json's plugin other-plugin isn't a package expo-go.json lists",
    "android/build.gradle: native projects are made by prebuild, not kept",
  ]);
});

test("reads a Metro source map's paths as packages, from the workspace root or absolute", () => {
  pkg(join(root, "node_modules/.pnpm/x@1/node_modules/@scope/thing"), { name: "@scope/thing", version: "1.0.0" });
  pkg(join(root, "node_modules/plain-js"), { name: "plain-js", version: "1.0.0" });
  const dirs = call(
    "packageDirs",
    [
      "/node_modules/.pnpm/x@1/node_modules/@scope/thing/build/index.js",
      `${root}/node_modules/plain-js/index.js`,
      "/apps/mobile/app/index.tsx",
    ],
    root,
  ) as string[];
  expect(dirs.sort()).toEqual(
    [
      realpathSync(join(root, "node_modules/.pnpm/x@1/node_modules/@scope/thing")),
      realpathSync(join(root, "node_modules/plain-js")),
    ].sort(),
  );
  expect(() => call("packageDirs", ["/node_modules/missing/index.js"], root)).toThrow();
});

test("reads Expo's ranges as Expo writes them", () => {
  const satisfies = (version: string, range: string) => call("satisfies", version, range) as boolean;
  expect(satisfies("58.0.40", "~58.0.34")).toBe(true);
  expect(satisfies("58.0.33", "~58.0.34")).toBe(false);
  expect(satisfies("58.1.0", "~58.0.34")).toBe(false);
  expect(satisfies("15.16.0", "15.16.0")).toBe(true);
  expect(satisfies("15.16.1", "15.16.0")).toBe(false);
  expect(satisfies("2.3.0", "^2.2.0")).toBe(true);
  expect(satisfies("3.0.0", "^2.2.0")).toBe(false);
  expect(satisfies("0.3.1", "^0.3.0")).toBe(true);
  expect(satisfies("0.4.0", "^0.3.0")).toBe(false);
  expect(satisfies("58.0.40-canary.1", "~58.0.34")).toBe(false);
});

test("the app passes", () => {
  expect(checkOf(join(__dirname, ".."))).toEqual([]);
});
