// A case's private files (T14): links signed for this operator, each with when it stops working. Studio's
// CSP shows no picture from another origin, so a link, opened apart with no referrer, is all the page holds.
import type { ReactNode } from "react";

import type { Evidence } from "../../../../../src/cases.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";

export function PhotoLinks({
  photos,
  whose = "cases.case.evidenceLabel",
  when,
}: {
  readonly photos: readonly Evidence[];
  /** Each link's whole name: the shop's say so, since both sides may have a « Photo 1 ». */
  readonly whose?: "cases.case.evidenceLabel" | "cases.shop.photoLabel";
  readonly when: (at: string) => string;
}) {
  return (
    <ul className="evidence">
      {photos.map((photo, index) => (
        <li key={photo.id}>
          <FileLink file={photo} label={t(whose, { number: index + 1 })} until={when(photo.expiresAt)}>
            <Icon name="photo" />
            {t("cases.case.evidenceLink", { number: index + 1 })}
          </FileLink>
        </li>
      ))}
    </ul>
  );
}

export function FileLink({
  file,
  label,
  until,
  children,
}: {
  readonly file: Pick<Evidence, "url">;
  /** Its whole name for assistive technology, with where it opens. */
  readonly label: string;
  readonly until: string;
  readonly children: ReactNode;
}) {
  return (
    <>
      <a className="link-button" href={file.url} target="_blank" rel="noopener noreferrer" aria-label={label}>
        {children}
      </a>
      <span className="secondary">{t("cases.case.evidenceUntil", { time: until })}</span>
    </>
  );
}
