// While a term loads: a skeleton of the page's head, the term, its history and the retirement that
// nothing can be pressed in (ux §22; handoff 0's "12 / Retours d'état" sheet), and the state in words
// for assistive technology.
import { t } from "../../../../../src/strings.ts";
import { TabsBone } from "../../../tabs-bone.tsx";

export default function Loading() {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{t("vocabulary.term.loading")}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone short" />
        <TabsBone />
        <span className="bone title" />
        <span className="bone third" />
      </div>
      <div className="recordgrid" aria-hidden="true">
        <div className="card">
          <span className="bone half" />
          <span className="bone wide" />
          <span className="bone wide" />
        </div>
        <div className="card">
          <span className="bone wide" />
          <span className="bone wide" />
          <span className="bone half" />
        </div>
      </div>
    </div>
  );
}
