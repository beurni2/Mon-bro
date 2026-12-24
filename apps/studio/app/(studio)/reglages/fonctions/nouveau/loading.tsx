// While the new switch's places load: a skeleton of its form that nothing can be pressed in (ux §22), and
// the state in words for assistive technology.
import { t } from "../../../../../src/strings.ts";

export default function Loading() {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{t("switches.new.loading")}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone title" />
        <span className="bone half" />
      </div>
      {[0, 1, 2].map((item) => (
        <span key={item} className="bone third" aria-hidden="true" />
      ))}
    </div>
  );
}
