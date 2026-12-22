// Slice 8c (docs/plans/stage-2-app-receipt.md): B24's words, as handoff 3's part 1 F49 and F50 draw
// them, from the Lab's purchase (fixtures/lab.ts `labReceipt`); handoff 4's part 5 (8.5b): F11's
// « Frais déjà inclus dans ce montant. » and its one fee, F15 and F16's month of the purchase.
import openapi from "@monbro/contracts/openapi.json";
import { spokenAmount } from "@monbro/domain/format";

import { labReceipt } from "../fixtures/lab.ts";
import { ownPurchase } from "../src/api/receipt.ts";
import { isPurchase } from "../src/api/shapes.ts";
import { tb } from "../src/copy/index.ts";
import { chosenLine, monthWord, receiptViewOf, scoreSpoken } from "../src/requests/receiptWords.ts";

const READ_AT = Date.parse(labReceipt.readAt);

const row = (view: NonNullable<ReturnType<typeof receiptViewOf>>, testID: string) =>
  view.rows.find((one) => one.testID === testID)?.value;

test("F49: paid at the counter apart from online, the fees, what remains, and the receipt's rows with its warranty", () => {
  const view = receiptViewOf(labReceipt.purchase, READ_AT);
  if (!view) throw new Error("no receipt");
  expect(view.heading).toBe(tb("receipt.counterTitle"));
  expect(view.product.title).toBe("Hisense 43″ Smart TV Wi-Fi");
  expect(view.product.lines).toEqual(["Wend Électronique · Pissy", "Neuf · quantité 1"]);
  expect(view.paid.label).toBe(tb("receipt.paidAtCounter"));
  expect(view.paid.amount).toBe("125\u202F000\u00A0F\u00A0CFA");
  expect(view.paid.rows).toEqual([
    { label: tb("receipt.paidOnline"), value: "0\u00A0F\u00A0CFA", testID: "receipt-paid-online" },
    { label: tb("receipt.fees"), value: "0\u00A0F\u00A0CFA", testID: "receipt-fees" },
    { label: tb("receipt.outstanding"), value: "0\u00A0F\u00A0CFA", testID: "receipt-outstanding" },
  ]);
  // No fee: nothing to say is already in the amount.
  expect(view.paid.included).toBeNull();
  // Heard as one, each amount in words.
  expect(view.paid.spoken).toContain(tb("receipt.paidAtCounter"));
  expect(view.paid.spoken).toContain(tb("receipt.outstanding"));
  expect(view.paid.spoken).not.toContain("\u202F");
  expect(row(view, "receipt-product")).toBe("Hisense 43″ Smart TV Wi-Fi");
  expect(row(view, "receipt-variant")).toBe("43 pouces · Smart TV · Wi-Fi · Full HD · neuf");
  expect(row(view, "receipt-quantity")).toBe("1");
  expect(row(view, "receipt-warranty")).toBe("6 mois");
  expect(row(view, "receipt-branch")).toBe("Wend Électronique · Pissy");
  expect(row(view, "receipt-handed-over")).toBe("3\u00A0décembre à 12\u00A0h");
  expect(row(view, "receipt-number")).toBe("A-3218");
  // F49's order: Produit, Variante, Quantité, Garantie, Boutique, Remise, Reçu.
  expect(view.rows.map((one) => one.testID)).toEqual([
    "receipt-product",
    "receipt-variant",
    "receipt-quantity",
    "receipt-warranty",
    "receipt-branch",
    "receipt-handed-over",
    "receipt-number",
  ]);
  expect(view.review).toEqual({ kind: "form" });
});

