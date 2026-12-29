// What moves on a page left open when others' payments change it (src/ui/Gently.tsx; the founder's redesign of 29
// December 2026, ADR-086): never as the page opens, never for someone who asked their phone for less movement, and the
// new value is there in every case.
import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, StyleSheet } from "react-native";

import { FillBar, Gently } from "../src/ui/Gently.tsx";
import { Txt } from "../src/ui/Txt.tsx";

const less = (asked: boolean) => jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(asked);
const moves = () => jest.spyOn(Animated, "timing");
const settle = (ms = 0) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const width = () => {
  const [filled] = screen.getByTestId("bar", { includeHiddenElements: true }).children;
  if (!filled || typeof filled === "string") throw new Error("no bar");
  return (StyleSheet.flatten(filled.props.style) as { width?: string } | undefined)?.width;
};

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("the bar opens where it stands, then fills to the new count", async () => {
  less(false);
  const timing = moves();
  await render(<FillBar share={0.3} testID="bar" />);
  await settle();
  expect(width()).toBe("30%");
  expect(timing).not.toHaveBeenCalled();
  await screen.rerender(<FillBar share={0.7} testID="bar" />);
  expect(timing).toHaveBeenCalledTimes(1);
  await settle(1_000);
  expect(width()).toBe("70%");
});

test("for someone who asked for less movement, the new count is simply there", async () => {
  less(true);
  const timing = moves();
  await render(<FillBar share={0.3} testID="bar" />);
  await settle();
  await screen.rerender(<FillBar share={0.7} testID="bar" />);
  await settle();
  expect(timing).not.toHaveBeenCalled();
  expect(width()).toBe("70%");
});

test("a price moves only when it changes, and its words are there at once", async () => {
  less(false);
  const timing = moves();
  const price = (text: string) => (
    <Gently of={text}>
      <Txt>{text}</Txt>
    </Gently>
  );
  await render(price("14 000 F"));
  await settle();
  await screen.rerender(price("14 000 F"));
  expect(timing).not.toHaveBeenCalled();
  await screen.rerender(price("13 000 F"));
  expect(screen.getByText("13 000 F")).toBeTruthy();
  expect(timing).toHaveBeenCalledTimes(1);
});
