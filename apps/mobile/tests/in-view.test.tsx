// A refused field is kept in view with its error (src/ui/a11y.ts `InView`): on a small phone, or with the keyboard
// up, the words that say what's wrong could stay under the button.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useContext, useRef, useState, type ComponentRef } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";

import { WordsField } from "../src/screens/Voice.tsx";
import { BringToTop } from "../src/ui/a11y.ts";
import { CodeField } from "../src/ui/CodeField.tsx";
import { LAID_OUT_MS } from "../src/ui/News.tsx";
import { PhoneField } from "../src/ui/PhoneField.tsx";
import { InLab, OpensAtEnd, Screen } from "../src/ui/Screen.tsx";
import { Sheet } from "../src/ui/Sheet.tsx";
import { TextField } from "../src/ui/TextField.tsx";

type Prototype = Record<"scrollTo" | "measureLayout" | "measureInWindow", jest.Mock>;
const ofBody = ScrollView.prototype as unknown as Prototype;
const ofView = View.prototype as unknown as Prototype;

/** The body from 80 points down the window; the field `at` points down the body's content, scrolled by `y`. */
const place = { top: 80, room: 300, at: 0, height: 120, y: 0 };
const SAVE = "Enregistrer";
const LABEL = "Présentation";
const REFUSED = "Écris quelques mots.";
/** What has the focus: the refused field, unless a test moves it. */
let holder: unknown = null;

beforeEach(() => {
  jest.useFakeTimers();
  holder = "words";
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockImplementation(() => holder as never);
  Object.assign(place, { top: 80, room: 300, at: 0, height: 120, y: 0 });
  ofBody.scrollTo.mockClear();
  ofBody.scrollTo.mockImplementation(({ y }: { y: number }) => {
    place.y = y;
  });
  // One and the same function for every block, the body included.
  ofView.measureInWindow.mockImplementation(function (this: unknown, done: (...box: number[]) => void) {
    if (this instanceof ScrollView) done(0, place.top, 320, place.room);
    else done(16, place.top + place.at - place.y, 288, place.height);
  });
  ofView.measureLayout.mockImplementation((_body: unknown, done: (x: number, y: number) => void) => {
    done(16, place.at);
  });
});

afterEach(() => {
  ofBody.scrollTo.mockReset();
  ofView.measureInWindow.mockReset();
  ofView.measureLayout.mockReset();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const scrolls = () => ofBody.scrollTo.mock.calls.map(([to]: unknown[]) => (to as { y: number }).y);
const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(LAID_OUT_MS);
  });

/** The renderer gives a body's content no host: one stands in for it. */
function hosted() {
  const body = screen
    .getByTestId("page")
    .children.find((child) => typeof child !== "string" && "innerViewRef" in child.props);
  (body as unknown as { props: { innerViewRef: { current: unknown } } }).props.innerViewRef.current = {};
  return body as unknown as Parameters<typeof fireEvent>[0];
}

/** The body's room from now on, as the keyboard comes and goes. */
async function roomFor(body: Parameters<typeof fireEvent>[0], room: number) {
  place.room = room;
  await fireEvent(body, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 320, height: room } } });
  await settle();
}

function Form({ kind = "text" }: { kind?: "text" | "phone" | "code" | "words" }) {
  const [tries, setTries] = useState(0);
  const [words, setWords] = useState("");
  const error = tries > 0 && words === "" ? REFUSED : undefined;
  const field = { label: LABEL, value: words, onChange: setWords, error, testID: "words" };
  return (
    <Screen
      testID="page"
      dock={
        <Text
          onPress={() => {
            setTries(tries + 1);
          }}
        >
          {SAVE}
        </Text>
      }
    >
      {kind === "text" ? (
        <TextField {...field} attempt={tries} />
      ) : kind === "phone" ? (
        <PhoneField {...field} country="+226" countryLabel={LABEL} />
      ) : kind === "words" ? (
        <WordsField
          maxLength={200}
          words={words}
          onWords={setWords}
          onSearch={() => undefined}
          error={error}
          attempt={tries}
          testID="words"
        />
      ) : (
        <CodeField {...field} progressLabel={String} />
      )}
    </Screen>
  );
}

const save = async () => {
  await fireEvent.press(screen.getByText(SAVE));
  await settle();
};

test.each(["text", "phone", "code", "words"] as const)(
  "a refused %s field whose error is under the button comes up by what's missing, no more",
  async (kind) => {
    await render(<Form kind={kind} />);
    hosted();
    place.at = 220;
    await save();
    // Its foot at 340 points, 12 above the body's 300.
    expect(scrolls()).toEqual([52]);
  },
);

