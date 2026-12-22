// S02 / Schémas de catégorie, one category (handoff 3's F23; cat §3.1; T64): the tree with the
// category marked (listStudioCategories), "Versions du schéma" (the version published, "active", and
// the draft, "brouillon", with their times), the attributes of the draft (the version a publication
// makes) or else of the version published, what the draft changes from it, and its publication
// (./publish-flow.tsx). "Modifier le brouillon", or "Préparer la version N" when there's no draft,
// opens the editor (./brouillon). The category is read with getStudioCategory, picked field by field
// before it reaches the page (src/schemas.ts pickedCategory, T9); the times are the API's, written
// against its answer's Date header (T52). The page says what was just done (`?publiee=`,
// `?enregistre=`, `?cree=`) only when the category reads so, and once (./forget-done.tsx). A category
// holding an attribute of a type Studio doesn't know isn't shown, rather than shown as another. An id Studio wouldn't send, or a category
// the API doesn't show, is missing either way (T7); another role than an administrator's gets the
// refused state; a session the API no longer takes (401) is signed out at /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import {
  categoryIdOf,
  pickedCategory,
  schemaChanges,
  treeOf,
  type PickedCategory,
  type StudioCategory,
} from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CategoryTree } from "../tree.tsx";
import { ForgetDone } from "./forget-done.tsx";
import { startPublish } from "./publish.ts";
import { PublishFlow } from "./publish-flow.tsx";
import { SchemaTable } from "./schema-table.tsx";

export const metadata: Metadata = { title: t("catalog.schemas.pageTitle") };

const NUMBER = /^[1-9][0-9]{0,8}$/u;
const numberOf = (value: string | string[] | undefined): number | null =>
  typeof value === "string" && NUMBER.test(value) ? Number(value) : null;

