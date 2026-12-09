// A verification document's card, as handoff 2's F39 and handoff 1's F52 draw it: what it proves,
// its branch, its type, size and when it came, never its contents (T13, T14). The dossier
// (./flow.tsx) adds "Consulter la pièce" under it; the reader (./document.tsx) shows it beside each step.
import { formatDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";

import type { VerificationBody } from "../../../../src/api.ts";
import { t } from "../../../../src/strings.ts";
import { sizeWords } from "../../../../src/verification.ts";
import { Icon } from "../../../icons.tsx";

/** The words for each file type the contract accepts (UploadContentType). */
const TYPE_KEY = { "application/pdf": "pdf", "image/jpeg": "jpeg", "image/png": "png" } as const;

/** A document's facts, never its contents (T13, T14): what it proves, its branch, its type, size
 * and when it came, as F39 and F52 draw the document card. */
export function DocumentCard({
  document: doc,
  today,
  level = 2,
  children,
}: {
  readonly document: VerificationBody["documents"][number];
  readonly today: string;
  readonly level?: 2 | 3;
  readonly children?: ReactNode;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  const id = `doc-${doc.id}`;
  return (
    <section className="card" aria-labelledby={id}>
      <div className="with-icon">
        <Icon name="document" />
        <Heading id={id} className="doc-title">
          {t(`verification.item.${doc.kind}`)}
        </Heading>
      </div>
      {doc.branch === undefined ? null : (
        <p className="secondary">
          {t("verification.dossier.branch", { name: doc.branch.name, zone: doc.branch.zone.name })}
        </p>
      )}
      <p className="secondary">
        {t("verification.dossier.docFacts", {
          type: t(`verification.type.${TYPE_KEY[doc.content_type]}`),
          size: sizeWords(doc.byte_size),
          time: formatDateTime(doc.uploaded_at, { now: today }),
        })}
      </p>
      <p className="secondary">{t("verification.dossier.protected")}</p>
      {children}
    </section>
  );
}
