// The shop's own photos on their report's page (S04 / Détails signalés; ADR-104; T13, T14, T52): the small copies side by
// side, as they were when reported, each opening the whole photo apart, with no referrer. Their addresses are signed for
// this operator, so the page says until when they open. A photo that can't be drawn keeps its square and its name; where
// Studio can't use an address, one line says so and the rest of the page stands.
import { t } from "../../../../../../src/page-strings.ts";
import type { ReportPhoto } from "../../../../../../src/details-reports.ts";

export function Photos({
  count,
  photos,
  when,
}: {
  readonly count: number;
  /** Null: an address Studio can't use. */
  readonly photos: readonly ReportPhoto[] | null;
  readonly when: (at: string) => string;
}) {
  const [first] = photos ?? [];
  if (photos === null || first === undefined)
    return (
      <p className="strong">
        {t(count === 1 ? "details.report.photoUnavailable" : "details.report.photosUnavailable")}
      </p>
    );
  return (
    <div>
      <ul className="said-photos">
        {photos.map((photo, index) => (
          <li key={index}>
            <a
              href={photo.whole}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("details.report.photoLabel", { number: index + 1 })}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="square-image"
                src={photo.small}
                alt={t("details.report.photo", { number: index + 1 })}
                width={160}
                height={160}
                decoding="async"
                referrerPolicy="no-referrer"
              />
            </a>
          </li>
        ))}
      </ul>
      <p className="secondary">
        {t(count === 1 ? "details.report.photoUntil" : "details.report.photosUntil", {
          time: when(first.expiresAt),
        })}
      </p>
    </div>
  );
}
