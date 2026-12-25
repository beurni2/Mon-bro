// A line's last word is never lost at 200 % text (T51). Android 15 breaks a line by the ink of its letters where React
// Native measured it by their advances, so a bold line whose words end at the edge of their box lost the last one:
// « Versement de 25 000 F CFA » had no amount in M19's list (`Room` in src/ui/Txt.tsx; docs/LIMITATIONS.md, 2026-12-21).
// On every page of Stage 4, a bold line that holds an amount, a reference or a date has its room.
import { render, screen, type RenderResult } from "@testing-library/react-native";
import { StyleSheet, type StyleProp, type TextStyle } from "react-native";

import { REGISTRY, STATES } from "../src/lab/registry.tsx";
import { font } from "../src/ui/theme.ts";
import { HANG, ROOM } from "../src/ui/Txt.tsx";

type Node = NonNullable<RenderResult["root"]>;

const said = (node: Node): string =>
  node.children.map((child) => (typeof child === "string" ? child : said(child))).join("");
/** The lines of a page: a text within a text belongs to its line. */
const lines = (node: Node): Node[] =>
  node.type === "Text" ? [node] : node.children.flatMap((child) => (typeof child === "string" ? [] : lines(child)));
const bold = (node: Node) =>
  StyleSheet.flatten(node.props.style as StyleProp<TextStyle> | undefined)?.fontFamily === font.bold;

const PAGES = STATES.map(({ id }) => id).filter((id) => /^(B28|B30|M18|M19)-/u.test(id));

test.each(PAGES)("%s: a bold line with an amount, a reference or a date keeps its last word", async (id) => {
  await render(<>{REGISTRY[id]?.()}</>);
  const bare = (screen.root ? lines(screen.root) : [])
    .filter((line) => bold(line) && /\d/u.test(said(line)))
    .map(said)
    .filter((words) => !words.endsWith(ROOM) && !words.endsWith(HANG));
  expect(bare).toEqual([]);
});

test("there are such pages", () => {
  expect(PAGES.length).toBeGreaterThan(40);
});
