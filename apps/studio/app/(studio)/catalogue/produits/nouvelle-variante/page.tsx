// S02's new variant (cat §2.2; FQ53; T64), built from handoff 3's F18 (no frame draws a new entry):
// in the family the address names (`?famille=`), from F17's "Ajouter une variante" or F18's "Créer
// une autre entrée". The family is read (getStudioCatalogEntry) for its category and the values every
// variant states, shown read; the fields come from the category's published schema
// (../creation-flow.tsx). No family, an id Studio wouldn't send, an entry that isn't a family or one
// the API doesn't show, each says so with the way back; an archived family takes no new variant.
// For a shop's proposal (`?proposition=`, slice 4c: S02 / Approbation's "Préparer la variante dans
// l’éditeur"), the proposal is read too (getStudioCatalogProposal): without a family, the page
// offers its category's families (listStudioCatalog; ./proposal.tsx FamilyChoice); with one, the
// form starts from the proposal as it stands now (src/entry-form.ts proposalValues), its
// description beside it, and the creation opens the draft with the proposal kept, for the way back
// to its approval. A proposal Studio can't read, or one the API doesn't show, is missing (T7); one
// decided or withdrawn has nothing to prepare.
// Creating is an administrator's (cat §13.1): another role gets the refused state; a session the API
// no longer takes (401) is signed out.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { JSX } from "react";

import {
  call,
  type ApiErrorBody,
  type ApiResult,
  type CatalogEntryBody,
  type CatalogPageBody,
  type ProposalBody,
  type StudioCategoryListBody,
} from "../../../../../src/api.ts";
import { idOf, withinCategory } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { entryIdOf, titleOf } from "../../../../../src/entries.ts";
import { proposalValues, schemaOf } from "../../../../../src/entry-form.ts";
import { pickProposal } from "../../../../../src/proposal-pick.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { describedNow, statusWord } from "../../../../../src/submissions.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { createStateOf } from "../creation.ts";
import { CreationFlow } from "../creation-flow.tsx";
import {
  FamilyChoice,
  familyQueryOf,
  forProposalHref,
  preparable,
  proposalHref,
  proposalLine,
  ShopDescription,
} from "./proposal.tsx";

export const metadata: Metadata = { title: t("catalog.entries.create.pageVariant") };

const HERE = "/catalogue/produits/nouvelle-variante";
const BACK = "/catalogue/produits";

/** The API's refusal in an answer, or null for an answer, no answer or no request. */
const errorOf = (result: ApiResult<unknown> | null): ApiErrorBody | null =>
  result !== null && !result.ok && result.kind === "error" ? result.error : null;

interface Way {
  readonly href: string;
  readonly label: string;
}