export default async function CategoryPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const categoryId = categoryIdOf(id);
  const mock = await mockCookie();
  const token = session.access_token;
  const [read, list, roles, badge] = await Promise.all([
    categoryId === null
      ? null
      : call<StudioCategory>("getStudioCategory", {
          method: "get",
          path: `/v1/studio/categories/${encodeURIComponent(categoryId)}`,
          token,
          mock,
        }),
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  const title = t("catalog.schemas.title");

  if (read !== null && !read.ok && read.kind === "error" && read.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (read !== null && !read.ok && read.kind === "error" && read.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="getStudioCategory" scope="page" roles={roles} reference={read.error.request_id} />
      </>
    );
  }
  // "Dernière actualisation" from the answer read (T52), once there's one to show.
  const head = (answeredAt?: string) => (
    <PageHead section={section} badge={badge} title={title}>
      <p className="secondary">{t("catalog.schemas.sub")}</p>
      {answeredAt === undefined ? null : (
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}</p>
      )}
    </PageHead>
  );
  const back = (
    <Link className="link-button" href="/catalogue/schemas" prefetch={false}>
      {t("catalog.schemas.back")}
    </Link>
  );
  if (
    read === null ||
    (!read.ok && read.kind === "error" && read.error.code === "NOT_FOUND") ||
    (read.ok && read.data.id !== categoryId)
  ) {
    return (
      <>
        {head()}
        <StatusPanel tone="neutral" title={t("catalog.schemas.notFoundTitle")}>
          <p>{t("catalog.schemas.notFound")}</p>
          {back}
        </StatusPanel>
      </>
    );
  }
  const category = read.ok ? pickedCategory(read.data) : null;
  if (!read.ok || category === null) {
    return (
      <>
        {head()}
        <StatusPanel tone="critical" title={t("catalog.schemas.unavailableTitle")} role="alert">
          {!read.ok && read.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: read.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={`/catalogue/schemas/${encodeURIComponent(id)}`} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = read.answeredAt;
  const when = (at: string) => formatDateTime(at, { now: now ?? at });
  const { published, draft } = category;
  const shown = draft ?? published;
  const canEdit = roles === null || allows(roles, "saveCategorySchemaDraft");
  const canPublish = roles === null || allows(roles, "publishCategorySchema");
  return (
    <>
      {head(now)}
      <Done category={category} query={query} when={when} />
      <div className="recordgrid">
        <div className="stack">
          <CategoryTree nodes={list.ok ? treeOf(list.data.items) : null} current={category.id} />
          <section className="card" aria-labelledby="versions-title">
            <h2 id="versions-title" className="card-lead">
              {t("catalog.schemas.versionsTitle", { name: category.name })}
            </h2>
            <dl className="rows">
              {published === null ? (
                <div className="row">
                  <dt>{t("catalog.schemas.noVersion")}</dt>
                  <dd />
                </div>
              ) : (
                <div className="row">
                  <dt>{t("catalog.schemas.versionActive", { number: published.number })}</dt>
                  <dd>{when(published.at)}</dd>
                </div>
              )}
              {draft === null ? null : (
                <div className="row">
                  <dt>{t("catalog.schemas.versionDraft", { number: draft.number })}</dt>
                  <dd>{when(draft.at)}</dd>
                </div>
              )}
            </dl>
            <p className="secondary">{t("catalog.schemas.versionsNote")}</p>
            <p className="secondary">{t("catalog.schemas.entriesNote")}</p>
          </section>
        </div>
        <div className="stack">
          {shown === null ? (
            <p className="notice">{t("catalog.schemas.noAttributes")}</p>
          ) : (
            <SchemaTable version={shown} draft={draft !== null} />
          )}
          {canEdit ? (
            <Link
              className="secondary-button"
              href={`/catalogue/schemas/${encodeURIComponent(category.id)}/brouillon`}
              prefetch={false}
            >
              {draft === null
                ? t("catalog.schemas.prepare", { number: (published?.number ?? 0) + 1 })
                : t("catalog.schemas.edit")}
            </Link>
          ) : null}
          {draft === null ? null : (
            <section className="card" aria-labelledby="changes-title">
              <h2 id="changes-title" className="card-lead">
                {t("catalog.schemas.changesTitle", { number: draft.number })}
              </h2>
              <Changes category={category} />
            </section>
          )}
          {canPublish ? (
            <PublishFlow
              key={draft?.number ?? published?.number ?? 0}
              categoryId={category.id}
              version={category.version}
              draft={draft?.number ?? null}
              roles={roles}
              initial={{ state: startPublish() }}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}

/** What the draft changes from the version published, one line each. */
function Changes({ category }: { readonly category: PickedCategory }) {
  const { published, draft } = category;
  if (draft === null) return null;
  const lines = schemaChanges(published?.attributes ?? null, draft.attributes);
  if (lines.length === 0 && published !== null) {
    return <p>{t("catalog.schemas.change.none", { number: published.number })}</p>;
  }
  return (
    <ul className="plain-list">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** What was just done, when the category reads so: a version published, a draft saved, a category
 * created. */
function Done({
  category,
  query,
  when,
}: {
  readonly category: PickedCategory;
  readonly query: Readonly<Record<string, string | string[] | undefined>>;
  readonly when: (at: string) => string;
}) {
  const publishedNumber = numberOf(query["publiee"]);
  const savedNumber = numberOf(query["enregistre"]);
  const { published, draft } = category;
  const forget = <ForgetDone href={`/catalogue/schemas/${encodeURIComponent(category.id)}`} />;
  if (publishedNumber !== null && published !== null && published.number === publishedNumber) {
    return (
      <div role="status">
        {forget}
        <CircleCard
          id="done-title"
          icon="check"
          tone="confirmed"
          title={t("catalog.schemas.publishedTitle", { number: publishedNumber })}
        >
          <p>{t("catalog.schemas.publishedAt", { at: when(published.at) })}</p>
          <p className="secondary">{t("catalog.schemas.publishedKept")}</p>
        </CircleCard>
      </div>
    );
  }
  if (savedNumber !== null && draft !== null && draft.number === savedNumber) {
    return (
      <div role="status">
        {forget}
        <CircleCard id="done-title" icon="check" tone="confirmed" title={t("catalog.schemas.savedTitle")}>
          <p>{t("catalog.schemas.saved", { number: savedNumber })}</p>
        </CircleCard>
      </div>
    );
  }
  // Just created: nothing published, and the empty draft numbered 1 the API starts it with.
  if (query["cree"] === "1" && published === null && draft?.number === 1 && draft.attributes.length === 0) {
    return (
      <div role="status">
        {forget}
        <CircleCard id="done-title" icon="check" tone="confirmed" title={t("catalog.schemas.createdTitle")}>
          <p>{t("catalog.schemas.created")}</p>
        </CircleCard>
      </div>
    );
  }
  return null;
}
