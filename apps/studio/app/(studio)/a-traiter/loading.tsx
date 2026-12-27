// While the queues load: the title's place and two groups of lines, nothing to press (ux §22), and
// the state in words for assistive technology.
import { t } from "../../../src/page-strings.ts";

export default function Loading() {
  return (
    <div className="loading" role="status">
      <p className="visually-hidden">{t("overview.loading")}</p>
      <div className="page-head" aria-hidden="true">
        <span className="bone title" />
        <span className="bone half" />
      </div>
      {[0, 1].map((group) => (
        <div key={group} className="work-group" aria-hidden="true">
          <span className="bone short" />
          <ul>
            {[0, 1].map((row) => (
              <li key={row} className="work-row">
                <span className="bone half" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
