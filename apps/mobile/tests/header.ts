// What Espace Pro's header says (src/screens/Pro.tsx `ProHeader`), the one place that names the role and
// the branch on most pages (T20, ADR-067); its no-break spaces read as spaces.
import { screen } from "@testing-library/react-native";

const words = (testID: string) => {
  const children: unknown = screen.getByTestId(testID).props.children;
  return String(children)
    .replace(/[\s\u200a]+/gu, " ")
    .trim();
};

/** « Espace Pro · Responsable ». */
export const proMode = () => words("pro-mode");
/** The active branch's zone, « Gounghin ». */
export const proBranch = () => words("pro-branch");
