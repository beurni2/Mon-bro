// The renderer lays nothing out: gives an open page's body a place for its blocks, so that what's brought into
// view (src/ui/a11y.ts `BringToTop`) asks a scroll as on a phone.
import { screen } from "expo-router/testing-library";
import { ScrollView, View } from "react-native";

type Prototype = { scrollTo: jest.Mock; measureLayout: jest.Mock };

/** Every block of the page `testID` sits 640 points down its body from now on; the body's scrolls since. */
export function laidOut(testID: string): () => unknown[] {
  const { scrollTo } = ScrollView.prototype as unknown as Prototype;
  const { measureLayout } = View.prototype as unknown as Prototype;
  const body = screen
    .getByTestId(testID)
    .children.find((child) => typeof child !== "string" && "innerViewRef" in child.props);
  (body as unknown as { props: { innerViewRef: { current: unknown } } }).props.innerViewRef.current = {};
  measureLayout.mockImplementation((_body: unknown, done: (x: number, y: number) => void) => {
    done(0, 640);
  });
  scrollTo.mockClear();
  return () => scrollTo.mock.calls.map(([to]: unknown[]) => to);
}

/** Nothing has a place again, for the tests after. */
export function forgetLayout() {
  (View.prototype as unknown as Prototype).measureLayout.mockReset();
}
