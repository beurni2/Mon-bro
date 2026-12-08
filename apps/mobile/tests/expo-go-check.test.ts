// The Expo Go check (scripts/expo-go-check.mts; T61) on small made-up apps, and on the app itself.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(__dirname, "../scripts/expo-go-check.mts");

function checkOf(app: string, tracked: string[] = []): string[] {
  const code = `import { check } from ${JSON.stringify(script)};
process.stdout.write(JSON.stringify(check(${JSON.stringify(app)}, ${JSON.stringify(tracked)})));`;
  return JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }),
  ) as string[];
}

function satisfiesOf(version: string, range: string): boolean {
  const code = `import { satisfies } from ${JSON.stringify(script)};
process.stdout.write(JSON.stringify(satisfies(${JSON.stringify(version)}, ${JSON.stringify(range)})));`;
  return JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }),
  ) as boolean;
}

let root: string;

function pkg(dir: string, manifest: object, files: string[] = []) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
  for (const file of files) mkdirSync(join(dir, file), { recursive: true });
}

function app(deps: Record<string, string>, plugins: unknown[] = ["expo-router"]) {
  pkg(root, { name: "app", dependencies: deps });
  writeFileSync(join(root, "app.json"), JSON.stringify({ expo: { plugins } }));
  pkg(join(root, "node_modules/expo"), { name: "expo", version: "58.1.1" }, ["android"]);
  writeFileSync(
    join(root, "node_modules/expo/bundledNativeModules.json"),
    JSON.stringify({ "expo-router": "~58.0.34", "react-native-svg": "15.16.0" }),
  );
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "expo-go-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

test("passes an app made of Expo Go's modules and plain JavaScript", () => {
  app({ expo: "~58.1.1", "expo-router": "~58.0.34", "plain-js": "1.0.0" });
  pkg(join(root, "node_modules/expo-router"), { name: "expo-router", version: "58.0.40" }, ["android", "ios"]);
  pkg(join(root, "node_modules/plain-js"), { name: "plain-js", version: "1.0.0" });
  expect(checkOf(root)).toEqual([]);
});

test("fails a module with native code that Expo Go doesn't hold, even behind a JavaScript one", () => {
  app({ expo: "~58.1.1", "plain-js": "1.0.0" });
  pkg(join(root, "node_modules/plain-js"), {
    name: "plain-js",
    version: "1.0.0",
    dependencies: { "native-thing": "1" },
  });
  pkg(join(root, "node_modules/native-thing"), { name: "native-thing", version: "1.0.0" }, ["ios"]);
  expect(checkOf(root)).toEqual(["native-thing (from plain-js) has native code that Expo Go doesn't hold"]);
});

test("fails one of Expo Go's modules at another version", () => {
  app({ expo: "~58.1.1", "react-native-svg": "15.17.0" });
  pkg(join(root, "node_modules/react-native-svg"), { name: "react-native-svg", version: "15.17.0" }, ["android"]);
  expect(checkOf(root)).toEqual(["react-native-svg is 15.17.0; Expo Go's SDK 58 has 15.16.0"]);
});

test("fails another SDK", () => {
  app({ expo: "~59.0.0" }, []);
  pkg(join(root, "node_modules/expo"), { name: "expo", version: "59.0.1" }, ["android"]);
  writeFileSync(join(root, "node_modules/expo/bundledNativeModules.json"), "{}");
  expect(checkOf(root)).toEqual(["expo is 59.0.1, not SDK 58 (the founder's Expo Go)"]);
});

test("fails a local config plugin, a plugin of a module Expo Go lacks, and native projects kept", () => {
  app({ expo: "~58.1.1" }, ["./plugins/withThing.js", ["other-plugin", {}], "expo-router"]);
  expect(checkOf(root, ["android/build.gradle", "app/index.tsx"])).toEqual([
    'app.json\'s plugin "./plugins/withThing.js" is a local config plugin',
    "app.json's plugin other-plugin isn't one of Expo Go's modules",
    "android/build.gradle: native projects are made by prebuild, not kept",
  ]);
});

test("reads Expo's ranges as Expo writes them", () => {
  expect(satisfiesOf("58.0.40", "~58.0.34")).toBe(true);
  expect(satisfiesOf("58.0.33", "~58.0.34")).toBe(false);
  expect(satisfiesOf("58.1.0", "~58.0.34")).toBe(false);
  expect(satisfiesOf("15.16.0", "15.16.0")).toBe(true);
  expect(satisfiesOf("15.16.1", "15.16.0")).toBe(false);
  expect(satisfiesOf("2.3.0", "^2.2.0")).toBe(true);
  expect(satisfiesOf("3.0.0", "^2.2.0")).toBe(false);
  expect(satisfiesOf("58.0.40-canary.1", "~58.0.34")).toBe(false);
});

test("the app passes", () => {
  expect(checkOf(join(__dirname, ".."))).toEqual([]);
});
