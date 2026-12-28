// A page's body as a test scrolls it: its long lists draw their first cards, and the others as its foot comes near
// (src/ui/Growing.tsx).
import { fireEvent, screen } from "expo-router/testing-library";

/** The height a test's phone leaves the body. */
export const ROOM = 600;

/** The body of a page, by the page's testID. */
export function bodyOf(page: string) {
  const [found] = screen.getByTestId(page).queryAll((one) => one.props.onContentSizeChange !== undefined);
  if (!found) throw new Error("nothing scrolls");
  return found;
}

/** A page read to its end, up to a hundred and sixty cards: some laid out, then its foot reached, until there are no more. */
export async function readToTheEnd(page: string) {
  await fireEvent(bodyOf(page), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: ROOM } } });
  for (let height = 4000; height <= 28_000; height += 4000) {
    await fireEvent(bodyOf(page), "contentSizeChange", 390, height);
    await fireEvent.scroll(bodyOf(page), { nativeEvent: { contentOffset: { x: 0, y: height - ROOM } } });
  }
}
