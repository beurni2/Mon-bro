// S02 / Catégories et attributs, one category (studio §4.4, §6.4; cat §3.1; T64): what its draft
// changes from the version published, the attributes of the draft (the version a publication makes)
// or else of the version published, then its versions; beside them, what can be done with it
// (./actions-flow.tsx): publish the draft, or open the attributes' editor (./brouillon). The category
// is read with getStudioCategory, picked field by field before it reaches the page (src/schemas.ts
// pickedCategory, T9); the category it's in is named from the list, and left out when that couldn't
// be read. The times are the API's, written against its answer's Date header (T52). The page says
// what was just done (`?publiee=`, `?enregistre=`, `?cree=`) only when the category reads so, and
// once. A category holding an attribute of a type Studio doesn't know isn't shown, rather than shown
// as another. An id Studio wouldn't send, or a category the API doesn't show, is missing either way
// (T7); another role than an administrator's gets the refused state; a session the API no longer
// takes (401) is signed out at /deconnexion.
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
  stateWords,
  type PickedCategory,
  type StudioCategory,
} from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Facts, Lines } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CategoryActions, type Done } from "./actions-flow.tsx";
import { AttributeTable } from "./attribute-table.tsx";
import { startPublish } from "./publish.ts";

export const metadata: Metadata = { title: t("catalog.schemas.title") };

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
  const [read, list, roles] = await Promise.all([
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
  ]);

  if (read !== null && !read.ok && read.kind === "error" && read.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (read !== null && !read.ok && read.kind === "error" && read.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioCategory" scope="page" roles={roles} reference={read.error.request_id} />
      </>
    );
  }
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
        <PageHead title={t("catalog.schemas.notFoundTitle")} />
        <p>{t("catalog.schemas.notFound")}</p>
        {back}
      </>
    );
  }
  const category = read.ok ? pickedCategory(read.data) : null;
  if (!read.ok || category === null) {
    return (
      <>
        <PageHead title={t("catalog.schemas.oneUnavailableTitle")} />
        <StatusPanel tone="critical" title={t("catalog.schemas.oneUnavailableTitle")} role="alert">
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
  const parent = list.ok ? list.data.items.find((one) => one.id === category.parentId)?.name : undefined;
  const products =
    category.entries === 0
      ? t("catalog.schemas.productsNone")
      : category.entries === 1
        ? t("catalog.schemas.productsOne")
        : t("catalog.schemas.productsMany", { count: category.entries });
  return (
    <>
      <PageHead title={category.name}>
        <div className="head-line">
          {parent === undefined ? null : <p>{t("catalog.schemas.within", { name: parent })}</p>}
          <p>{products}</p>
          {stateWords(category).map((word) => (
            <p key={word} className="badge">
              {word}
            </p>
          ))}
        </div>
      </PageHead>
      <div className="record">
        <div className="record-main">
          {draft === null || published === null ? null : (
            <section className="stack" aria-labelledby="changes-title">
              <h2 id="changes-title">{t("catalog.schemas.changesTitle", { number: draft.number })}</h2>
              <Changes published={published} draft={draft} />
            </section>
          )}
          <section className="stack" aria-labelledby="attributes-title">
            <h2 id="attributes-title">
              {draft === null
                ? t("catalog.schemas.attributes")
                : t("catalog.schemas.attributesDraft", { number: draft.number })}
            </h2>
            {shown === null || shown.attributes.length === 0 ? (
              <p>{t("catalog.schemas.noAttributes")}</p>
            ) : (
              <AttributeTable attributes={shown.attributes} labelledBy="attributes-title" />
            )}
          </section>
        </div>
        <CategoryActions
          key={draft?.number ?? published?.number ?? 0}
          categoryId={category.id}
          version={category.version}
          published={published?.number ?? null}
          draft={draft?.number ?? null}
          canEdit={roles === null || allows(roles, "saveCategorySchemaDraft")}
          canPublish={roles === null || allows(roles, "publishCategorySchema")}
          done={doneOf(category, query, when)}
          initial={{ state: startPublish() }}
        />
        <section className="record-history stack" aria-labelledby="versions-title">
          <h2 id="versions-title">{t("catalog.schemas.versionsTitle")}</h2>
          <Facts
            facts={[
              published === null
                ? null
                : {
                    label: t("catalog.entries.entry.versionPublished"),
                    value: t("catalog.entries.entry.versionAt", {
                      number: published.number,
                      time: when(published.at),
                    }),
                  },
              draft === null
                ? null
                : {
                    label: t("catalog.entries.entry.versionDraft"),
                    value: t("catalog.entries.entry.versionAt", { number: draft.number, time: when(draft.at) }),
                  },
              { label: t("catalog.schemas.id"), value: <span className="reference">{category.id}</span> },
            ]}
          />
        </section>
      </div>
    </>
  );
}

/** What the draft changes from the version published, an attribute a line. */
function Changes({
  published,
  draft,
}: {
  readonly published: NonNullable<PickedCategory["published"]>;
  readonly draft: NonNullable<PickedCategory["draft"]>;
}) {
  const changes = schemaChanges(published.attributes, draft.attributes);
  return changes.length === 0 ? (
    <p>{t("catalog.schemas.change.none", { number: published.number })}</p>
  ) : (
    <Facts facts={changes.map(({ label, lines }) => ({ label, value: <Lines lines={lines} /> }))} />
  );
}

/** What was just done, when the category reads so: a version published, a draft saved, a category
 * created (nothing published, and the empty draft numbered 1 the API starts it with). */
function doneOf(
  category: PickedCategory,
  query: Readonly<Record<string, string | string[] | undefined>>,
  when: (at: string) => string,
): Done | null {
  const { published, draft } = category;
  if (published !== null && published.number === numberOf(query["publiee"])) {
    return {
      title: t("catalog.schemas.publishedTitle", { number: published.number }),
      words: t("catalog.schemas.publishedAt", { at: when(published.at) }),
    };
  }
  if (draft !== null && draft.number === numberOf(query["enregistre"])) {
    return { title: t("catalog.schemas.savedTitle"), words: t("catalog.schemas.saved") };
  }
  if (query["cree"] === "1" && published === null && draft?.number === 1 && draft.attributes.length === 0) {
    return { title: t("catalog.schemas.createdTitle"), words: t("catalog.schemas.created") };
  }
  return null;
}
