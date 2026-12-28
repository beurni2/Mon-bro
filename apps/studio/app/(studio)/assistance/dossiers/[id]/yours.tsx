// A page of one step on a case, for whoever has a part in the case's money (FQ150): another person does it, and the way
// back to the case.
import Link from "next/link";

import { t } from "../../../../../src/page-strings.ts";
import type { YourPart } from "../../../../../src/reading.ts";
import { AnotherPerson } from "../../../another-person.tsx";
import { PageHead } from "../../../head.tsx";

export function CaseOfYours({
  title,
  part,
  back,
}: {
  readonly title: string;
  readonly part: YourPart;
  readonly back: string;
}) {
  return (
    <>
      <PageHead title={title} />
      <AnotherPerson to="case" part={part}>
        <Link className="secondary-button" href={back} prefetch={false}>
          {t("cases.decide.toCase")}
        </Link>
      </AnotherPerson>
    </>
  );
}
