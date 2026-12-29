// The sheet a product's photo opens in, as iOS closes it: what it holds stays drawn while it fades (React Native's
// `Modal` keeps it until `onDismiss`), so it must stay on the photo looked at, and load no other
// (docs/plans/stage-6-app-product-photos.md, "Review").
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { photosWords } from "../src/screens/Find.tsx";
import { ProductPhotos } from "../src/ui/CatalogPhotos.tsx";

/** The sheet as iOS leaves it for a moment: what it holds, open or closing. */
function mockSheet({ open, title, children }: { open: boolean; title: string; children: ReactNode }) {
  return (
    <View testID={open ? "open" : "closing"}>
      <Text testID="title">{title}</Text>
      {children}
    </View>
  );
}
jest.mock("../src/ui/Sheet.tsx", () => ({ Sheet: (props: Parameters<typeof mockSheet>[0]) => mockSheet(props) }));

test("closed on the third photo, it stays on the third while it goes", async () => {
  const photos = [1, 2, 3, 4].map((n) => ({
    small: `https://storage.example/${String(n)}/320.jpg`,
    large: `https://storage.example/${String(n)}/1200.jpg`,
    kind: n === 3 ? "représentative" : null,
    spoken: `Vue ${String(n)}`,
  }));
  await render(<ProductPhotos photos={photos} size="row" words={photosWords()} testID="photo" />);
  await fireEvent.press(screen.getByTestId("photo-3"));
  expect(screen.getByTestId("open")).toBeTruthy();
  expect(screen.getByTestId("title")).toHaveTextContent("Photo 3 sur 4");
  expect(screen.getByTestId("open")).toHaveTextContent(/représentative/u);
  await fireEvent.press(screen.getByTestId("photo-whole-close"));
  expect(screen.getByTestId("closing")).toBeTruthy();
  expect(screen.getByTestId("title")).toHaveTextContent("Photo 3 sur 4");
  expect(screen.getByTestId("closing")).toHaveTextContent(/représentative/u);
});
