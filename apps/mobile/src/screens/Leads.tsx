// M05 · Demandes, Espace Pro's second tab (spec §5, §18; cat §7, §8.1; ai §7.2; ux §16, M05;
// docs/plans/stage-2-app-pro-demandes.md), simplified on the founder's word (ADR-067,
// docs/plans/simple-answer.md) from handoff 3's part 2 and handoff 4's part 6:
// - the list: one touchable card a lead, saying the product, what's required beyond its name, how many,
//   in what condition and until when; what isn't a plain open lead (the branch's offer, a pause, a lead
//   that ended, FQ69) on its badge. No budget, buyer name or phone exists here (T8);
// - `AskCard`: what the buyer wants, each thing once, at the head of a request's pages; an open
//   request's own page is M06's form under it (src/screens/Offers.tsx `OfferCompose`);
// - `Lead`: a request that takes no new answer from the branch: À reconfirmer (F18), Expirée (F19), Déjà
//   répondu (F20), Demande close (F21), En pause (F11) and one the branch may not read (F12), by the
//   state the flow gives (src/pro/leadWords.ts `leadPageOf`).
// Every word and state comes from the flow (src/pro/LeadsFlow.tsx); these screens only draw it.
import type { ReactNode } from "react";
import { Image } from "expo-image";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { PlainHead, type CardView } from "./Products.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";
import { useReportParts, type ReportItemView } from "./Report.tsx";

/** A line as a screen shows it and as a screen reader hears it. */
export type Said = { text: string; spoken: string };

/** A date as a screen shows it and as a screen reader hears it (T4). */
export type When = Said;

export type Row = { label: string; value: string; testID?: string };

/** One of the branch's products a lead matched. */
export type MatchView = CardView & {
  registration: string;
  /** « Neuf ». */
  condition: string;
  alternative: boolean;
};

/** A lead as the list's card shows it. */
export type LeadCardView = {
  id: string;
  title: string;
  /** What isn't a plain open lead: the branch's offer, a pause, a lead that ended. */
  badge: string | null;
  /** « Smart TV · Wi-Fi »: what's required that the title doesn't say. */
  needs: string | null;
  /** « 1 article · Neuf ». */
  terms: string;
  expires: When;
};

/** What the buyer wants, as a request's pages say it, each thing once. */
export type AskView = {
  /** The product as the request names it; its line, « Toutes marques · Smart TV · Wi-Fi ». */
  card: CardView;
  /** « 1 article · Neuf · Garantie obligatoire ». */
  terms: string;
  /** « Souhaité : 4K », what they'd rather have without requiring it; null when nothing. */
  wishes: string | null;
  /** Their own words; null when they wrote none. */
  words: string | null;
  photos: readonly { id: string; url: string }[];
  expires: When;
  /** « Recherche RCH7-K4TX » (FQ48). */
  reference: Said;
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
  /** What the buyer wants; null for a lead gone (NOT_FOUND). */
  ask: AskView | null;
  /** The branch's offer, once read; null when it has none or it isn't read yet. */
  offer: OfferView | null;
  /** The lead names an offer of the branch's that isn't read yet. */
  awaitsOffer: boolean;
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

/** One of the list's cards: the whole card opens the lead, and is heard as one. */
function LeadCard({ lead, onOpen }: { lead: LeadCardView; onOpen: () => void }) {
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={[lead.title, lead.badge, lead.needs, lead.terms, lead.expires.spoken]
        .filter(Boolean)
        .join(". ")}
      testID={`leads-item-${lead.id}`}
      style={({ pressed }) => [styles.lead, pressed && styles.pressed]}
    >
      <View style={[styles.grow, styles.lines]}>
        <Txt variant="section">{lead.title}</Txt>
        {lead.badge ? (
          <View style={styles.badges}>
            <Badge label={lead.badge} testID={`leads-badge-${lead.id}`} />
          </View>
        ) : null}
        {lead.needs ? <Txt testID={`leads-needs-${lead.id}`}>{lead.needs}</Txt> : null}
        <Txt testID={`leads-terms-${lead.id}`}>{lead.terms}</Txt>
        <Txt variant="sub" testID={`leads-expires-${lead.id}`}>
          {lead.expires.text}
        </Txt>
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
  );
}

export type LeadsProps = {
  header: ReactNode;
  /** The person's roles at the branch ("Vente"). */
  role?: string | undefined;
  /** The leads; null while they're read. */
  items: readonly LeadCardView[] | null;
  stopped?: Stopped | null | undefined;
  stale?: ProStale | null | undefined;
  onOpen: (id: string) => void;
  offline: boolean;
};

/** What stands over the requests: the role and the title, and over a list, what to do with it. The
 * branch and its zone are in the header (T20). */
export function LeadsHead({ role, children }: { role?: string | undefined; children?: ReactNode }) {
  return (
    <>
      <RoleLine role={role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("leads.title")}
      </Txt>
      {children}
    </>
  );
}

