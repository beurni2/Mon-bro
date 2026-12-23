// M05 · Demandes, Espace Pro's second tab (spec §5, §18; cat §7, §8.1; ai §7.2; ux §16, M05;
// docs/plans/stage-2-app-pro-demandes.md), as handoff 3's part 2 draws it:
// - F16 · Liste: the role under the header, the branch's zone with its pin, F16's line, and one card
//   per lead: the product, the quantity, the condition, the required attributes and the expiry, then
//   the branch's registered product it matched, its catalog photo labelled (or the labelled
//   placeholder, FQ56), then "Voir cette demande". No budget, buyer name or phone exists here (T8);
//   the request's short reference badge comes first, as F16's « Recherche RCH-4827 » (FQ48).
// - F17 · Détail, F18 · À reconfirmer, F19 · Expirée, F20 · Déjà répondu and F21 · Demande close,
//   by the state the flow gives (src/pro/leadWords.ts `leadPageOf`).
// Handoff 4's part 6 draws the list again (F09, F10): each card whole, its button in it; what isn't a
// plain open lead (the branch's offer, a pause, a lead that ended, FQ69) says so on the badge, the
// reference then a line under it. It draws a request in pause (F11) and one the branch may not read
// (F12), and the detail's two actions together in the dock (R01).
// Every word and state comes from the flow (src/pro/LeadsFlow.tsx); these screens only draw it.
import type { ReactNode } from "react";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Rows, StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { HANG, Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { CardHead, type CardView } from "./Products.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";
import { useReportParts, type ReportItemView } from "./Report.tsx";

/** A line as a screen shows it and as a screen reader hears it. */
export type Said = { text: string; spoken: string };

/** A date as a screen shows it and as a screen reader hears it (T4). */
export type When = Said;

export type Row = { label: string; value: string; testID?: string };

/** One of the branch's registrations a lead matched: its variant's card, and what Mes produits says
 * of the registration when it's known. */
export type MatchView = CardView & {
  registration: string;
  alternative: boolean;
  rows: Row[];
};

/** A lead as F16's card shows it. */
export type LeadCardView = {
  id: string;
  /** F16's « Recherche RCH7-K4TX » (FQ48). */
  reference: Said;
  title: string;
  /** What isn't a plain open lead: the branch's offer, a pause, a lead that ended. */
  badge: string | null;
  rows: Row[];
  expires: When;
  matches: MatchView[];
};

/** The request as the detail's first card shows it. */
export type RequestView = {
  card: CardView;
  /** « Recherche RCH7-K4TX · version 1 ». */
  version: Said;
  rows: Row[];
  expires: When;
};

/** The branch's own offer, as F18, F20 and F21 show it. */
export type OfferView = {
  badge: string;
  card: CardView;
  /** F20's and F18's rows: the total, the warranty. */
  rows: Row[];
  /** F21's rows, the offer's history in full. */
  history: Row[];
  /** F18's "Ancien total pour 1 article". */
  oldTotal: Row;
  validUntil: When;
};

export type LeadKind = "open" | "paused" | "answered" | "reconfirm" | "expired" | "closed" | "gone";

export type LeadPageView = {
  kind: LeadKind;
  title: string;
  /** None for a lead gone (NOT_FOUND). */
  request: RequestView | null;
  /** F21's « Recherche RCH7-K4TX » under the neutral line; none for a lead gone. */
  reference: Said | null;
  description: string | null;
  photos: readonly { id: string; url: string }[];
  matches: MatchView[];
  /** The branch's offer, once read; null when it has none or it isn't read yet. */
  offer: OfferView | null;
  /** The lead names an offer of the branch's that isn't read yet. */
  awaitsOffer: boolean;
  /** F18's line: "Votre offre pour 1 article concernait la version 1. …". */
  suspended: string | null;
  /** F19: the server's time it was seen expired, above the title. */
  seenAt: When | null;
};

/** A clock and its time: "Expire le 9 décembre à 10 h", "Valable jusqu’au 4 décembre à 18 h". `bare`
 * inside a card heard as one: no node of its own for a screen reader (Android focuses an `accessible`
 * view apart), the card's own words saying the time. */
export function TimeLine({ when, testID, bare = false }: { when: When; testID?: string; bare?: boolean }) {
  return (
    <View
      style={styles.timeLine}
      {...(bare ? {} : { accessible: true, accessibilityLabel: when.spoken })}
      testID={testID}
    >
      <Icon name="clock" color={color.ink} size={20} />
      <Txt variant="fine" style={styles.grow}>
        {when.text}
      </Txt>
    </View>
  );
}

function MatchBlock({ match }: { match: MatchView }) {
  return (
    <View style={styles.block} testID={`leads-match-${match.registration}`}>
      <CardHead card={match} />
      {match.alternative ? (
        <View style={styles.badges}>
          <Badge label={tp("leads.alternative")} />
        </View>
      ) : null}
      {match.rows.length > 0 ? <Rows bare rows={match.rows} /> : null}
    </View>
  );
}

/** "Votre produit correspondant", then each match. */
function Matches({ matches, testID }: { matches: readonly MatchView[]; testID?: string }) {
  if (matches.length === 0) return null;
  return (
    <View style={styles.block} testID={testID}>
      <View style={styles.badges}>
        <Badge label={tp("leads.yours")} />
      </View>
      {matches.map((match) => (
        <MatchBlock key={match.registration} match={match} />
      ))}
    </View>
  );
}

/** One of the list's cards (F16; part 6's F09, F10): what the lead is now on the badge, the request's
 * reference a line under it, or the reference on the badge when there's nothing to say; its terms, the
 * branch's product it matched, and "Voir cette demande". */
function LeadCard({ lead, onOpen }: { lead: LeadCardView; onOpen: () => void }) {
  const reference = `leads-reference-${lead.id}`;
  return (
    <Card testID={`leads-item-${lead.id}`}>
      <View style={styles.badges}>
        {lead.badge ? (
          <Badge label={lead.badge} testID={`leads-badge-${lead.id}`} />
        ) : (
          <Badge label={lead.reference.text} spoken={lead.reference.spoken} testID={reference} />
        )}
      </View>
      {lead.badge ? (
        <Txt variant="sub" accessibilityLabel={lead.reference.spoken} testID={reference}>
          {lead.reference.text}
        </Txt>
      ) : null}
      <Txt variant="section">{lead.title}</Txt>
      <Rows bare wideValues rows={lead.rows} />
      <TimeLine when={lead.expires} testID={`leads-expires-${lead.id}`} />
      <Matches matches={lead.matches} />
      <Button
        kind="secondary"
        label={tp("leads.open")}
        spoken={tp("leads.openOn", { title: lead.title })}
        onPress={onOpen}
        testID={`leads-open-${lead.id}`}
      />
    </Card>
  );
}

export type LeadsProps = {
  header: ReactNode;
  /** The person's roles at the branch ("Vente"). */
  role?: string | undefined;
  /** The branch's zone, with its pin under the title. */
  zone: string;
  /** The leads; null while they're read. */
  items: readonly LeadCardView[] | null;
  stopped?: Stopped | null | undefined;
  stale?: ProStale | null | undefined;
  onOpen: (id: string) => void;
  offline: boolean;
};

/** What stands over the requests: the role, the title, the branch's zone and which requests it reads;
 * over M05 / Aucune demande too (handoff 4's part 6, R03). */
export function LeadsHead({ role, zone }: Pick<LeadsProps, "role" | "zone">) {
  return (
    <>
      <RoleLine role={role} />
      <Txt variant="title">{tp("leads.title")}</Txt>
      <View style={styles.zone}>
        <Icon name="pin" color={color.forest} />
        <Txt variant="strong" tone="forest" style={styles.grow}>
          {zone + HANG}
        </Txt>
      </View>
      <Txt variant="sub">{tp("leads.only")}</Txt>
    </>
  );
}

/** F16 · Liste. */
export function Leads(props: LeadsProps) {
  return (
    <Screen testID="leads" tabbed header={props.header}>
      <LeadsHead role={props.role} zone={props.zone} />
      {props.stale ? <ProStalePanel stale={props.stale} id="leads" /> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="leads" /> : null}
      {props.items === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {props.items?.map((lead) => (
        <LeadCard
          key={lead.id}
          lead={lead}
          onOpen={() => {
            props.onOpen(lead.id);
          }}
        />
      ))}
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

/** The detail's first card: the request as the buyer shared it. */
function RequestCard({ request }: { request: RequestView }) {
  return (
    <Card testID="lead-request">
      <CardHead card={request.card} />
      <Txt variant="sub" accessibilityLabel={request.version.spoken} testID="lead-version">
        {request.version.text}
      </Txt>
      <Rows bare rows={request.rows} />
      <TimeLine when={request.expires} testID="lead-expires" />
    </Card>
  );
}

/** The buyer's reference photo, through its signed URL, never cached, in memory or on disk (the
 * contract's PrivatePhoto; T14), shown whole; the labelled placeholder under it shows until it has
 * loaded, or when it can't be. */
function BuyerPhoto({ photo }: { photo: { id: string; url: string } }) {
  return (
    <View style={styles.buyerPhoto} accessible accessibilityLabel={tp("leads.photoSpoken")}>
      <Icon name="image" color={color.ink} size={24} />
      <Txt variant="fine" tone="ink">
        {tp("leads.photoPrivate")}
      </Txt>
      {photo.url ? (
        <Image
          source={{ uri: photo.url }}
          cachePolicy="none"
          contentFit="contain"
          style={styles.buyerImage}
          testID={`lead-photo-${photo.id}`}
        />
      ) : null}
    </View>
  );
}

/** "Description de l’acheteur" and "Photo de référence de l’acheteur" (F17). */
function Shared({ description, photos }: { description: string | null; photos: LeadPageView["photos"] }) {
  if (!description && photos.length === 0) return null;
  return (
    <Card testID="lead-shared">
      {description ? (
        <>
          <Txt variant="section" accessibilityRole="header">
            {tp("leads.description")}
          </Txt>
          <Txt testID="lead-description">{description}</Txt>
        </>
      ) : null}
      {photos.length > 0 ? (
        <>
          <Txt variant="section" accessibilityRole="header">
            {tp("leads.photo")}
          </Txt>
          {photos.map((photo) => (
            <BuyerPhoto key={photo.id} photo={photo} />
          ))}
          <Txt variant="sub">{tp("leads.photoNote")}</Txt>
        </>
      ) : null}
    </Card>
  );
}

/** F20's card: the offer's state, its product, its total, warranty and validity. */
function OfferCard({ offer }: { offer: OfferView }) {
  return (
    <Card testID="lead-offer">
      <View style={styles.badges}>
        <Badge label={offer.badge} testID="lead-offer-badge" />
      </View>
      <CardHead card={offer.card} />
      <Rows bare rows={offer.rows} />
      <TimeLine when={offer.validUntil} testID="lead-offer-valid" />
    </Card>
  );
}

/** F18's "Votre offre précédente": the product, the old total, "À reconfirmer". */
function PreviousOffer({ offer }: { offer: OfferView }) {
  return (
    <Card testID="lead-offer">
      <Txt variant="section" accessibilityRole="header">
        {tp("leads.previous")}
      </Txt>
      <CardHead card={offer.card} />
      <Rows bare rows={[offer.oldTotal]} />
      <View style={styles.badges}>
        <Badge label={offer.badge} testID="lead-offer-badge" />
      </View>
    </Card>
  );
}

/** F21's "Votre offre · historique": every term of the offer, as sent. */
function OfferHistory({ offer }: { offer: OfferView }) {
  return (
    <Card testID="lead-offer">
      <View style={styles.badges}>
        <Badge label={tp("leads.badges.ended")} testID="lead-offer-badge" />
      </View>
      <CardHead card={offer.card} />
      <Rows bare rows={offer.history} />
    </Card>
  );
}

export type LeadProps = {
  header: ReactNode;
  role?: string | undefined;
  /** "Maison Awa · Gounghin", above F19's "Revenir aux demandes". */
  place: string;
  /** The lead; null while it's read. */
  view: LeadPageView | null;
  stopped?: Stopped | null | undefined;
  /** The branch's offer couldn't be read: its own panel, with "Réessayer". */
  offerStopped?: Stopped | null | undefined;
  /** Back to the list, read again (F19, part 6's F12). */
  onList: () => void;
  /** F17's "Préparer une offre": only for a lead the branch may answer now. */
  onPrepare?: (() => void) | undefined;
  /** F20's "Voir mon offre", F18's "Ouvrir mon offre": the branch's offer, once known. */
  onOffer?: (() => void) | undefined;
  /** « Conversation avec l’acheteur », when the branch may write first or the thread exists: above
   * « Préparer une offre » in the dock (part 6's R01), else an outlined button under the page. */
  onThread?: (() => void) | undefined;
  /** « Signaler cette demande », at the page's foot; left out where the branch may not report it. */
  report?: ReportItemView | null | undefined;
  offline?: boolean | undefined;
};

/** F17 to F21, part 6's F11 (« Demande en pause ») and F12 (a lead the branch may not read, whatever
 * the reason: T7). */
export function Lead(props: LeadProps) {
  const { view } = props;
  const conversation = props.onThread ? (
    <Button kind="secondary" label={tp("thread.open")} onPress={props.onThread} testID="lead-thread" />
  ) : null;
  const preparing = view?.kind === "open" && props.onPrepare !== undefined;
  const dock =
    view?.kind === "expired" || view?.kind === "gone" ? (
      <Dock place={props.place}>
        <Button label={tp("leads.back")} onPress={props.onList} testID="lead-back-list" />
      </Dock>
    ) : preparing && props.onPrepare ? (
      <Dock place={props.place}>
        {conversation}
        <Button label={tp("leads.prepare")} onPress={props.onPrepare} testID="lead-prepare" />
      </Dock>
    ) : (view?.kind === "answered" || view?.kind === "reconfirm") && props.onOffer ? (
      <Dock place={props.place}>
        <Button
          label={tp(view.kind === "reconfirm" ? "leads.openOffer" : "leads.seeOffer")}
          onPress={props.onOffer}
          testID="lead-offer-open"
        />
      </Dock>
    ) : undefined;
  // The report's panel takes the dock's place while it's open, as in a conversation (part 6's F20): one
  // main action at a time.
  const reporting = view !== null && Boolean(props.report?.panel);
  return (
    <Screen
      testID={view ? `lead-${view.kind}` : "lead-waiting"}
      tabbed
      header={props.header}
      dock={reporting ? undefined : dock}
    >
      <RoleLine role={props.role} />
      {view?.seenAt ? <TimeLine when={view.seenAt} testID="lead-seen" /> : null}
      {view ? (
        <Txt variant="title" accessibilityRole="header">
          {view.title}
        </Txt>
      ) : null}
      {props.stopped ? <Problems stopped={props.stopped} id="lead" /> : null}
      {!view && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {view ? <LeadBody view={view} offerStopped={props.offerStopped} /> : null}
      {view && !preparing && !reporting ? conversation : null}
      {view && props.report ? <LeadReport report={props.report} place={props.place} /> : null}
      <Offline offline={props.offline && reporting} />
    </Screen>
  );
}

/** « Signaler cette demande » and what follows it, as M06 draws a message's report (src/screens/Report.tsx). */
function LeadReport({ report, place }: { report: ReportItemView; place: string }) {
  const { action, after } = useReportParts(report, { name: "lead-report", pro: true, place });
  return (
    <View style={styles.block}>
      {action}
      {after}
    </View>
  );
}

function LeadBody({ view, offerStopped }: { view: LeadPageView; offerStopped?: Stopped | null | undefined }) {
  const offerProblem = offerStopped ? (
    <FailurePanel
      tone="stopped"
      look="outlined"
      icon={offerStopped.kind === "offline" ? "offline" : "warning"}
      title={tp("leads.offerUnread")}
      retry={{ label: tp("leads.retry"), onPress: offerStopped.retry, testID: "lead-offer-retry" }}
      testID="lead-offer-stopped"
    />
  ) : view.awaitsOffer ? (
    <Txt variant="sub" testID="lead-offer-waiting">
      {tp("leads.offerWaiting")}
    </Txt>
  ) : null;
  if (view.kind === "closed" || view.kind === "gone")
    return (
      <>
        <Txt testID="lead-closed-line">{tp("leads.closedBody")}</Txt>
        {view.reference ? (
          <Txt variant="sub" accessibilityLabel={view.reference.spoken} testID="lead-reference">
            {view.reference.text}
          </Txt>
        ) : null}
        {view.offer ? <OfferHistory offer={view.offer} /> : offerProblem}
        {view.offer ? <Txt variant="sub">{tp("leads.historyNote")}</Txt> : null}
      </>
    );
  return (
    <>
      {view.request ? <RequestCard request={view.request} /> : null}
      {view.kind === "expired" ? (
        <StatusCard icon="clock" title={tp("leads.expiredTitle")} testID="lead-expired-panel">
          <Txt>{tp("leads.expiredBody")}</Txt>
        </StatusCard>
      ) : null}
      {view.kind === "paused" ? (
        <StatusCard icon="clock" title={tp("leads.titles.paused")} testID="lead-paused-panel">
          <Txt>{tp("leads.pausedBody")}</Txt>
        </StatusCard>
      ) : null}
      {/* Held, not left out: the panel above it says why (F19, part 6's F11). */}
      {view.kind === "expired" || view.kind === "paused" ? (
        <Button kind="secondary" label={tp("leads.prepare")} disabled testID="lead-prepare-held" />
      ) : null}
      {view.kind === "reconfirm" ? (
        <StatusCard icon="refresh" title={tp("leads.suspendedTitle")} testID="lead-suspended-panel">
          {view.suspended ? <Txt>{view.suspended}</Txt> : null}
        </StatusCard>
      ) : null}
      {view.kind === "reconfirm" && view.offer ? <PreviousOffer offer={view.offer} /> : null}
      {view.kind === "answered" && view.offer ? <OfferCard offer={view.offer} /> : null}
      {view.kind === "reconfirm" || view.kind === "answered" ? offerProblem : null}
      {view.kind === "open" ? (
        <>
          <Shared description={view.description} photos={view.photos} />
          {view.matches.length > 0 ? (
            <Card testID="lead-matches">
              <Matches matches={view.matches} />
            </Card>
          ) : null}
          <Txt variant="sub">{tp("leads.prepareNote")}</Txt>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  block: { gap: 8 },
  zone: { flexDirection: "row", alignItems: "center", gap: 8 },
  timeLine: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  // The labelled private placeholder (F17's dashed box) under the photo: shown until it loads, and if
  // it can't.
  buyerPhoto: {
    width: "100%",
    minHeight: 200,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: hairline.card,
    overflow: "hidden",
    backgroundColor: color.cream,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  buyerImage: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
});
