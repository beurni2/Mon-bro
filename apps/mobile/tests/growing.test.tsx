// A long list draws its first cards, and the rest as the page's foot comes near (src/ui/Growing.tsx): Mes produits,
// Confirmer mes prix, Stock, Ventes and Réservations, whose shop may have hundreds.
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { render } from "@testing-library/react-native";
import { View } from "react-native";

import { queryClient } from "../src/api/client.ts";
import type { BoardCardView } from "../src/pro/counterWords.ts";
import type { ShopCardView } from "../src/pro/reservationWords.ts";
import { SalesBoard } from "../src/screens/Counter.tsx";
import { ShopReservations } from "../src/screens/ShopReservations.tsx";
import { firstOf, Growing, LAID_OUT_MS, STEP } from "../src/ui/Growing.tsx";
import { Screen } from "../src/ui/Screen.tsx";
import { Txt } from "../src/ui/Txt.tsx";

import {
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  priceAt,
  registered,
  removeFakeApi,
  session,
  stockAt,
  TCL,
  TV,
  type Entry,
  world,
} from "./fake-api.ts";

import { bodyOf, readToTheEnd, ROOM } from "./body.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
const ROW = 100;
const rows = () => screen.queryAllByTestId(/^row-/).length;
/** `made`: another list in its place, in the same page. */
function Long({ total, least, made = "once" }: { total: number; least?: number; made?: string }) {
  return (
    <Screen testID="page">
      <Growing key={made} total={total} least={least}>
        {(shown) => Array.from({ length: shown }, (_, at) => <View key={at} testID={`row-${String(at)}`} />)}
      </Growing>
      <View testID="after" />
    </Screen>
  );
}
const body = () => bodyOf("page");

const roomIs = (height: number) =>
  fireEvent(body(), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } });
/** The page laid out as it stands: each row takes its height. */
const laidOut = () => fireEvent(body(), "contentSizeChange", 390, rows() * ROW);
/** The moment a list waits for the page to be laid out. */
const wait = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, LAID_OUT_MS + 20));
  });
const scrolledTo = (y: number) => fireEvent.scroll(body(), { nativeEvent: { contentOffset: { x: 0, y } } });

