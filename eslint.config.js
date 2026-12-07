// ESLint for the TypeScript workspace: typed linting, strict (ADR-029). Taken unchanged but for this
// comment from Tadayo's eslint.config.js (beurni2/tadayo at 9e4fda0, ADR-018).
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/", "**/dist/", "design/", "docs/", "tools/ci/"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  { files: ["**/*.js"], ...tseslint.configs.disableTypeChecked },
);
