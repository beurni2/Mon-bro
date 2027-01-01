// Amounts and titles at a large text size (src/ui/Txt.tsx; T48, T51): their letters are drawn a little closer together, and
// Android enlarges that more than the letters, so « 15 000 F CFA » read as one number at 200 %. From 130 % on, they keep their
// own spacing; below, nothing changes.
import { formatAmount } from "@monbro/domain/format";
import { act, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, type StyleProp, type TextStyle } from "react-native";

import { tp } from "../src/copy/index.ts";
import { Txt } from "../src/ui/Txt.tsx";

const window = Dimensions.get("window");
const textAt = (fontScale: number) => {
  Dimensions.set({ window: { ...window, fontScale } });
};
afterEach(() => {
  Dimensions.set({ window });
});

const spacing = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style as StyleProp<TextStyle>)?.letterSpacing;
const draw = () =>
  render(
    <>
      <Txt variant="amount" testID="amount">
        {formatAmount(15_000)}
      </Txt>
      <Txt variant="title" testID="title">
        {tp("prices.title")}
      </Txt>
    </>,
  );

test.each([1, 1.15])("at %s, they're drawn as designed", async (scale) => {
  textAt(scale);
  await draw();
  expect([spacing("amount"), spacing("title")]).toEqual([-1.1, -0.6]);
});

test.each([1.3, 2])("at %s, no letter is drawn closer to the next", async (scale) => {
  textAt(scale);
  await draw();
  expect([spacing("amount"), spacing("title")]).toEqual([0, 0]);
});

test("the text made larger while a page is open: its amounts follow", async () => {
  textAt(1);
  await draw();
  await act(() => {
    textAt(2);
  });
  expect([spacing("amount"), spacing("title")]).toEqual([0, 0]);
});