describe("a long list", () => {
  it("draws its first cards and no more while its foot is far", async () => {
    await render(<Long total={300} />);
    expect(rows()).toBe(STEP);
    await roomIs(ROOM);
    await laidOut();
    expect(rows()).toBe(STEP);
    await scrolledTo(STEP * ROW - ROOM - 2 * ROOM - 1);
    expect(rows()).toBe(STEP);
  });

  it("draws the next ones as its foot comes near, before it's there, once each time it's laid out", async () => {
    await render(<Long total={300} />);
    await roomIs(ROOM);
    await laidOut();
    await scrolledTo(300);
    expect(rows()).toBe(2 * STEP);
    // Still being laid out: another scroll asks for nothing more.
    await scrolledTo(320);
    expect(rows()).toBe(2 * STEP);
    await laidOut();
    expect(rows()).toBe(2 * STEP);
    await scrolledTo(2 * STEP * ROW - ROOM);
    expect(rows()).toBe(3 * STEP);
  });

  it("fills a page higher than its first cards, and ends with the last one", async () => {
    await render(<Long total={45} />);
    await roomIs(3000);
    await laidOut();
    expect(rows()).toBe(40);
    await laidOut();
    expect(rows()).toBe(45);
    await laidOut();
    await scrolledTo(4000);
    expect(rows()).toBe(45);
    expect(screen.getByTestId("after")).toBeTruthy();
  });

  it("read since the page opened is laid out before more is drawn: its first cards alone", async () => {
    const page = await render(<Long total={0} />);
    await roomIs(ROOM);
    await fireEvent(body(), "contentSizeChange", 390, 100);
    await page.rerender(<Long total={300} />);
    expect(rows()).toBe(STEP);
    await laidOut();
    await wait();
    expect(rows()).toBe(STEP);
  });

  it("shortened by a search and whole again, however many times, draws no more until it's scrolled", async () => {
    const page = await render(<Long total={300} />);
    await roomIs(ROOM);
    await laidOut();
    for (const found of [1, 5, 3, 0, 7]) {
      await page.rerender(<Long total={found} />);
      await laidOut();
      await wait();
      expect(rows()).toBe(found);
      await page.rerender(<Long total={300} />);
      await laidOut();
      await wait();
    }
    expect(rows()).toBe(STEP);
  });

  it("with more cards read while the reader is at its foot goes on, though the page is as high as before", async () => {
    const page = await render(<Long total={2 * STEP} />);
    await roomIs(ROOM);
    await laidOut();
    await scrolledTo(STEP * ROW - ROOM);
    await laidOut();
    await scrolledTo(2 * STEP * ROW - ROOM);
    await page.rerender(<Long total={300} />);
    expect(rows()).toBe(2 * STEP);
    await wait();
    expect(rows()).toBe(3 * STEP);
  });

  it("made anew at the height where the last one grew still goes on, from where the reader is", async () => {
    // A search without an answer takes the list away; the field emptied, another one is there.
    const page = await render(<Long total={300} />);
    await roomIs(200);
    await laidOut();
    await scrolledTo(STEP * ROW - 200);
    expect(rows()).toBe(2 * STEP);
    await laidOut();
    await page.rerender(<Long made="again" total={300} />);
    await scrolledTo(0);
    await laidOut();
    await wait();
    expect(rows()).toBe(STEP);
    await scrolledTo(STEP * ROW - 200);
    expect(rows()).toBe(2 * STEP);
  });

  it("made anew after a page of one line starts from the top, where the reader is again", async () => {
    const page = await render(<Long total={300} />);
    await roomIs(ROOM);
    await laidOut();
    await scrolledTo(STEP * ROW - ROOM);
    await laidOut();
    await page.rerender(<Long made="none" total={0} />);
    await fireEvent(body(), "contentSizeChange", 390, 100);
    await page.rerender(<Long made="again" total={300} />);
    await laidOut();
    await wait();
    expect(rows()).toBe(STEP);
  });

  it("draws up to the card that's open, wherever it is", async () => {
    const page = await render(<Long total={300} least={57} />);
    expect(rows()).toBe(57);
    await roomIs(ROOM);
    await laidOut();
    await scrolledTo(57 * ROW - ROOM);
    expect(rows()).toBe(57 + STEP);
    // Closed, what was drawn stays.
    await page.rerender(<Long total={300} />);
    expect(rows()).toBe(57 + STEP);
  });

  it("is all that makes a page listen to its scroll", async () => {
    const page = await render(
      <Screen testID="page">
        <View />
      </Screen>,
    );
    expect(body().props.onScroll).toBeUndefined();
    await page.rerender(<Long total={1} />);
    expect(body().props.onScroll).toBeDefined();
  });

  it("is whole outside a page, where nothing scrolls", async () => {
    await render(<Growing total={50}>{(shown) => <Txt>{String(shown)}</Txt>}</Growing>);
    expect(screen.getByText("50")).toBeTruthy();
  });

  it("of sections keeps their order, and none without a card", () => {
    const sections = [
      { state: "ready", cards: [1, 2, 3] },
      { state: "collected", cards: [4, 5] },
      { state: "ended", cards: [6] },
    ];
    expect(firstOf(sections, 2)).toEqual([{ state: "ready", cards: [1, 2] }]);
    expect(firstOf(sections, 3)).toEqual([sections[0]]);
    expect(firstOf(sections, 4)).toEqual([sections[0], { state: "collected", cards: [4] }]);
    expect(firstOf(sections, 20)).toEqual(sections);
  });
});

