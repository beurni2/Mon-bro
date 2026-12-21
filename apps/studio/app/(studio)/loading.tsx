// While the overview loads: a skeleton of its head, tiles and card that nothing can be pressed in
// (ux §22; handoff 0's "12 / Retours d'état" sheet, "Chargement · squelette de liste"; F47's
// layout), and the state in words for assistive technology.
import { t } from "../../src/strings.ts";
import { TabsBone } from "./tabs-bone.tsx";

export default function Loading() {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{t("overview.loading")}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone short" />
        <TabsBone />
        <span className="bone title" />
        <span className="bone short" />
      </div>
      <div className="tiles" aria-hidden="true">
        {[0, 1].map((tile) => (
          <div key={tile} className="card">
            <span className="bone half" />
            <span className="bone title short" />
            <span className="bone third" />
          </div>
        ))}
      </div>
      <div className="card market" aria-hidden="true">
        <span className="bone half" />
        <span className="bone wide" />
        <span className="bone third" />
      </div>
    </div>
  );
}
