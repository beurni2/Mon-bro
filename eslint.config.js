// ESLint for the TypeScript workspace: typed linting, strict (ADR-029). Taken unchanged but for this
// comment from Tadayo's eslint.config.js (beurni2/tadayo at 9e4fda0, ADR-018).
import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

import noInlineCopy from "./tools/lint/no-inline-copy.js";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/",
      "**/dist/",
      "**/.next/",
      "**/next-env.d.ts",
      "**/test-results/",
      "apps/*/screens/",
      "design/",
      "docs/",
      "tools/ci/",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  { files: ["**/*.js"], ...tseslint.configs.disableTypeChecked },
  // The web apps' framework settings (ADR-029): Next's own rules, with its Core Web Vitals set, and
  // React's rules of hooks, over apps/site and apps/studio.
  {
    files: ["apps/site/**/*.{ts,tsx}", "apps/studio/**/*.{ts,tsx}"],
    plugins: { "@next/next": nextPlugin, "react-hooks": reactHooks },
    settings: { next: { rootDir: ["apps/site/", "apps/studio/"] } },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      ...reactHooks.configs.flat["recommended-latest"].rules,
    },
  },
  // React's rules of hooks over the Expo app too (apps/mobile, Stage 0 slice 9).
  {
    files: ["apps/mobile/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.flat["recommended-latest"].rules,
  },
  // The Expo app's Metro config (apps/mobile/metro.config.js, Stage 0 slice 10), which Metro loads
  // with Node's require, as Expo's documentation writes it: CommonJS, with Node's globals.
  {
    files: ["apps/mobile/metro.config.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { require: "readonly", module: "writable", process: "readonly", __dirname: "readonly" },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // @monbro/domain's time and money read no clock: `now` is always the server's, passed in (T1;
  // SP3, docs/spikes/SP3.md). Their tests may.
  {
    files: ["packages/domain/src/time/**/*.ts", "packages/domain/src/money/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        ...[
          ["Date", "now"],
          ["performance", "now"],
          ["process", "hrtime"],
        ].map(([object, property]) => ({
          object,
          property,
          message: "Take now as an argument, the server's time (T1).",
        })),
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date']", message: "Take now as an argument, the server's time (T1)." },
        { selector: "CallExpression[callee.name='Date']", message: "Take now as an argument, the server's time (T1)." },
      ],
    },
  },
  // Real time without dev's offset is for the authenticator's codes only (ADR-039): everything else
  // in the API takes the server's time, `sample` (T1, T5). The time module and the tests may.
  {
    files: ["services/api/src/**/*.ts"],
    ignores: ["**/*.test.ts", "services/api/src/time/**", "services/api/src/auth/second-factor.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[property.name='wall']",
          message: "Only the second factor reads real time (ADR-039); take the server's time, clock.sample (T1).",
        },
      ],
    },
  },
  // No copy written straight into the apps' components (ADR-028; tools/lint/no-inline-copy.js).
  {
    files: ["apps/**/*.tsx"],
    plugins: { monbro: { rules: { "no-inline-copy": noInlineCopy } } },
    rules: { "monbro/no-inline-copy": "error" },
  },
);
