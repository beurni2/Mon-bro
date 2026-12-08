// What tools/lint/no-inline-copy.js (ADR-028) catches in React Native's components beyond the web's
// attributes: the props the app's components pass on to a screen reader or show (`hint`, and names
// ending in `Label` or `Hint`). The web lane's tests (apps/site/src/no-inline-copy.test.ts) cover
// the rest.
import { RuleTester } from "eslint";

import rule from "../../../tools/lint/no-inline-copy.js";

const tester = new RuleTester({
  languageOptions: { ecmaVersion: "latest", sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } } },
});

tester.run("no-inline-copy, React Native props", rule, {
  valid: [
    { code: `<Screen backLabel={tb("signin.back")} />` },
    { code: `<Button busyLabel={tb("signin.busy")} hint={tb("x.hint")} />` },
    { code: `<TextInput accessibilityLabelledBy={labelId} nativeID="phone-label" testID="signin-phone" />` },
    { code: `<Field progressLabel={(count) => tb("signin.codeDigits", { count })} />` },
  ],
  invalid: [
    { code: `<Screen backLabel="Retour" />`, errors: [{ messageId: "attribute", data: { name: "backLabel" } }] },
    { code: `<Button busyLabel={"Envoi"} />`, errors: [{ messageId: "attribute", data: { name: "busyLabel" } }] },
    { code: `<Field hint="Huit chiffres" />`, errors: [{ messageId: "attribute", data: { name: "hint" } }] },
    {
      code: `<Field countryLabel={\`Indicatif \${code}\`} />`,
      errors: [{ messageId: "attribute", data: { name: "countryLabel" } }],
    },
    { code: `<Tab tabHint="Ouvre" />`, errors: [{ messageId: "attribute", data: { name: "tabHint" } }] },
  ],
});