test("each fee by the offer's own label, in what was paid at the counter, and the receipt's warranty; none reads Sans garantie", () => {
  const view = receiptViewOf(labReceipt.withFees, READ_AT);
  if (!view) throw new Error("no receipt");
  // Part 5's F11: 125 000 F CFA for the television and 5 000 F CFA for its installation, all paid at
  // the counter, which says the fee is in it.
  expect(view.paid.amount).toBe("130\u202F000\u00A0F\u00A0CFA");
  expect(view.paid.included).toBe("Frais déjà inclus dans ce montant.");
  expect(view.paid.rows).toEqual([
    { label: tb("receipt.paidOnline"), value: "0\u00A0F\u00A0CFA", testID: "receipt-paid-online" },
    { label: "Frais · Installation", value: "5\u202F000\u00A0F\u00A0CFA", testID: "receipt-fee-0" },
    { label: tb("receipt.outstanding"), value: "0\u00A0F\u00A0CFA", testID: "receipt-outstanding" },
  ]);
  // Heard in the card's order, the sentence once, between the amount and the rows.
  expect(view.paid.spoken).toBe(
    [
      tb("receipt.spokenRow", { label: tb("receipt.paidAtCounter"), amount: spokenAmount(130_000) }),
      "Frais déjà inclus dans ce montant",
      tb("receipt.spokenRow", { label: tb("receipt.paidOnline"), amount: spokenAmount(0) }),
      tb("receipt.spokenRow", { label: "Frais · Installation", amount: spokenAmount(5_000) }),
      tb("receipt.spokenRow", { label: tb("receipt.outstanding"), amount: spokenAmount(0) }),
    ].join(". "),
  );
  // No « Frais » at 0 beside a fee that was paid.
  expect(view.paid.rows.map((one) => one.testID)).not.toContain("receipt-fees");
  expect(view.paid.spoken).toContain(
    tb("receipt.spokenRow", { label: "Frais · Installation", amount: spokenAmount(5_000) }),
  );
  expect(row(view, "receipt-warranty")).toBe("12 mois");

  const twoFees = {
    ...labReceipt.withFees,
    receipt: {
      ...labReceipt.withFees.receipt,
      warrantyMonths: 0,
      fees: [
        { label: "Frais de livraison", amount: 2_000 },
        { label: "Installation et réglage du téléviseur", amount: 5_000 },
      ],
    },
  };
  const two = receiptViewOf(twoFees, READ_AT);
  if (!two) throw new Error("no receipt");
  // A label that already says « Frais » is the shop's alone, never « Frais · Frais de livraison »; a
  // long one whole, as part 5's V02 draws it on two lines.
  expect(two.paid.rows.map((one) => one.label)).toEqual([
    tb("receipt.paidOnline"),
    "Frais de livraison",
    "Frais · Installation et réglage du téléviseur",
    tb("receipt.outstanding"),
  ]);
  expect(two.paid.included).toBe(tb("receipt.included"));
  // With an amount paid online, the counter's may not hold the fees: nothing says it does.
  const online = receiptViewOf(
    {
      ...labReceipt.withFees,
      receipt: { ...labReceipt.withFees.receipt, paidAtCounter: 100_000, paidOnline: 30_000 },
    },
    READ_AT,
  );
  expect(online?.paid.included).toBeNull();
  expect(online?.paid.spoken).not.toContain("Frais déjà inclus");
  expect(row(two, "receipt-warranty")).toBe(tb("compare.noWarranty"));
});

test("a yes-or-no attribute that says no is named with its value; without the shop's number, the reference", () => {
  const receipt = labReceipt.purchase.receipt;
  const purchase = {
    ...labReceipt.purchase,
    receipt: {
      ...receipt,
      product: {
        variant: {
          ...receipt.product.variant,
          attributes: [{ key: "wifi", label: "Wi-Fi", display: "Non", onCard: true, yes: false }],
        },
        condition: "used" as const,
      },
      counterReference: null,
    },
  };
  const view = receiptViewOf(purchase, READ_AT);
  if (!view) throw new Error("no receipt");
  expect(row(view, "receipt-variant")).toBe(
    `${tb("receipt.attributeOf", { label: "Wi-Fi", value: "Non" })} · d’occasion`,
  );
  expect(view.rows.find((one) => one.testID === "receipt-number")).toEqual({
    label: tb("receipt.reference"),
    value: "R3K8-4TXD",
    testID: "receipt-number",
  });
});

test("paid through the partner, the heading isn't « Payé en boutique »; no receipt, no view", () => {
  const online = { ...labReceipt.purchase, receipt: { ...labReceipt.purchase.receipt, paidOnline: 20_000 } };
  expect(receiptViewOf(online, READ_AT)?.heading).toBe(tb("receipt.otherTitle"));
  expect(receiptViewOf({ ...labReceipt.purchase, state: "ready", receipt: null }, READ_AT)).toBeNull();
});

