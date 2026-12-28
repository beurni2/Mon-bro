// What a screen reader says of an amount, wherever it's shown (src/ui/aloud.ts; T48, ux §22), and « de » before a name
// that starts with a vowel (src/copy/index.ts; T47).
import { formatAmount, formatAmountShort } from "@monbro/domain/format";
import { render, screen } from "@testing-library/react-native";

import { fill, tp } from "../src/copy/index.ts";
import { aloud } from "../src/ui/aloud.ts";
import { Button } from "../src/ui/Button.tsx";
import { ActionCard, Rows } from "../src/ui/Card.tsx";
import { CheckRow, Chip, RadioRow } from "../src/ui/Choice.tsx";
import { RowLink } from "../src/ui/RowLink.tsx";
import { TextField } from "../src/ui/TextField.tsx";
import { Timeline } from "../src/ui/Timeline.tsx";
import { Txt } from "../src/ui/Txt.tsx";

const noop = () => undefined;

test("an amount as written is said in figures and « francs CFA »", () => {
  expect(aloud(formatAmount(1_250_000))).toBe("1250000 francs CFA");
  expect(aloud(formatAmount(1))).toBe("1 franc CFA");
  expect(aloud(formatAmountShort(3_000))).toBe("3000 francs CFA");
  expect(aloud(`Sac de 25 kg, ${formatAmount(15_000)}, 2 en stock`)).toBe("Sac de 25 kg, 15000 francs CFA, 2 en stock");
  expect(aloud(`De ${formatAmount(9_000)} à ${formatAmount(10_500)}`)).toBe("De 9000 francs CFA à 10500 francs CFA");
  // The unit alone: a field's, or a sentence's.
  expect(aloud("Budget total, F\u00A0CFA")).toBe("Budget total, francs CFA");
  expect(aloud("Saisissez un prix entier en F CFA.")).toBe("Saisissez un prix entier en francs CFA.");
  // Nothing else changes.
  expect(aloud("Boutique 12 F, Rue 13.12")).toBe("Boutique 12 F, Rue 13.12");
  expect(aloud("Pour 25\u00A0Foyers")).toBe("Pour 25\u00A0Foyers");
});

test("a text, a row and a button that show an amount say it so, and one that says its own words keeps them", async () => {
  const written = {
    text: `Ton budget : ${formatAmount(150_000)}`,
    plain: "Bonjour",
    own: "Autre chose",
    row: { label: "Payé en ligne", value: formatAmount(0), testID: "row" },
    button: `Je participe · ${formatAmountShort(3_000)}`,
  };
  await render(
    <>
      <Txt testID="text">{written.text}</Txt>
      <Txt testID="plain">{written.plain}</Txt>
      <Txt testID="own" accessibilityLabel={written.own}>
        {formatAmount(5)}
      </Txt>
      <Rows rows={[written.row]} />
      <Button label={written.button} onPress={noop} testID="button" />
    </>,
  );
  const said = (id: string) => (screen.getByTestId(id).props as { accessibilityLabel?: string }).accessibilityLabel;
  expect(said("text")).toBe("Ton budget : 150000 francs CFA");
  expect(screen.getByTestId("text")).toHaveTextContent(written.text);
  expect(said("plain")).toBeUndefined();
  expect(said("own")).toBe("Autre chose");
  expect(said("row")).toBe("Payé en ligne, 0 franc CFA");
  expect(said("button")).toBe("Je participe · 3000 francs CFA");
});

test("so do a choice, a line or a card that opens, a field and a history", async () => {
  const price = `Prix confirmé, ${formatAmount(9_800)}`;
  const line = `Total ${formatAmount(9_800)}`;
  const tried = { price, line, unit: "F\u00A0CFA", other: "Bonjour", empty: "" };
  const step = { title: price, when: { text: "Hier", spoken: "Hier" }, lines: [line], done: true };
  const words = { done: "Étape terminée", now: "Étape en cours" };
  await render(
    <>
      <CheckRow label={price} checked onPress={noop} testID="check" />
      <RadioRow label={price} line={line} checked onPress={noop} testID="radio" />
      <Chip label={price} checked onPress={noop} testID="chip" />
      <RowLink title={tried.other} line={line} onPress={noop} testID="line" />
      <ActionCard title={tried.other} line={line} onPress={noop} testID="card" />
      <TextField label={price} value={tried.empty} onChange={noop} suffix={tried.unit} hint={line} testID="field" />
      <Timeline steps={[step]} words={words} testID="history" />
    </>,
  );
  const props = (id: string) =>
    screen.getByTestId(id).props as { accessibilityLabel?: string; accessibilityHint?: string };
  const [said, under] = ["Prix confirmé, 9800 francs CFA", "Total 9800 francs CFA"];
  expect(props("check").accessibilityLabel).toBe(said);
  expect(props("radio").accessibilityLabel).toBe(`${said}, ${under}`);
  expect(props("chip").accessibilityLabel).toBe(said);
  expect(props("line").accessibilityLabel).toBe(`Bonjour. ${under}`);
  expect(props("card").accessibilityLabel).toBe(`Bonjour. ${under}`);
  expect(props("field")).toMatchObject({ accessibilityLabel: `${said}, francs CFA`, accessibilityHint: under });
  expect(props("history-0").accessibilityLabel).toContain(`Hier. ${under}`);
});

test("« de » before a vowel is « d’ », accents and capitals too, and stays « de » before anything else", () => {
  expect(tp("staff.seeRights", { name: "Awa" })).toBe("Voir les droits d’Awa");
  expect(tp("staff.askTitle", { name: "Issa" })).toBe("Retirer l’accès d’Issa\u00A0?");
  expect(tp("staff.seeRights", { name: "Salif" })).toBe("Voir les droits de Salif");
  expect(fill("Boutique de {name}", { name: "Électronique 2000" })).toBe("Boutique d’Électronique 2000");
  expect(fill("De {least} à {most}", { least: 5, most: 10 })).toBe("De 5 à 10");
  expect(fill("De {name}", { name: "Awa" })).toBe("D’Awa");
  expect(fill("Le monde {name}, à côté de {name}", { name: "Awa" })).toBe("Le monde Awa, à côté d’Awa");
  // « de » at the end of another word isn't « de ».
  expect(fill("Commande {name}", { name: "Awa" })).toBe("Commande Awa");
  expect(fill("Remède {name}", { name: "Awa" })).toBe("Remède Awa");
});