/** F16 · Liste. */
export function Leads(props: LeadsProps) {
  return (
    <Screen testID="leads" tabbed header={props.header}>
      <LeadsHead role={props.role}>
        {props.items?.some((lead) => lead.badge === null) ? <Txt variant="sub">{tp("leads.line")}</Txt> : null}
      </LeadsHead>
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

/** What the buyer wants (`AskView`), the head of a request's pages; their own words and private photo only
 * where the branch answers (`answering`, T14). */
export function AskCard({ ask, answering = false }: { ask: AskView; answering?: boolean }) {
  return (
    <Card testID="lead-ask">
      <PlainHead card={ask.card} />
      <Txt testID="lead-terms">{ask.terms}</Txt>
      {ask.wishes ? <Txt testID="lead-wishes">{ask.wishes}</Txt> : null}
      {answering && ask.words ? (
        <Txt accessibilityLabel={tp("leads.wordsSpoken", { words: ask.words })} testID="lead-description">
          {tp("leads.words", { words: ask.words })}
        </Txt>
      ) : null}
      {answering ? ask.photos.map((photo) => <BuyerPhoto key={photo.id} photo={photo} />) : null}
      <TimeLine when={ask.expires} testID="lead-expires" />
      <Txt variant="sub" accessibilityLabel={ask.reference.spoken} testID="lead-reference">
        {ask.reference.text}
      </Txt>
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

/** F20's card: the offer's state, its product, its total, warranty and validity. */
function OfferCard({ offer }: { offer: OfferView }) {
  return (
    <Card testID="lead-offer">
      <View style={styles.badges}>
        <Badge label={offer.badge} testID="lead-offer-badge" />
      </View>
      <PlainHead card={offer.card} />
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
      <PlainHead card={offer.card} />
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
      <PlainHead card={offer.card} />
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
  /** Why an offer under way stopped here: the request takes none any more. */
  refusal?: string | undefined;
  /** The branch's offer couldn't be read: its own panel, with "Réessayer". */
  offerStopped?: Stopped | null | undefined;
  /** Back to the list, read again (F19, part 6's F12). */
  onList: () => void;
  /** F20's "Voir mon offre", F18's "Ouvrir mon offre": the branch's offer, once known. */
  onOffer?: (() => void) | undefined;
  /** « Conversation avec l’acheteur », once the thread exists. */
  onThread?: (() => void) | undefined;
  /** « Signaler cette demande », at the page's foot; left out where the branch may not report it. */
  report?: ReportItemView | null | undefined;
  offline?: boolean | undefined;
};

/** A request that takes no new answer from the branch (F18 to F21, part 6's F11 and F12: a lead the
 * branch may not read reads the same whatever the reason, T7), or the lead while it's read. */
export function Lead(props: LeadProps) {
  const { view } = props;
  const conversation = props.onThread ? (
    <Button kind="secondary" label={tp("thread.open")} onPress={props.onThread} testID="lead-thread" />
  ) : null;
  const dock =
    view?.kind === "expired" || view?.kind === "gone" ? (
      <Dock>
        <Button label={tp("leads.back")} onPress={props.onList} testID="lead-back-list" />
      </Dock>
    ) : (view?.kind === "answered" || view?.kind === "reconfirm") && props.onOffer ? (
      <Dock>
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
      {view ? (
        <Txt variant="title" accessibilityRole="header">
          {view.title}
        </Txt>
      ) : null}
      <Problems stopped={props.stopped} refusal={props.refusal} id="lead" />
      {!view && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {view ? <LeadBody view={view} offerStopped={props.offerStopped} /> : null}
      {view && !reporting ? conversation : null}
      {view && props.report ? <LeadReport report={props.report} place={props.place} /> : null}
      <Offline offline={props.offline && reporting} />
    </Screen>
  );
}

/** « Signaler cette demande » and what follows it, as M06 draws a message's report (src/screens/Report.tsx). */
export function LeadReport({ report, place }: { report: ReportItemView; place: string }) {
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
        {view.ask ? (
          <Txt variant="sub" accessibilityLabel={view.ask.reference.spoken} testID="lead-reference">
            {view.ask.reference.text}
          </Txt>
        ) : null}
        {view.offer ? <OfferHistory offer={view.offer} /> : offerProblem}
        {view.offer ? <Txt variant="sub">{tp("leads.historyNote")}</Txt> : null}
      </>
    );
  return (
    <>
      {view.ask ? <AskCard ask={view.ask} /> : null}
      {view.kind === "expired" ? (
        <Notice icon="clock" testID="lead-expired-panel">
          {tp("leads.expiredBody")}
        </Notice>
      ) : null}
      {view.kind === "paused" ? (
        <Notice icon="clock" testID="lead-paused-panel">
          {tp("leads.pausedBody")}
        </Notice>
      ) : null}
      {view.kind === "reconfirm" ? (
        <StatusCard icon="refresh" title={tp("leads.suspendedTitle")} testID="lead-suspended-panel">
          <Txt>{tp("leads.suspendedBody")}</Txt>
        </StatusCard>
      ) : null}
      {view.kind === "reconfirm" && view.offer ? <PreviousOffer offer={view.offer} /> : null}
      {view.kind === "answered" && view.offer ? <OfferCard offer={view.offer} /> : null}
      {view.kind === "reconfirm" || view.kind === "answered" ? offerProblem : null}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  block: { gap: 8 },
  lines: { gap: 4 },
  lead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
  },
  pressed: { opacity: 0.7 },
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
