// What a shop type does and doesn't do (F24's note, F43's; T65), beside the information pictogram.
// F43 titles it "Parcourir le catalogue", which Studio has no words for: the sentence says it.
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";

export function TypeNote() {
  return (
    <div className="panel compact status neutral with-icon">
      <Icon name="info" />
      <p>{t("catalog.shopTypes.note")}</p>
    </div>
  );
}