test("F50: the review given, its five ratings apart, when, and nothing more to give", () => {
  const view = receiptViewOf(labReceipt.reviewed, Date.parse(labReceipt.reviewedAt));
  if (view?.review.kind !== "given") throw new Error("no review");
  const given = view.review.given;
  expect(given.meta.text).toBe(tb("receipt.review.meta", { date: "3\u00A0décembre à 12:10" }));
  // The public badge's month (FQ44), as part 5's F15 and F16 write it.
  expect(given.month).toBe("Décembre 2026");
  expect(given.rows.map((one) => one.value)).toEqual(["5 / 5", "5 / 5", "4 / 5", "5 / 5", "4 / 5"]);
  expect(given.rows.map((one) => one.label)).toEqual([
    "Respect du prix",
    "Conformité du produit",
    "Disponibilité",
    "Service",
    "Retrait",
  ]);
  expect(given.text).toBe("Produit conforme, retrait bien organisé.");
  expect(given.hidden).toBeNull();
  expect(given.response).toBeNull();

  const hidden = receiptViewOf(labReceipt.hidden, Date.parse(labReceipt.hiddenAt));
  expect(hidden?.review.kind === "given" ? hidden.review.given.hidden : null).toBe(tb("receipt.review.hidden"));
  const answered = receiptViewOf(labReceipt.answered, Date.parse(labReceipt.answeredAt));
  const response = answered?.review.kind === "given" ? answered.review.given.response : null;
  expect(response?.title.text).toBe(tb("receipt.review.response", { date: "3\u00A0décembre à 17:30" }));
  expect(response?.text).toContain("Wend Électronique");
});

test("a purchase that can't be reviewed says so in place of the form (FQ87); the scores' words", () => {
  expect(receiptViewOf(labReceipt.notReviewable, READ_AT)?.review).toEqual({
    kind: "none",
    line: tb("receipt.review.none"),
  });
  expect(chosenLine(undefined)).toBe(tb("receipt.review.choose"));
  expect(chosenLine(4)).toBe(tb("receipt.review.chosen", { score: "4" }));
  expect(scoreSpoken(3)).toBe("3 sur 5");
});

type Content = { examples?: Record<string, { value: unknown }> };
type Operation = { operationId?: string; responses?: Record<string, { content?: Record<string, Content> }> };

const collectedExample = () => {
  for (const methods of Object.values(openapi.paths as unknown as Record<string, Record<string, Operation>>)) {
    const operation = Object.values(methods).find((one) => one.operationId === "getPurchase");
    const examples = Object.values(operation?.responses?.["200"]?.content?.["application/json"]?.examples ?? {});
    const found = examples.map((one) => one.value).find((one) => (one as { state?: string }).state === "collected");
    if (found) return found as Record<string, unknown>;
  }
  throw new Error("no collected purchase in the contract's examples");
};

test("the receipt names the product, the quantity and the branch as they were at the handover, not as they are since (spec §14)", () => {
  const body = collectedExample();
  const receipt = body.receipt as { branch: { name: string; zone: { name: string } } };
  const renamed = {
    ...body,
    branch: { ...(body.branch as object), name: "Un autre nom", zone: { ...receipt.branch.zone, name: "Ailleurs" } },
  };
  expect(isPurchase(renamed)).toBe(true);
  if (!isPurchase(renamed)) return;
  const view = receiptViewOf(ownPurchase(renamed), Date.parse(renamed.server_time));
  if (!view) throw new Error("no receipt");
  const atHandover = `${receipt.branch.name} · ${receipt.branch.zone.name}`;
  expect(row(view, "receipt-branch")).toBe(atHandover);
  expect(view.product.lines[0]).toBe(atHandover);
  expect(JSON.stringify(view)).not.toContain("Un autre nom");
  expect(JSON.stringify(view)).not.toContain("Ailleurs");
});

test("the contract's receipt gives its warranty and its fees (the api lane's PR #203)", () => {
  const body = collectedExample();
  const receipt = body.receipt as { warranty_months: number; fees: { label: string; amount_xof: number }[] };
  expect(isPurchase(body)).toBe(true);
  if (!isPurchase(body)) return;
  const view = receiptViewOf(ownPurchase(body), Date.parse(body.server_time));
  if (!view) throw new Error("no receipt");
  expect(row(view, "receipt-warranty")).toBe(`${String(receipt.warranty_months)} mois`);
  expect(receipt.fees.length).toBeGreaterThan(0);
  expect(view.paid.rows.filter((one) => one.testID.startsWith("receipt-fee-")).map((one) => one.label)).toEqual(
    receipt.fees.map((fee) => tb("receipt.feeOf", { label: fee.label })),
  );
});

test("the purchase's month as the public pages write it; a month the contract can't give stays as read", () => {
  expect(monthWord("2026-12")).toBe("Décembre 2026");
  expect(monthWord("2027-01")).toBe("Janvier 2027");
  expect(monthWord("2026-08")).toBe("Août 2026");
  expect(monthWord("2026-13")).toBe("2026-13");
});
