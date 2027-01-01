// What Espace Pro's header says (src/screens/Pro.tsx `ProHeader`): « Maison Awa · Gounghin », the one place that names the
// shop on most pages (T20, ADR-108); its no-break spaces read as spaces.
import { screen } from "@testing-library/react-native";

/** The active branch's zone, « Gounghin ». */
export const proBranch = () => {
  const [name] = [screen.getByTestId("pro-branch").props.children as unknown].flat();
  return (String(name).split(" · ").at(-1) ?? "").replace(/[\s\u200a]+/gu, " ").trim();
};
