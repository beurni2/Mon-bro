// A shop's branches on its page (studio §7.3; spec §18, §21; T6, T9, T13, T16), on the server: each
// under its own name when there are several, never one's address, products or team with another's. Where
// it is and when it's open; whether guests see it; how many products it registers; and who may act there
// besides the owner: their role, their number's last two digits and what the role lets them do. A shop
// may register products and invite its team before Studio lets it in: until then the last two are said
// where there is something to say. Under
// them, the ways to more: its public page once there is one, its products (./produits/), its own check when
// it was added since the shop's file was sent (../adresses/), and the reviews reported about it for a role
// that reads them. Never a price, a quantity, an offer or a name.
import Link from "next/link";

import { checkHref } from "../../../../src/branch-checks.ts";
import { reviewQueueHref } from "../../../../src/review-reports.ts";
import { allows, type StudioRole } from "../../../../src/roles.ts";
import {
  accessLine,
  branchName,
  EVERY_PRODUCT,
  productsHref,
  productsLine,
  publicPage,
  type ShopBranch,
  type ShopPlace,
  type TeamMember,
} from "../../../../src/shops.ts";
import { t } from "../../../../src/page-strings.ts";
import { maskedPhone } from "../../../../src/verification.ts";
import { Facts } from "../../facts.tsx";
import { Hours } from "../../hours.tsx";

export function ShopBranches({
  shop,
  letIn,
  branches,
  at,
  site,
  roles,
  when,
}: {
  readonly shop: string;
  /** Studio approved the shop, with a restriction or without. */
  readonly letIn: boolean;
  readonly branches: readonly ShopBranch[];
  /** Where the list of shops was, for the way back. */
  readonly at: ShopPlace;
  /** The public site's address, when Studio knows it. */
  readonly site: string | null;
  readonly roles: readonly StudioRole[] | null;
  readonly when: (time: string) => string;
}) {
  const several = branches.length > 1;
  const sells = ({ products }: ShopBranch) => letIn || productsLine(products) !== null;
  const hasTeam = ({ team }: ShopBranch) => letIn || team.length > 0;
  const busy = branches.some((entry) => sells(entry) || hasTeam(entry));
  const readsReports = roles === null || allows(roles, "listStudioReviewReports");
  const decides = roles === null || allows(roles, "decideBranchCheck");
  return (
    <section className="stack" aria-labelledby="address-title">
      <h2 id="address-title">{t(busy ? "shops.page.activityTitle" : "shops.page.addressTitle")}</h2>
      {branches.length === 0 ? <p>{t("shops.page.noBranch")}</p> : null}
      {branches.map((entry) => {
        const { branch, published, team } = entry;
        const { check_state: check } = branch;
        const name = branchName(branch);
        const page = publicPage(site, entry);
        // Which branch a link is about, for whoever hears the link alone.
        const of = several ? (
          <span className="visually-hidden"> {t("shops.page.ofBranch", { branch: name })}</span>
        ) : null;
        const ways = [
          page === null ? null : (
            <a key="page" className="link-button" href={page} target="_blank" rel="noopener noreferrer">
              <span>
                {t("shops.page.openPublic")}
                {of}
                <span className="visually-hidden"> {t("verification.dossier.newWindow")}</span>
              </span>
            </a>
          ),
          sells(entry) ? (
            <Link
              key="products"
              className="link-button"
              href={productsHref(shop, branch.id, EVERY_PRODUCT, at)}
              prefetch={false}
            >
              <span>
                {t("shops.page.openProducts")}
                {of}
              </span>
            </Link>
          ) : null,
          check === undefined || check === "to_send" ? null : (
            <Link
              key="check"
              className="link-button"
              href={checkHref(branch.id, { state: check, cursor: null })}
              prefetch={false}
            >
              <span>
                {t(check === "submitted" && decides ? "branchCheck.shop.examine" : "branchCheck.shop.open")}
                {of}
              </span>
            </Link>
          ),
          published && readsReports ? (
            <Link
              key="reports"
              className="link-button"
              href={reviewQueueHref({ state: "all", branch: branch.id })}
              prefetch={false}
            >
              <span>
                {t("shops.page.openReports")}
                {of}
              </span>
            </Link>
          ) : null,
        ].filter((way) => way !== null);
        return (
          <div key={branch.id} className="branch">
            {several ? <h3>{name}</h3> : null}
            <Facts
              facts={[
                // Its zone is with its name, in the title or above.
                { label: t("shops.page.locality"), value: branch.locality.name },
                { label: t("verification.dossier.address"), value: branch.address },
                branch.landmark === undefined
                  ? null
                  : { label: t("verification.dossier.landmark"), value: branch.landmark },
                { label: t("verification.dossier.hours"), value: <Hours hours={branch.hours} /> },
                {
                  label: t("shops.page.publicPage"),
                  value: t(`shops.page.publicState.${published ? (entry.standing ?? "verified") : "none"}`),
                },
                // Added since the shop's file was sent, it's checked by itself, and isn't on line before (FQ146).
                check === undefined || (check === "approved" && published)
                  ? null
                  : {
                      label: t("branchCheck.shop.check"),
                      value: t(check === "to_send" ? "branchCheck.shop.toSend" : `verification.status.${check}`),
                    },
                sells(entry)
                  ? {
                      label: t("shops.page.products"),
                      value: productsLine(entry.products) ?? t("shops.page.noProducts"),
                    }
                  : null,
                hasTeam(entry)
                  ? {
                      label: t("shops.page.team"),
                      value:
                        team.length === 0
                          ? t("shops.page.ownerOnly")
                          : team.map((member) => <Member key={member.grant_id} member={member} when={when} />),
                    }
                  : null,
              ]}
            />
            {ways.length === 0 ? null : <div className="fact-actions">{ways}</div>}
          </div>
        );
      })}
    </section>
  );
}

/** "Responsable · +226 •• •• •• 27", what the role lets them do, and when it isn't for good: an
 * invitation not accepted, which lets nobody in yet, or an end. */
function Member({ member, when }: { readonly member: TeamMember; readonly when: (time: string) => string }) {
  return (
    <span className="member">
      <span className="block">
        {t("shops.page.member", {
          role: t(`shops.page.role.${member.role}`),
          phone: maskedPhone(member.phone_suffix),
        })}
      </span>
      {member.capabilities.length === 0 ? null : <span className="secondary block">{accessLine(member)}</span>}
      {member.status === "active" ? null : <span className="secondary block">{t("shops.page.invited")}</span>}
      {member.expires_at === undefined ? null : (
        <span className="secondary block">{t("shops.page.until", { time: when(member.expires_at) })}</span>
      )}
    </span>
  );
}
