// An edge that can be dashed (a held button or field, « À confirmer », a hidden message) says it's solid the
// rest of the time. React Native 0.88.1 on Android keeps drawing the dash of a style that only stops asking for
// it: « Réessayer » still looked held once it could be pressed (docs/LIMITATIONS.md).
import { render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { tb } from "../src/copy/index.ts";
import { REGISTRY } from "../src/lab/registry.tsx";
import { MicButton } from "../src/screens/Voice.tsx";
import { Button } from "../src/ui/Button.tsx";
import { Badge } from "../src/ui/Card.tsx";
import { TextField } from "../src/ui/TextField.tsx";

const nothing = () => undefined;
const field = (held: boolean) => (
  <TextField label={tb("compose.quantity")} value="1" onChange={nothing} held={held} testID="it" />
);
const button = (kind: "primary" | "secondary" | "text") => (held: boolean) => (
  <Button kind={kind} label={tb("reserve.retry")} onPress={nothing} disabled={held} testID="it" />
);

const edgeOf = (id: string | RegExp) =>
  screen
    .getAllByTestId(id)
    .map(({ props }) => StyleSheet.flatten((props as { style: StyleProp<ViewStyle> }).style)?.borderStyle)
    .join(" ");

test.each<[string, (dashed: boolean) => ReactElement, string]>([
  ["the main button", button("primary"), "it"],
  ["the outlined button", button("secondary"), "it"],
  ["a field", field, "it"],
  ["a badge", (dashed) => <Badge label={tb("guide.pending")} dashed={dashed} testID="it" />, "it"],
  [
    "the microphone",
    (held) => <MicButton mic={held ? { kind: "held", why: "offline" } : { kind: "ready" }} onPress={nothing} />,
    "voice-mic",
  ],
])("%s: dashed while held, said solid before and after", async (_what, draw, id) => {
  const { rerender } = await render(draw(false));
  expect(edgeOf(id)).toBe("solid");
  await rerender(draw(true));
  expect(edgeOf(id)).toBe("dashed");
  await rerender(draw(false));
  expect(edgeOf(id)).toBe("solid");
});

test("a message's edge is dashed only while Mon Bro hides it, and said solid otherwise", async () => {
  await render(<>{REGISTRY["B09-conversation-message-masque"]?.()}</>);
  expect(edgeOf(/^thread-bubble-/u)).toBe("solid dashed");
});