export default async function NewVariantPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { famille, proposition, q } = await searchParams;
  const familyId = entryIdOf(famille);
  // The proposal, when the address names one; null for an id Studio wouldn't send.
  const proposalId = proposition === undefined ? undefined : idOf(proposition);
  const mock = await mockCookie();
  const [family, categories, read, roles, badge] = await Promise.all([
    familyId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(familyId)}`,
          token: session.access_token,
          mock,
        }),
    call<StudioCategoryListBody>("listStudioCategories", {
      method: "get",
      path: "/v1/studio/categories",
      token: session.access_token,
      mock,
    }),
    typeof proposalId === "string"
      ? call<ProposalBody>("getStudioCatalogProposal", {
          method: "get",
          path: `/v1/studio/catalog-proposals/${encodeURIComponent(proposalId)}`,
          token: session.access_token,
          mock,
        })
      : null,
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  const title = t("catalog.entries.create.titleVariant");
  const reads = [
    { operation: "getStudioCatalogProposal", error: errorOf(read) },
    { operation: "getStudioCatalogEntry", error: errorOf(family) },
    { operation: "listStudioCategories", error: errorOf(categories) },
  ] as const;
  if (reads.some((r) => r.error?.code === "UNAUTHENTICATED")) redirect("/deconnexion?motif=session");
  const forbidden = reads.find((r) => r.error?.code === "FORBIDDEN");
  if (forbidden !== undefined || (roles !== null && !allows(roles, "createCatalogVariant"))) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused
          operation={forbidden?.operation ?? "createCatalogVariant"}
          scope="page"
          roles={roles}
          {...(forbidden?.error == null ? {} : { reference: forbidden.error.request_id })}
        />
      </>
    );
  }

  const gone = (heading: string, body: string, ways: readonly Way[] = []) => (
    <>
      <PageHead section={section} badge={badge} title={heading} />
      <StatusPanel tone="neutral" title={heading}>
        <p>{body}</p>
        <div className="actions-row">
          {ways.map((way) => (
            <Link key={way.href} className="link-button" href={way.href} prefetch={false}>
              {way.label}
            </Link>
          ))}
          <Link className="link-button" href={BACK} prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </div>
      </StatusPanel>
    </>
  );
  const unavailable = (error: ApiErrorBody | null, retry: string) => (
    <>
      <PageHead section={section} badge={badge} title={title} />
      <StatusPanel tone="critical" title={t("catalog.entries.entry.unavailableTitle")} role="alert">
        {error === null ? (
          <p>{t("common.unavailable")}</p>
        ) : (
          <>
            <p>{t("common.refusedRequest")}</p>
            <p className="secondary">{t("common.reference", { reference: error.request_id })}</p>
          </>
        )}
        <p className="secondary">{t("common.help")}</p>
        <div className="actions-row">
          <Link className="link-button" href={retry} prefetch={false}>
            {t("common.retry")}
          </Link>
          <Link className="link-button" href={BACK} prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </div>
      </StatusPanel>
    </>
  );
  const plainHere = (id: string) => `${HERE}?famille=${encodeURIComponent(id)}`;

  // The proposal first, when the address names one: missing, unreadable, or nothing to prepare.
  let proposal: ProposalBody | null = null;
  if (proposalId !== undefined) {
    if (read === null || errorOf(read)?.code === "NOT_FOUND") {
      const plain =
        familyId === null ? [] : [{ href: plainHere(familyId), label: t("catalog.entries.create.withoutProposal") }];
      return gone(t("catalog.proposal.notFoundTitle"), t("catalog.proposal.notFound"), plain);
    }
    if (!read.ok) return unavailable(errorOf(read), forProposalHref(proposalId ?? "", familyId ?? undefined));
    // Only the fields the contract names go on (T9).
    proposal = pickProposal(read.data);
    if (!preparable(proposal.status)) {
      return gone(
        t("catalog.entries.create.proposalClosedTitle"),
        t("catalog.entries.create.proposalClosed", { status: statusWord(proposal.status) }),
        [{ href: proposalHref(proposal.id), label: t("catalog.entries.proposal.back") }],
      );
    }
  }
  const another: readonly Way[] =
    proposal === null ? [] : [{ href: forProposalHref(proposal.id), label: t("catalog.entries.create.chooseAnother") }];

  if (famille === undefined) {
    if (proposal === null) return gone(t("catalog.entries.create.noFamilyTitle"), t("catalog.entries.create.noFamily"));
    const words = familyQueryOf(q);
    return familyChoice(proposal, words, session.access_token, mock, categories, badge, unavailable, (reference) => (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioCatalog" scope="page" roles={roles} reference={reference} />
      </>
    ));
  }
  if (family === null || errorOf(family)?.code === "NOT_FOUND" || (family.ok && family.data.kind !== "family")) {
    return gone(t("catalog.entries.create.familyMissingTitle"), t("catalog.entries.create.familyMissing"), another);
  }
  if (!family.ok || !categories.ok) {
    const retry = proposal === null ? plainHere(familyId ?? "") : forProposalHref(proposal.id, familyId ?? undefined);
    return unavailable(errorOf(family) ?? errorOf(categories), retry);
  }
  const entry = family.data;
  if (entry.state === "archived") {
    return gone(t("catalog.entries.create.familyMissingTitle"), t("catalog.entries.create.familyArchived"), another);
  }
  const stated = entry.published ?? entry.draft;
  const locked = stated?.attributes ?? [];
  const schema = schemaOf(categories.data.items, entry.category_id);
  const line = t("catalog.entries.create.inFamily", { title: titleOf(entry), id: entry.id });
  if (proposal === null) {
    return (
      <CreationFlow
        kind="variant"
        parent={entry.id}
        schema={schema}
        locked={locked}
        line={line}
        badge={badge}
        category=""
        here={plainHere(entry.id)}
        initial={createStateOf(null)}
      />
    );
  }
  const described = describedNow(proposal);
  const start = proposalValues(described, proposal.condition, schema, locked);
  // A family of another category than the proposal's (a link made by hand, or one found elsewhere):
  // its schema is its own category's, and the form says so.
  const elsewhere = withinCategory(categories.data.items, described.category_id, entry.category_id) === false;
  const proposalCategory =
    categories.data.items.find((c) => c.id === described.category_id)?.name ?? described.category_id;
  return (
    <CreationFlow
      kind="variant"
      parent={entry.id}
      schema={schema}
      locked={locked}
      line={line}
      badge={badge}
      category=""
      here={forProposalHref(proposal.id, entry.id)}
      initial={createStateOf(null)}
      start={start.values}
      proposal={proposal.id}
      notice={[
        t("catalog.entries.create.prefilled", { id: proposal.id }),
        ...(elsewhere
          ? [t("catalog.entries.create.otherCategory", { title: titleOf(entry), category: proposalCategory })]
          : []),
      ]}
      cancel={proposalHref(proposal.id)}
      aside={
        <ShopDescription
          proposal={proposal}
          category={proposalCategory}
          left={start.left}
          differs={start.differs}
          barcode={start.barcode}
          family={entry.id}
        />
      }
    />
  );
}

/** "Choisir la famille de la variante": the families of the proposal's category (and its
 * subcategories, as listStudioCatalog reads `category_id`), the API's first page, or those its
 * words find (`?q=`). */
async function familyChoice(
  proposal: ProposalBody,
  words: string | null,
  token: string,
  mock: string | undefined,
  categories: ApiResult<StudioCategoryListBody>,
  badge: string | null,
  unavailable: (error: ApiErrorBody | null, retry: string) => JSX.Element,
  refused: (reference: string) => JSX.Element,
): Promise<JSX.Element> {
  const categoryId = describedNow(proposal).category_id;
  const query = new URLSearchParams({ kind: "family", category_id: categoryId });
  if (words !== null) query.set("q", words);
  const listed = await call<CatalogPageBody>("listStudioCatalog", {
    method: "get",
    path: `/v1/studio/catalog-entries?${query.toString()}`,
    token,
    mock,
  });
  if (!listed.ok) {
    const error = errorOf(listed);
    if (error?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (error?.code === "FORBIDDEN") return refused(error.request_id);
    return unavailable(error, forProposalHref(proposal.id));
  }
  const category = categories.ok
    ? (categories.data.items.find((c) => c.id === categoryId)?.name ?? t("catalog.entries.entry.categoryUnknown"))
    : categoryId;
  return (
    <>
      <PageHead section={t("catalog.section")} badge={badge} title={t("catalog.entries.create.forProposalTitle")}>
        <p className="secondary">{proposalLine(proposal)}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <FamilyChoice
            proposal={proposal}
            families={listed.data.items}
            more={listed.data.next_cursor !== undefined}
            category={category}
            categoriesRead={categories.ok}
            q={words}
          />
        </div>
        <div className="stack">
          <ShopDescription proposal={proposal} category={category} />
        </div>
      </div>
    </>
  );
}
