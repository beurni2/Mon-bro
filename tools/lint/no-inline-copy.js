// ESLint rule `monbro/no-inline-copy` (ADR-028): no copy written straight into a component. Every
// word a screen shows comes from a string file (strings/<audience>.json), through the app's t(), so
// the copy lint reads it (T47, T48). It reports:
// - JSX text holding a letter: <p>Bonjour</p>;
// - a string or template holding a letter as a JSX child: <p>{"Bonjour"}</p>, <p>{`Bonjour ${x}`}</p>;
// - a string holding a letter in an attribute a person reads or hears, on an element or a component:
//   alt, title, placeholder, label, aria-label, aria-description, aria-roledescription,
//   aria-valuetext, aria-placeholder.
// Punctuation and spaces between translated pieces (", ", " · ") hold no letter and pass.
// Written by the web lane for apps/site and apps/studio (slice 9); the app lane applies it to
// apps/mobile as it is. Like the copy lint, it only gets stronger (T58).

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
]);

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
        if (!READ_ATTRIBUTES.has(name) || !node.value) return;
        const value = node.value.type === "JSXExpressionContainer" ? node.value.expression : node.value;
        if (holdsCopy(value)) context.report({ node, messageId: "attribute", data: { name } });
      },
    };
  },
};

export default rule;
