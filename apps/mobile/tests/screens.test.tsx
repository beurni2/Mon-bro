// Every Lab state renders from its fixtures, every control has a role and a name (T51), no
// placeholder is left unfilled, and B02 shows the number only by its last two digits once it's
// sent (T13).
import { fireEvent, render, screen, type RenderResult } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import type { TestInstance } from "test-renderer";

import { fixtures } from "../fixtures/lab.ts";
import { tb } from "../src/copy/index.ts";
import { REGISTRY, STATES } from "../src/lab/registry.tsx";
import { SignInCode, type SignInCodeProps } from "../src/screens/SignInCode.tsx";
import { SignInNumber, type SignInNumberProps } from "../src/screens/SignInNumber.tsx";
import { pairs } from "../src/ui/fields.ts";
import { fitScale, TabBarView } from "../src/ui/TabBar.tsx";
import { buyerTabs } from "../src/nav/tabs.ts";

const noop = () => undefined;
const code = (props: Partial<SignInCodeProps>) => (
  <SignInCode
    suffix={fixtures.phoneSuffix}
    code=""
    busy={false}
    error={null}
    waitLeft={0}
    resending={false}
    resendIn={0}
    resumed={false}
    onCode={noop}
    onSubmit={noop}
    onResend={noop}
    onChangeNumber={noop}
    onHelp={noop}
    autoFocus={false}
    {...props}
  />
);
const number = (props: Partial<SignInNumberProps>) => (
  <SignInNumber
    phone={fixtures.phone}
    busy={false}
    error={null}
    waitLeft={0}
    onPhone={noop}
    onSubmit={noop}
    onBack={noop}
    onLost={noop}
    onTerms={noop}
    onPrivacy={noop}
    {...props}
  />
);

function texts(node: TestInstance | null): string[] {
  if (!node) return [];
  const own = node.type === "Text" ? [node.children.filter((c) => typeof c === "string").join("")] : [];
  return [...own, ...node.children.flatMap((c) => (typeof c === "string" ? [] : texts(c)))];
}

