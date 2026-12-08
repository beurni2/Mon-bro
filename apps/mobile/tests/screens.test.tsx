// Every Lab state renders from its fixtures, every control has a role and a name (T51), no
// placeholder is left unfilled, and B02 shows the number only by its last two digits once it's
// sent (T13).
import { render, screen, type RenderResult } from "@testing-library/react-native";
import type { TestInstance } from "test-renderer";

import { fixtures } from "../fixtures/lab.ts";
import { tb } from "../src/copy/index.ts";
import { REGISTRY, STATES } from "../src/lab/registry.tsx";
import { pairs } from "../src/ui/fields.ts";

function texts(node: TestInstance | null): string[] {
  if (!node) return [];
  const own = node.type === "Text" ? [node.children.filter((c) => typeof c === "string").join("")] : [];
  return [...own, ...node.children.flatMap((c) => (typeof c === "string" ? [] : texts(c)))];
}

function controls(node: TestInstance | null): TestInstance[] {
  if (!node) return [];
  const role = node.props.accessibilityRole as string | undefined;
  const own = role === "button" || role === "link" || role === "tab" ? [node] : [];
  return [...own, ...node.children.flatMap((c) => (typeof c === "string" ? [] : controls(c)))];
}

async function show(id: string): Promise<RenderResult> {
  const draw = REGISTRY[id];
  if (!draw) throw new Error(`no state ${id}`);
  return render(<>{draw()}</>);
}

describe.each(STATES.map((s) => s.id))("%s", (id) => {
  test("renders its copy, with every placeholder filled", async () => {
    const { root } = await show(id);
    const all = texts(root);
    expect(all.length).toBeGreaterThan(0);
    for (const text of all) expect(text).not.toMatch(/[{}]/);
  });

  test("names every control for a screen reader", async () => {
    const { root } = await show(id);
    for (const control of controls(root)) {
      const label = control.props.accessibilityLabel as string | undefined;
      const name = label ?? texts(control).join(" ").trim();
      expect(name).not.toBe("");
    }
  });
});

describe("B02", () => {
  test("the code screens show the number by its last two digits only", async () => {
    for (const id of ["B02-code", "B02-code-invalide", "B02-renvoi-en-attente", "B02-verification-interrompue"]) {
      const { root, unmount } = await show(id);
      const all = texts(root).join("\n");
      expect(all).toContain(fixtures.phoneSuffix);
      expect(all).not.toContain(pairs(fixtures.phone));
      expect(all).not.toContain(fixtures.phone);
      await unmount();
    }
  });

  test("the resend waits with the server's countdown, as a disabled button", async () => {
    await show("B02-renvoi-en-attente");
    const resend = screen.getByTestId("signin-resend");
    expect(resend.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText(tb("signin.resendIn", { time: "00:42" }))).toBeTruthy();
  });

  test("a wrong code says so in one message", async () => {
    await show("B02-code-invalide");
    expect(screen.getByText(tb("signin.codeInvalid"))).toBeTruthy();
  });
});

describe("Moi", () => {
  test("signed in, the number shows by its last two digits, with the way into Espace Pro", async () => {
    await show("B29-moi");
    expect(screen.getByText(tb("me.numberValue", { suffix: fixtures.phoneSuffix }))).toBeTruthy();
    expect(screen.getByTestId("me-pro")).toBeTruthy();
  });

  test("a guest is offered to sign in, and no Espace Pro", async () => {
    await show("B29-moi-invite");
    expect(screen.getByTestId("me-sign-in")).toBeTruthy();
    expect(screen.queryByTestId("me-pro")).toBeNull();
  });
});