describe("a shop with many products", () => {
  const BRANCH = "brn_mer_1_1";
  const MANY = 90;
  beforeEach(async () => {
    await installFakeApi();
    SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
    world.profile = ben();
    addMerchant("Maison Awa", [gounghin], "approved");
    for (let at = 0; at < MANY; at += 1) {
      const entry: Entry = { ...TCL, id: `var_${String(at)}`, title: `Produit ${String(at)}` };
      registered(BRANCH, entry, { condition: "new", availability: "available" });
      priceAt(BRANCH, entry, { amount: 1000 + at, confirmedAt: "2026-12-08T10:00:00.000Z" });
      stockAt(BRANCH, { ...TV, id: entry.id, label: entry.title }, { on_hand: at + 1 });
    }
  });
  afterEach(removeFakeApi);
  afterAll(() => {
    queryClient.clear();
  });

  it.each([
    ["Mes produits", "/pro/boutique/produits", "products"],
    ["Confirmer mes prix", "/pro/boutique/prix", "prices"],
    ["Stock", "/pro/boutique/stock", "stock-list"],
  ])("opens %s on its first cards, and the others come as it's scrolled", async (_, url, page) => {
    await renderRouter(app, { initialUrl: url });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    const drawn = () => screen.getAllByText(/^Produit \d+/).length;
    expect(drawn()).toBe(STEP);
    await readToTheEnd(page);
    expect(drawn()).toBe(MANY);
  });

  it("keeps a price open far down the list once its search is emptied", async () => {
    await renderRouter(app, { initialUrl: "/pro/boutique/prix" });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    await fireEvent.changeText(screen.getByTestId("prices-find"), "Produit 70");
    await fireEvent.press(screen.getByTestId("price-edit-var_70"));
    expect(screen.getByTestId("price-amount")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("prices-find"), "");
    expect(screen.getByTestId("price-amount")).toBeTruthy();
    // Drawn up to that one, and no further.
    expect(screen.getAllByText(/^Produit \d+/).at(-1)).toHaveTextContent("Produit 70");
  });

  const card = (at: number, simulated: boolean) => ({
    ...{ id: `sale_${String(at)}`, simulated, badge: "À remettre", title: `Produit ${String(at)}`, line: "Neuf" },
    ...{ reference: { text: "R3K8-4TXD", spoken: "R 3 K 8" }, time: null, held: null, spoken: `Produit ${String(at)}` },
    amount: { label: "Payé", text: "15 000 F CFA", spoken: "15000 francs CFA" },
  });
  const nothing = () => undefined;
  const drawn = () => screen.queryAllByText(/^Produit \d+/).length;

  it("opens Ventes on its first cards, and says « Simulation » over them only when it's true of them all", async () => {
    const cards = Array.from({ length: MANY }, (_, at): BoardCardView => ({
      ...card(at, at < 60),
      ...{ filter: "ready", head: null, open: { label: "Remettre", spoken: "Remettre" }, spokenStateSaid: "" },
    }));
    const board = (read: typeof cards | null) => (
      <SalesBoard
        {...{ header: null, filters: [], filter: "ready", none: "", cards: read }}
        {...{ onFilter: nothing, onOpen: nothing, onReservations: nothing, onMoney: null, onCounter: nothing }}
      />
    );
    // « Chargement… » is on the same page, already laid out.
    const page = await render(board(null));
    const height = ROOM;
    await fireEvent(bodyOf("counter-board"), "layout", { nativeEvent: { layout: { height } } });
    await fireEvent(bodyOf("counter-board"), "contentSizeChange", 390, 100);
    await page.rerender(board(cards));
    await fireEvent(bodyOf("counter-board"), "contentSizeChange", 390, 4000);
    expect(drawn()).toBe(STEP);
    // Each card says it, since the last ones aren't simulated.
    expect(screen.getAllByText(/^Simulation/)).toHaveLength(STEP);
    await readToTheEnd("counter-board");
    expect(drawn()).toBe(MANY);
  });

  it("opens Réservations on its first cards, a section after the other", async () => {
    const some = (from: number, count: number, simulated: (at: number) => boolean) =>
      Array.from({ length: count }, (_, at): ShopCardView => ({
        ...card(from + at, simulated(at)),
        ...{ stockException: null, opens: false, openLabel: "" },
      }));
    const sections = [
      { state: "reserved", title: "Réservées", cards: some(0, 30, (at) => at < 25) },
      { state: "collected", title: "Remises", cards: some(30, 60, () => true) },
    ];
    await render(
      <ShopReservations
        {...{ header: null, filters: [], filter: "all", none: "", sections }}
        {...{ onFilter: nothing, onOpen: nothing }}
      />,
    );
    expect(drawn()).toBe(STEP);
    expect(screen.queryByText("Remises")).toBeNull();
    expect(screen.getAllByText(/^Simulation/)).toHaveLength(STEP);
    await readToTheEnd("shop-reservations");
    expect(screen.getByText("Remises")).toBeTruthy();
    expect(drawn()).toBe(MANY);
  });
});
