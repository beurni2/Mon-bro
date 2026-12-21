// While the page loads: a skeleton of its head and its period's choice and its figures that nothing can be pressed in
// (ux §22; handoff 0's "12 / Retours d'état" sheet), and the state in words for assistive technology.
import { t } from "../../../../src/strings.ts";
import { TabsBone } from "../../tabs-bone.tsx";

export default function Loading() {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{t("usage.measures.loading")}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone short" />
        <TabsBone />
        <span className="bone title" />
        <span className="bone half" />
      </div>
      {[0, 1, 2].map((item) => (
        <div key={item} className="card" aria-hidden="true">
          <span className="bone third" />
          <span className="bone wide" />
          <span className="bone wide" />
        </div>
      ))}
    </div>
  );
}
