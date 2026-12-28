// The three weights the app writes with, and no other, reach a phone (src/ui/fonts.ts; spec §33): the package's index
// brings its sixteen.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { FONTS } from "../src/ui/fonts.ts";
import { font } from "../src/ui/theme.ts";

test("each weight comes from its own file", () => {
  const written = readFileSync(join(__dirname, "../src/ui/fonts.ts"), "utf8");
  const from = [...written.matchAll(/from "([^"]+)"/gu)].map(([, path]) => path);
  expect(from).toHaveLength(3);
  for (const path of from) expect(path).toMatch(/^@expo-google-fonts\/source-sans-3\/\d{3}[A-Za-z]+$/u);
});

test("nothing in the app imports the package's index", () => {
  const files = ["app", "src"].flatMap((dir) =>
    readdirSync(join(__dirname, "..", dir), { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/u.test(file))
      .map((file) => join(__dirname, "..", dir, file)),
  );
  expect(files.length).toBeGreaterThan(200);
  expect(files.filter((file) => readFileSync(file, "utf8").includes('source-sans-3"'))).toEqual([]);
});

test("every weight the theme names is loaded, and no other", () => {
  expect(Object.keys(FONTS).sort()).toEqual([...new Set(Object.values(font))].sort());
});
