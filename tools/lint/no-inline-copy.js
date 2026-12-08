// ESLint rule `monbro/no-inline-copy` (ADR-028): no copy written straight into a component. Every
// word a screen shows comes from a string file (strings/<audience>.json), through the app's t(), so
// the copy lint reads it (T47, T48). It reports:
// - JSX text holding a letter: <p>Bonjour</p>;
// - a string or template holding a letter as a JSX child: <p>{"Bonjour"}</p>, <p>{`Bonjour ${x}`}</p>;
// - a string holding a letter in an attribute a person reads or hears, on an element or a component:
//   alt, title, placeholder, label, aria-label, aria-description, aria-roledescription,
//   aria-valuetext, aria-placeholder, and React Native's accessibilityLabel and accessibilityHint;
// - the same in a component's prop named `hint` or ending in `Label` or `Hint` (backLabel,
//   busyLabel, countryLabel…), which the app's components pass on to a screen reader or show
//   (added by the app lane, slice 9; tested in apps/mobile/tests/no-inline-copy.test.ts).
// Punctuation and spaces between translated pieces (", ", " · ") hold no letter and pass.
// Written by the web lane (slice 9). eslint.config.js applies it to every apps/**/*.tsx, so it
// already covers apps/mobile when the app lane's components arrive; the app lane adds what React
// Native needs beyond this. Like the copy lint, it only gets stronger (T58).

const LETTER = /\p{L}/u;

const READ_ATTRIBUTES = new Set([
  "alt",
  "title",
  "placeholder",
  "label",
  "aria-label",
  "aria-description",
  "aria-roledescription",
  "aria-valuetext",
  "aria-placeholder",
  "accessibilityLabel",
  "accessibilityHint",
]);

/** Props a component passes on as words: `hint`, and any name ending in `Label` or `Hint`. */
const READ_SUFFIX = /^hint$|[a-z](Label|Hint)$/;

/** True when a literal or a template's fixed parts hold a letter. */
function holdsCopy(node) {
  if (!node) return false;
  if (node.type === "Literal") return typeof node.value === "string" && LETTER.test(node.value);
  if (node.type === "TemplateLiteral") return node.quasis.some((q) => LETTER.test(q.value.cooked ?? q.value.raw));
  return false;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Forbid copy written straight into components: it belongs in strings/<audience>.json (ADR-028).",
    },
    schema: [],
    messages: {
      text: "Copy in a component: put it in strings/<audience>.json and show it with t() (ADR-028).",
      attribute: "Copy in the `{{name}}` attribute: put it in strings/<audience>.json and use t() (ADR-028).",
    },
  },
  create(context) {
    return {
      JSXText(node) {
        if (LETTER.test(node.value)) context.report({ node, messageId: "text" });
      },
      JSXExpressionContainer(node) {
        const parent = node.parent;
        const isChild = parent && (parent.type === "JSXElement" || parent.type === "JSXFragment");
        if (isChild && holdsCopy(node.expression)) context.report({ node, messageId: "text" });
      },
      JSXAttribute(node) {
        const name =
          node.name.type === "JSXIdentifier" ? node.name.name : `${node.name.namespace.name}:${node.name.name.name}`;
        if (!(READ_ATTRIBUTES.has(name) || READ_SUFFIX.test(name)) || !node.value) return;
        const value = node.value.type === "JSXExpressionContainer" ? node.value.expression : node.value;
        if (holdsCopy(value)) context.report({ node, messageId: "attribute", data: { name } });
      },
    };
  },
};

export default rule;
