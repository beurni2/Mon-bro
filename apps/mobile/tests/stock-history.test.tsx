// M11's history, page after page (src/pro/StockFlow.tsx `useMovements`): the last fifty movements, then the older ones
// when asked for, none missed or said twice, those read kept as new ones come, nothing of them kept on the phone.
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  refusal,
  removeFakeApi,
  reply,
  session,
  stockAt,
  TV,
  type Movement,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
const BRANCH = "brn_mer_1_1";
const MOVES = `/v1/branches/${BRANCH}/stock-movements`;

let focused: jest.SpyInstance;
let said: jest.SpyInstance;
beforeEach(async () => {
  await installFakeApi();
  jest.clearAllMocks();
  focused = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => undefined);
  said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(() => {
    onlineManager.setOnline(true);
  });
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

/** The nth movement recorded, by default Awa's shelf sale of one unit, a minute after the one before. */
const recorded = (n: number, more: Partial<Movement> = {}): Movement => ({
  id: `mvt_${String(n)}`,
  branch_id: BRANCH,
  variant: { id: TV.id, label: TV.label },
  condition: "new",
  reason: "shelf_sale",
  on_hand_delta: -1,
  free_delta: -1,
  reserved_delta: 0,
  pooled_delta: 0,
  counts_after: { on_hand: 10, free: 10, reserved: 0, pooled: 0 },
  version_after: n,
  recorded_by: { source: "branch", display_name: "Awa" },
  recorded_at: new Date(Date.UTC(2026, 11, 1, 8, n)).toISOString(),
  ...more,
});
/** What the phone keeps, as it would be written now. */
const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );
const settle = (ms = 0) => act(() => jest.advanceTimersByTimeAsync(ms));
const shown = () => screen.queryAllByTestId(/^stock-movement-/u).map((one) => String(one.props.testID).slice(19));
const from = (first: number, last: number) => Array.from({ length: first - last + 1 }, (_, i) => String(first - i));
const reads = () => world.calls.filter((call) => call.path.startsWith(MOVES)).length;
const press = async () => {
  await act(() => {
    void fireEvent.press(screen.getByTestId("stock-older"));
  });
  await settle();
};

/** Ben's branch with these movements, newest first, and the television's history open. */
async function openHistory(movements: Movement[]) {
  addMerchant("Maison Awa", [gounghin], "approved");
  stockAt(BRANCH, TV, { on_hand: 10, free: 10 });
  world.movements.push(...movements);
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  await renderRouter(app, { initialUrl: `/pro/boutique/article?variant=${TV.id}` });
  await screen.findByText(tp("stock.movements"));
  await settle();
}
const sales = (first: number, last: number) => from(first, last).map((n) => recorded(Number(n)));

test("fifty movements or fewer: all of them, and no way to older ones", async () => {
  await openHistory(sales(50, 1));
  expect(shown()).toEqual(from(50, 1));
  expect(screen.queryByTestId("stock-older")).toBeNull();
});

test("more than fifty: the last ones, then the older ones at each press, none missed, until there are none; the reader goes on at the first of them", async () => {
  await openHistory(sales(120, 1));
  expect(shown()).toEqual(from(120, 71));
  expect(reads()).toBe(1);
  await press();
  expect(shown()).toEqual(from(120, 21));
  expect(focused).toHaveBeenCalledTimes(1);
  expect(focused).toHaveBeenCalledWith(expect.anything(), "focus");
  await press();
  expect(shown()).toEqual(from(120, 1));
  expect(focused).toHaveBeenCalledTimes(2);
  expect(screen.queryByTestId("stock-older")).toBeNull();
  expect(reads()).toBe(3);
  // The phone keeps the last fifty for reading offline (T52), never the older ones.
  expect(savedCache()).toContain("mvt_71");
  expect(savedCache()).not.toContain('mvt_70"');
});

test("older movements that can't be read are said, and asked for again", async () => {
  await openHistory(sales(70, 1));
  reply(`GET ${MOVES}`, ...[1, 2, 3].map(() => refusal(503, "UNAVAILABLE")));
  await press();
  await settle(20_000);
  expect(shown()).toEqual(from(70, 21));
  expect(screen.getByText(tp("stock.olderUnread"))).toBeTruthy();
  expect(said.mock.calls.flat()).toEqual([tp("stock.olderUnread")]);
  expect(focused).not.toHaveBeenCalled();
  expect(screen.getByText(tp("stopped.retry"))).toBeTruthy();
  await press();
  expect(shown()).toEqual(from(70, 1));
  expect(screen.queryByTestId("stock-older-failed")).toBeNull();
});

const readAgain = async () => {
  await act(() => {
    void queryClient.invalidateQueries({ queryKey: keys.branch(BRANCH, "movements", TV.id, "new"), exact: true });
  });
  await settle();
  await settle();
};

test("movements recorded meanwhile go in front of those already read, which stay: none missed, none twice, none read again", async () => {
  await openHistory(sales(220, 1));
  await press();
  await press();
  expect(shown()).toEqual(from(220, 71));
  world.movements.unshift(recorded(222), recorded(221));
  const before = reads();
  await readAgain();
  expect(shown()).toEqual(from(222, 71));
  expect(reads()).toBe(before + 1);
  await press();
  expect(shown()).toEqual(from(222, 21));
  // As the last fifty go on, those that leave them stay too.
  world.movements.unshift(...sales(262, 223));
  await readAgain();
  world.movements.unshift(...sales(270, 263));
  await readAgain();
  expect(shown()).toEqual(from(270, 21));
});

test("more than fifty recorded meanwhile: the history starts again from them, rather than leave a gap", async () => {
  await openHistory(sales(100, 1));
  await press();
  expect(shown()).toEqual(from(100, 1));
  world.movements.unshift(...sales(160, 101));
  await readAgain();
  expect(shown()).toEqual(from(160, 111));
  await press();
  expect(shown()).toEqual(from(160, 61));
});

test("a count keeps the way to the older movements, on the page and on the phone, even if nothing can be read again", async () => {
  await openHistory(sales(120, 1));
  await press();
  await act(() => {
    void fireEvent.press(screen.getByTestId("stock-count"));
  });
  await settle();
  await act(() => {
    void fireEvent.changeText(screen.getByTestId("stock-counted"), "12");
  });
  reply(`GET ${MOVES}`, ...[1, 2, 3].map(() => refusal(503, "UNAVAILABLE")));
  await act(() => {
    void fireEvent.press(screen.getByTestId("stock-count-save"));
  });
  await settle(20_000);
  expect(shown()).toHaveLength(101);
  expect(shown().slice(1)).toEqual(from(120, 21));
  expect(screen.getByTestId("stock-older")).toBeTruthy();
  expect(savedCache()).toContain('"next_cursor":"mvt_71"');
});

test("the connection lost while older movements are read: the reader stays where it is, and goes on once they're there", async () => {
  await openHistory(sales(70, 1));
  reply(`GET ${MOVES}`, () => {
    onlineManager.setOnline(false);
    throw new TypeError("Network request failed");
  });
  await press();
  await settle(5_000);
  expect(shown()).toEqual(from(70, 21));
  expect(focused).not.toHaveBeenCalled();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle(5_000);
  expect(shown()).toEqual(from(70, 1));
  expect(focused).toHaveBeenCalledTimes(1);
});

test("offline, the last fifty stay and the way to the others waits", async () => {
  await openHistory(sales(70, 1));
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(shown()).toEqual(from(70, 21));
  expect(screen.getByTestId("stock-older").props.accessibilityState).toMatchObject({ disabled: true });
});