test("a field already whole in view doesn't move, and one left above comes back down", async () => {
  await render(<Form />);
  hosted();
  place.at = 180;
  await save();
  expect(scrolls()).toEqual([]);
  place.y = 200;
  await save();
  expect(scrolls()).toEqual([168]);
});

test("the keyboard takes the body's room: the error is looked for again, until the reader scrolls or the field is put right", async () => {
  await render(<Form />);
  const body = hosted();
  place.at = 100;
  await roomFor(body, 300);
  expect(scrolls()).toEqual([]);
  await save();
  expect(scrolls()).toEqual([]);
  await roomFor(body, 150);
  expect(scrolls()).toEqual([82]);
  // One taller than the room shows its foot, where the error is.
  await roomFor(body, 100);
  expect(scrolls()).toEqual([82, 132]);
  await roomFor(body, 100);
  expect(scrolls()).toEqual([82, 132]);
  await fireEvent(body, "scrollBeginDrag", { nativeEvent: {} });
  place.y = 0;
  await roomFor(body, 90);
  expect(scrolls()).toHaveLength(2);
  await save();
  expect(scrolls()).toHaveLength(3);
  await fireEvent.changeText(screen.getByTestId("words"), "Bonjour");
  place.y = 0;
  await roomFor(body, 80);
  expect(scrolls()).toHaveLength(3);
});

test("another field takes the focus: the page is that one's, and the refused one no longer moves it", async () => {
  await render(<Form />);
  const body = hosted();
  place.at = 100;
  await roomFor(body, 300);
  await save();
  holder = "another";
  await roomFor(body, 150);
  expect(scrolls()).toEqual([]);
  // Back to the refused one by hand: the phone shows it, and nothing more is asked.
  holder = "words";
  await roomFor(body, 140);
  expect(scrolls()).toEqual([]);
});

test("the keyboard closes: the page stays where it is", async () => {
  await render(<Form />);
  const body = hosted();
  place.at = 100;
  await roomFor(body, 300);
  await save();
  await roomFor(body, 100);
  expect(scrolls()).toEqual([132]);
  await roomFor(body, 300);
  expect(scrolls()).toEqual([132]);
});

test("one taller than the room and left above comes back to its foot; a room of nothing moves nothing", async () => {
  await render(<Form />);
  const body = hosted();
  Object.assign(place, { height: 400, y: 900 });
  await save();
  expect(scrolls()).toEqual([112]);
  // Its foot in view, it stays.
  place.y = 200;
  await save();
  expect(scrolls()).toEqual([112]);
  await roomFor(body, 0);
  await save();
  expect(scrolls()).toEqual([112]);
});

test("what a press came to, brought to the page's top, ends it", async () => {
  function Said() {
    const bring = useContext(BringToTop);
    const block = useRef<ComponentRef<typeof View>>(null);
    return (
      <View ref={block}>
        <Text
          onPress={() => {
            if (block.current) bring?.(block.current);
          }}
        >
          {SAVE}
        </Text>
      </View>
    );
  }
  const field = { label: LABEL, value: "", onChange: () => undefined, error: REFUSED, attempt: 1 };
  await render(
    <Screen testID="page">
      <Said />
      <TextField {...field} />
    </Screen>,
  );
  const body = hosted();
  await roomFor(body, 300);
  await fireEvent.press(screen.getByText(SAVE));
  expect(scrolls()).toEqual([0]);
  place.at = 900;
  await roomFor(body, 150);
  expect(scrolls()).toEqual([0]);
});

test("the page left at once: nothing is asked of it", async () => {
  const { unmount } = await render(<Form />);
  hosted();
  place.at = 900;
  await fireEvent.press(screen.getByText(SAVE));
  await unmount();
  await settle();
  expect(scrolls()).toEqual([]);
});

test("nothing moves under a sheet, nor a Lab page opened at its foot", async () => {
  place.at = 900;
  const field = { label: LABEL, value: "", onChange: () => undefined, error: REFUSED, attempt: 1 };
  const { unmount } = await render(
    <Screen testID="page">
      <Sheet open title={LABEL} onClose={() => undefined}>
        <TextField {...field} />
      </Sheet>
    </Screen>,
  );
  hosted();
  await settle();
  expect(scrolls()).toEqual([]);
  await unmount();
  await render(
    <InLab.Provider value={() => () => undefined}>
      <OpensAtEnd.Provider value={true}>
        <Screen testID="page">
          <TextField {...field} />
        </Screen>
      </OpensAtEnd.Provider>
    </InLab.Provider>,
  );
  hosted();
  await settle();
  expect(scrolls()).toEqual([]);
});
