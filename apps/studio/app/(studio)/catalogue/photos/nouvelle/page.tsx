// S02 / Photothèque's upload (cat §4.1, §4.2; ADR-046; T15), built from components: F25's "Ajouter
// une photo" leads here; F25 to F27 draw no upload (T50). The page itself reads nothing from the API:
// ./upload.tsx asks where to put the file and puts it there. Without the project's storage origin
// (SUPABASE_URL, src/config.ts storageOrigin) no upload is offered; a role other than an
// administrator's gets the refused state.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { storageOrigin } from "../../../../../src/config.ts";
import { sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CatalogSections } from "../../sections.tsx";
import { PhotoUpload } from "./upload.tsx";

export const metadata: Metadata = { title: t("photos.upload.title") };

export default async function NewPhotoPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [roles, badge] = await Promise.all([viewerRoles(), environmentBadge()]);
  const section = t("catalog.section");
  if (roles !== null && !allows(roles, "createStudioCatalogUpload")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="createStudioCatalogUpload" scope="page" roles={roles} />
      </>
    );
  }
  const back = (
    <Link className="link-button" href="/catalogue/photos" prefetch={false}>
      {t("photos.upload.back")}
    </Link>
  );
  return (
    <>
      <PageHead section={section} badge={badge} title={t("photos.upload.title")}>
        <p className="secondary">{t("photos.upload.sub")}</p>
      </PageHead>
      <CatalogSections current="photos" />
      {storageOrigin() === null ? (
        <StatusPanel tone="critical" title={t("photos.upload.unconfiguredTitle")} role="alert">
          <p>{t("photos.upload.unconfigured")}</p>
          <p className="secondary">{t("common.help")}</p>
          {back}
        </StatusPanel>
      ) : (
        <>
          <PhotoUpload />
          {back}
        </>
      )}
    </>
  );
}