function controls(node: TestInstance | null): TestInstance[] {
  if (!node) return [];
  const role = node.props.accessibilityRole as string | undefined;
  const own = role === "button" || role === "link" || role === "tab" || node.type === "TextInput" ? [node] : [];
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

  test("names every control for a screen reader: buttons, links, tabs and fields", async () => {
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

  test("a wrong code says so in one message, on the field", async () => {
    await show("B02-code-invalide");
    expect(screen.getByText(tb("signin.codeInvalid"))).toBeTruthy();
    expect(screen.queryByTestId("signin-failure")).toBeNull();
    expect(screen.getByTestId("signin-code").props.accessibilityHint).toBe(tb("signin.codeInvalid"));
  });

  test("a rate limit shows the server's wait apart from the field, and holds both buttons", async () => {
    await render(<>{code({ error: "rateLimited", waitLeft: 600 })}</>);
    expect(screen.getByTestId("signin-failure").props.accessibilityRole).toBe("alert");
    expect(screen.getByText(tb("signin.rateLimited", { time: "10:00" }))).toBeTruthy();
    expect(screen.getByTestId("signin-code-submit").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("signin-resend").props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("a rate limit without a wait says later, and holds nothing", async () => {
    await render(<>{number({ error: "rateLimited", waitLeft: 0 })}</>);
    expect(screen.getByText(tb("signin.rateLimitedLater"))).toBeTruthy();
    expect(screen.getByTestId("signin-number-submit").props.accessibilityState).toMatchObject({ disabled: false });
  });

  test("offline is said once, to the screen reader too, apart from the field", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    said.mockClear();
    const view = await render(<>{number({ error: null })}</>);
    expect(said).not.toHaveBeenCalled();
    await view.rerender(<>{number({ error: "offline" })}</>);
    await view.rerender(<>{number({ error: "offline", phone: "0000002" })}</>);
    expect(said.mock.calls).toEqual([[tb("signin.offline")]]);
    expect(screen.getByTestId("signin-failure")).toBeTruthy();
    said.mockRestore();
  });

  test("an interrupted verification says the link is kept only when one is", async () => {
    await render(<>{code({ resumed: true })}</>);
    expect(screen.getByText(tb("signin.interruptedBodyNumber"))).toBeTruthy();
    expect(screen.queryByText(tb("signin.interruptedBody"))).toBeNull();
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

describe("tab bar", () => {
  test("the scale shrinks in proportion while the widest label overflows, never below 0.6, and stays when all fit", () => {
    expect(fitScale(1, 80, [60, 70])).toBe(1);
    expect(fitScale(1, 80, [60, 100])).toBe(0.8);
    expect(fitScale(0.8, 80, [60, 82])).toBe(0.78);
    expect(fitScale(1, 80, [400])).toBe(0.6);
    expect(fitScale(1, 0, [100])).toBe(1);
  });

  test("with large text, every label shrinks by the same amount, and again if a label still overflows at that size", async () => {
    const items = buyerTabs();
    await render(<TabBarView items={items} active="accueil" onSelect={noop} />);
    const layout = (width: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width, height: 20 } } });
    const widest = items[1]?.label ?? "";
    // The unseen copies report their widths: "Recherches" is the widest, 120 points in bold at 200 %.
    const report = async (wide: number) => {
      for (const item of items) {
        const [copy] = screen.getAllByText(item.label, { includeHiddenElements: true });
        await fireEvent(copy as TestInstance, "layout", layout(item.label === widest ? wide : 70));
      }
    };
    const sizes = () =>
      items.map((item) => {
        const shown = screen.getAllByText(item.label).at(-1) as TestInstance;
        const flat = ([] as unknown[]).concat(shown.props.style).flat(3) as ({ fontSize?: number } | null)[];
        return flat.reduce<number | undefined>((size, style) => style?.fontSize ?? size, undefined);
      });
    await fireEvent(screen.getByTestId(`tab-${items[0]?.name ?? ""}`), "layout", layout(86));
    await report(120);
    expect(screen.getAllByText(widest, { includeHiddenElements: true })).toHaveLength(2);
    expect(new Set(sizes()).size).toBe(1);
    expect(sizes()[0]).toBeCloseTo(12 * 0.66);
    // Laid out at that size, the platform's text comes out wider than in proportion: shrink again.
    await report(82);
    expect(new Set(sizes()).size).toBe(1);
    expect(sizes()[0]).toBeCloseTo(12 * 0.64);
    // Once every label fits, the scale stays.
    await report(79);
    expect(sizes()[0]).toBeCloseTo(12 * 0.64);
  });
});

describe("Accueil", () => {
  test('"Voir tout" takes a share of its heading\'s line, not the width of its words, and sits at its end', async () => {
    await show("B04-peu-d-offres");
    for (const id of ["home-offers-all", "home-buying-all"]) {
      const link = screen.getByTestId(id);
      const flat = ([] as unknown[]).concat(link.props.style).flat(3) as ({ flex?: number } | null | false)[];
      expect(flat.some((style) => style && style.flex === 2)).toBe(true);
      const [words] = screen.getAllByText(tb("home.seeAll"));
      const text = ([] as unknown[]).concat(words?.props.style).flat(3) as ({ textAlign?: string } | null | false)[];
      expect(text.some((style) => style && style.textAlign === "right")).toBe(true);
    }
  });
});

describe("failures", () => {
  test("a refusal no field caused shows on its own panel, read as an alert", async () => {
    await show("B02-numero-hors-ligne");
    const panel = screen.getByTestId("signin-failure");
    expect(panel.props.accessibilityRole).toBe("alert");
    expect(screen.getByText(tb("signin.offline"))).toBeTruthy();
    await show("B02-numero-trop-d-essais");
    expect(screen.getByText(tb("signin.rateLimited", { time: "00:42" }))).toBeTruthy();
    await show("B02-code-incomplet");
    expect(screen.queryByTestId("signin-failure")).toBeNull();
    expect(screen.getByText(tb("signin.codeIncomplete"))).toBeTruthy();
  });
});
