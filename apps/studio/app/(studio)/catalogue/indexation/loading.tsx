// While the indexing jobs load: a skeleton of the page's head and its list that nothing can be pressed in
// (ux §22; studio §14.2), and the state in words for assistive technology.
import { t } from "../../../../src/strings.ts";

export default function Loading() {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{t("indexing.loading")}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone title" />
        <span className="bone third" />
      </div>
      <div className="card" aria-hidden="true">
        <span className="bone wide" />
        <span className="bone wide" />
        <span className="bone wide" />
        <span className="bone half" />
      </div>
    </div>
  );
}
