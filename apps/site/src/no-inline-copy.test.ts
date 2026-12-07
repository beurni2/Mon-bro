// tools/lint/no-inline-copy.js, the ESLint rule that keeps copy out of the apps' components
// (ADR-028). It runs here, in the web lane's unit tests, which ci's `unit` step runs.
import { RuleTester } from "eslint";
import { describe, it } from "vitest";

import rule from "../../../tools/lint/no-inline-copy.js";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { ecmaVersion: "latest", sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } } },
});

tester.run("no-inline-copy", rule, {
  valid: [
    { code: `<p>{t("home.tagline")}</p>` },
    { code: `<span>{\`, \${t("nav.later")}\`}</span>` },
    { code: `<p> · </p>` },
    { code: `<p>{count}</p>` },
    { code: `<img alt={t("app.brand")} src="/Mon_Bro_Wordmark_Forest.svg" />` },
    { code: `<a href="/conditions" className="home-link">{t("footer.terms")}</a>` },
    { code: `<input type="tel" inputMode="numeric" autoComplete="tel-national" />` },
    { code: `<LegalPage titleKey="legal.terms.title" />` },
    { code: `<p aria-label={label} />` },
  ],
  invalid: [
    { code: `<p>Bonjour</p>`, errors: [{ messageId: "text" }] },
    { code: `<p>{"Bonjour"}</p>`, errors: [{ messageId: "text" }] },
    { code: `<p>{\`Il reste \${n} essais\`}</p>`, errors: [{ messageId: "text" }] },
    { code: `<>Accès refusé</>`, errors: [{ messageId: "text" }] },
    { code: `<img alt="Mon Bro" src="/x.svg" />`, errors: [{ messageId: "attribute", data: { name: "alt" } }] },
    { code: `<input placeholder={"Numéro"} />`, errors: [{ messageId: "attribute", data: { name: "placeholder" } }] },
    { code: `<nav aria-label="Navigation" />`, errors: [{ messageId: "attribute", data: { name: "aria-label" } }] },
    { code: `<Field label={\`Code \${n}\`} />`, errors: [{ messageId: "attribute", data: { name: "label" } }] },
    { code: `<p title="Été">x</p>`, errors: [{ messageId: "attribute" }, { messageId: "text" }] },
    {
      code: `<Pressable accessibilityLabel="Fermer" accessibilityHint={"Ferme la fiche"} />`,
      errors: [
        { messageId: "attribute", data: { name: "accessibilityLabel" } },
        { messageId: "attribute", data: { name: "accessibilityHint" } },
      ],
    },
  ],
});
