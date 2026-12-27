// A case's private files (T14): links signed for this operator, with when they stop working. Studio's
// CSP shows no picture from another origin, so a link, opened apart with no referrer, is all the page holds.
import type { ReactNode } from "react";

import type { Evidence } from "../../../../../src/cases.ts";
import { t } from "../../../../../src/page-strings.ts";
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
    <>
      <ul className="evidence">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <FileLink file={photo} label={t(whose, { number: index + 1 })}>
              <Icon name="photo" />
              {t("cases.case.evidenceLink", { number: index + 1 })}
            </FileLink>
          </li>
        ))}
      </ul>
      <LinksUntil files={photos} when={when} />
    </>
  );
}

/** Until when a list's links work, said once: they're all signed for the same answer. */
export function LinksUntil({
  files,
  when,
}: {
  readonly files: readonly Pick<Evidence, "expiresAt">[];
  readonly when: (at: string) => string;
}) {
  const [first] = files;
  if (first === undefined) return null;
  return (
    <p className="secondary">
      {t(files.length === 1 ? "cases.case.evidenceUntil" : "cases.case.evidenceUntilMany", {
        time: when(first.expiresAt),
      })}
    </p>
  );
}

export function FileLink({
  file,
  label,
  children,
}: {
  readonly file: Pick<Evidence, "url">;
  /** Its whole name for assistive technology, with where it opens, or that it's saved. */
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <a className="link-button" href={file.url} target="_blank" rel="noopener noreferrer" aria-label={label}>
      {children}
    </a>
  );
}
