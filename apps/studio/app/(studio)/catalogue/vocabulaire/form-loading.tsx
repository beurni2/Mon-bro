// The term's form while it loads (./nouveau, ./[id]/modifier): a skeleton of the page's head, the
// term's fields and the reason that nothing can be pressed in (ux §22; handoff 0's "12 / Retours
// d'état" sheet), and the state in words for assistive technology.
import { t } from "../../../../src/strings.ts";
import { TabsBone } from "../../tabs-bone.tsx";

export function FormLoading() {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{t("vocabulary.form.loading")}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone short" />
        <TabsBone />
        <span className="bone title" />
      </div>
      <div className="recordgrid" aria-hidden="true">
        <div className="card">
          <span className="bone half" />
          <span className="bone wide" />
          <span className="bone half" />
          <span className="bone wide" />
        </div>
        <div className="card">
          <span className="bone half" />
          <span className="bone wide" />
          <span className="bone wide" />
        </div>
      </div>
    </div>
  );
}
