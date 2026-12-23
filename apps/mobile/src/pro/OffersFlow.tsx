// M06 · the branch's private offer as a person uses it (spec §5, §18; cat §4.1, §7; T1, T7, T8, T14,
// T20, T26, T27, T52, T54, T65, T71; docs/plans/stage-2-app-offers.md, part 6a):
// - `ComposeOfferFlow` (F22, F23), for a role holding `answer_requests` at the active branch, opened
//   from M05's "Préparer une offre" (`?demande=`), or to revise the branch's offer (`&offre=`): the
//   lead read for that branch, the form from its kept draft, the offer's terms or a fresh one (a
//   revision on the offer's own registration, from the version read afresh: one that moves on
//   meanwhile starts the form again from it, and its draft for the older version is dropped); the
//   stock of the chosen registration; the photos of the actual item, each sent to the signed URL for
//   the branch's merchant (T14, T15) only when the offer goes, never twice; one key for every retry
//   of one send (T54): while nobody knows the end of a try, the preview holds what it sent and
//   "Réessayer" sends exactly that. The draft is kept on the phone once something is typed
//   (src/pro/offerDrafts.ts) and deleted once the offer is sent, reconfirmed or withdrawn. A lead
//   already answered opens its offer instead.
// - `OfferPageFlow`: the branch's offer by its id, read afresh, with its lead for the reference and
//   the current revision; "Reconfirmer sans modification" and the withdrawal, each under its own key
//   with the version read (T54).
// - `OffersHome`: Offres, the branch's offers, or M06 / Aucune offre.
// A screen opened for one branch closes when another is chosen (T20). Nothing is queued offline (T52).
// Every answer reads the same whatever the buyer's budget (T8): an offer above it is sent, shown and
// listed like any other.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, usePathname, useRouter, type Href } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { lineQuery } from "../api/catalog.ts";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { branchOfferQuery, leadQuery, type LeadDetail, type OwnMatch, type OwnOffer } from "../api/leads.ts";
import { branchOffersQuery, createOffer, reviseOffer, withdrawOffer, type OfferTerms } from "../api/offers.ts";
import { useOnline } from "../api/online.ts";
import { productsQuery } from "../api/products.ts";
import type { Fetched } from "../api/query.ts";
import { sendUpload, useProgress, type LocalFile } from "../api/uploads.ts";
import { tp } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { OfferDescribe, OfferExplain } from "../screens/OfferGuide.tsx";
import {
  OfferCompose,
  OfferPage,
  OfferPreview,
  OffersList,
  type ComposeGuide,
  type OfferCardView,
  type OfferErrors,
  type OfferFields,
} from "../screens/Offers.tsx";
import { ProEmpty, ProWaiting } from "../screens/Pro.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useProContext } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { scopeOf, useProHeader } from "./header.tsx";
import { currentOffer } from "./leadWords.ts";
import { COMPOSE_FROM_LEAD, LEAD, LEADS, OFFER_FROM_LEAD, THREAD_FROM_LEAD } from "./LeadsFlow.tsx";
import { dropOffer, keepOffer, keptOffer, type DraftBase } from "./offerDrafts.ts";
import { useOfferGuide } from "./offerGuide.ts";
import {
  describeCardOf,
  explainOf,
  proposalsOf,
  proposedViewOf,
  waitingWords,
  type GuidedField,
} from "./offerGuided.ts";
import {
  checkOffer,
  composeOf,
  fieldsFromOffer,
  isOffersMatch,
  MOST_PHOTOS,
  newFields,
  offerListCardOf,
  offerPageOf,
  photoItem,
  previewCardOf,
  reconfirmTermsOf,
  serverNowOf,
} from "./offerWords.ts";
import { forgetPicked, pickPhoto, type PickResult } from "./picked.ts";
import { failureOf, placeOf, stopOf, tooManyPro, useGate, useLost, useOpenedFor } from "./ProductsFlow.tsx";
import { RESERVATIONS } from "./ReservationsFlow.tsx";
import { hasCapability, rolesLine } from "./words.ts";

export const OFFERS = "/pro/offres";

/** Each tab keeps its own way through an offer: from Demandes, the lead it answers; from Offres,
 * the list. Back always returns where the person came from. */
const ROUTES = {
  demandes: { page: OFFER_FROM_LEAD, compose: COMPOSE_FROM_LEAD, thread: THREAD_FROM_LEAD },
  offres: { page: "/pro/offres/offre", compose: "/pro/offres/reviser", thread: "/pro/offres/conversation" },
} as const;
const OFFER = ROUTES.offres.page;

/** The tab an offer's screen is open in, its routes, and its home (where a screen closed for another
 * branch goes, T20). */
export function useRoutes() {
  const inOffers = usePathname().startsWith(OFFERS);
  return { ...(inOffers ? ROUTES.offres : ROUTES.demandes), home: inOffers ? OFFERS : LEADS };
}

/** Goes back to `href` when it's under this screen, else takes this screen's place (Expo Router's
 * `dismissTo`), once. */
function ReturnTo({ href }: { href: Href }) {
  const router = useRouter();
  const gone = useRef(false);
  useEffect(() => {
    if (gone.current) return;
    gone.current = true;
    router.dismissTo(href);
  }, [router, href]);
  return null;
}

/** How long the typing rests before the draft is kept on the phone. */
const KEEP_MS = 600;

const offerKey = (branchId: string, offerId: string) => keys.branch(branchId, "offer", offerId);

/** Folds a command's answer into the offer's copy, then reads again what it changed: the lead, the
 * branch's leads and its offers (all of them the server's to say, never made up from one answer). */
function foldOffer(client: QueryClient, branchId: string, offer: OwnOffer, at: string | null) {
  client.setQueryData<Fetched<OwnOffer | null>>(offerKey(branchId, offer.id), { data: offer, at });
  for (const key of [
    keys.branch(branchId, "lead", offer.intentId),
    keys.branch(branchId, "leads"),
    keys.branch(branchId, "offers"),
  ])
    void client.invalidateQueries({ queryKey: key, exact: true });
}

/** Whether the person may answer requests at the active branch, and the branch's id. */
export function useAnswering() {
  const context = useProContext();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = active !== null && hasCapability(active.capabilities, "answer_requests");
  return { context, active, branchId, allowed };
}

/** The lead, read for the branch (memory only, as M05 reads it); `fresh`, read again as the screen
 * opens. */
export function useLead(branchId: string, intentId: string, enabled: boolean, fresh = false) {
  const send = useApi();
  const lead = useQuery({
    queryKey: keys.branch(branchId, "lead", intentId),
    queryFn: leadQuery(send, branchId, intentId),
    enabled: enabled && intentId !== "",
    refetchOnMount: fresh ? "always" : true,
  });
  useLost(lead.error);
  return lead;
}

/** The branch's offer, read afresh (memory only). */
export function useOffer(branchId: string, offerId: string, enabled: boolean) {
  const send = useApi();
  const offer = useQuery({
    queryKey: offerKey(branchId, offerId),
    queryFn: branchOfferQuery(send, branchId, offerId),
    enabled: enabled && offerId !== "",
    refetchOnMount: "always",
  });
  useLost(offer.error);
  return offer;
}

/** F22 and F23, for the active branch; another branch chosen meanwhile closes them (T20). */
export function ComposeOfferFlow() {
  const { context, active, branchId, allowed } = useAnswering();
  const header = useProHeader(context);
  const routes = useRoutes();
  const { demande = "", offre = "" } = useLocalSearchParams<{ demande?: string; offre?: string }>();
  const opened = useOpenedFor(branchId);
  const here = allowed && opened === branchId && demande !== "";
  const lead = useLead(branchId, demande, here);
  const offer = useOffer(branchId, offre, here);
  const revising = offre !== "";
  // The offer revised: undefined until it's read afresh, null when the branch can't read it.
  const sent = revising ? (offer.isFetchedAfterMount ? offer.data?.data : undefined) : null;
  // The version the form was opened on: another read meanwhile starts the form again, and says why.
  const [seen, setSeen] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  if (sent && sent.version !== seen) {
    if (seen !== null) setNotice(tp("offers.compose.changed"));
    setSeen(sent.version);
  }
  const gate = useGate(context, "offer-waiting");
  if (gate || !active) return gate;
  if (context.reading) return <ProWaiting header={header} testID="offer-waiting" />;
  if (!here) return <Redirect href={routes.home} />;
  const found = lead.data?.data;
  // A lead or an offer the branch can't read: back to where it came from, which says so (T7).
  if (found === null || (revising && sent === null) || (sent && sent.intentId !== demande))
    return (
      <ReturnTo
        href={revising ? { pathname: routes.page, params: { id: offre } } : { pathname: LEAD, params: { id: demande } }}
      />
    );
  if (!found || sent === undefined) {
    const stopped = stopOf(lead, () => void lead.refetch()) ?? stopOf(offer, () => void offer.refetch());
    return <ProWaiting header={header} testID="offer-waiting" stopped={stopped} />;
  }
  // A lead answered already opens its offer: M05 offers one per lead (spec §5).
  const answered = sent ? null : currentOffer(found.offers);
  if (answered) return <ReturnTo href={{ pathname: routes.page, params: { id: answered.id } }} />;
  // A revision restates every term but its registration (OfferRevise): only the offer's own.
  const matches = sent ? found.matches.filter((one) => isOffersMatch(sent, one)) : found.matches;
  if (sent && matches.length === 0) return <ReturnTo href={{ pathname: routes.page, params: { id: sent.id } }} />;
  const base: DraftBase = sent ? { offer: sent.id, version: sent.version } : null;
  const kept = keptOffer(branchId, demande, base);
  const fresh = sent ? fieldsFromOffer(sent, matches) : newFields(matches);
  const initial =
    kept &&
    kept !== "stale" &&
    (kept.registration === null || matches.some((one) => one.registration === kept.registration))
      ? kept
      : fresh;
  // Slice 6: a new offer with nothing kept for its lead may start from the shop's words.
  const guided = !sent && initial === fresh;
  return (
    <ComposeForm
      key={`${branchId} ${demande} ${offre} ${String(sent?.version ?? "")}`}
      branchId={branchId}
      merchantId={active.branch.merchant_id}
      lead={{ ...found, matches }}
      leadAt={lead.dataUpdatedAt}
      offer={sent}
      base={base}
      initial={initial}
      guided={guided}
      staleDraft={kept === "stale"}
      notice={notice}
      refreshLead={() => void lead.refetch()}
      refreshOffer={() => void offer.refetch()}
    />
  );
}

/** A photo on the form: one the offer already has (by id), or one picked, with its upload once sent. */
type FormPhoto = { key: string; kept: string | null; file: LocalFile | null; uploadId: string | null };

/** What the preview holds: the terms checked, the registration they come from. */
type Checked = { terms: OfferTerms; match: OwnMatch; card: OfferCardView };

function ComposeForm({
  branchId,
  merchantId,
  lead,
  leadAt,
  offer,
  base,
  initial,
  guided,
  staleDraft,
  notice,
  refreshLead,
  refreshOffer,
}: {
  branchId: string;
  merchantId: string;
  /** The lead, with only the matches the form may offer from. */
  lead: LeadDetail;
  /** When the lead's answer arrived, on the phone's clock: the server's time is moved on from it. */
  leadAt: number;
  /** The offer revised, as read afresh, or null for a new one. */
  offer: OwnOffer | null;
  /** What the draft is kept for: the offer revised at that version, or null. */
  base: DraftBase;
  initial: OfferFields;
  /** A new offer with no draft kept: the guidance opens (slice 6). */
  guided: boolean;
  /** A draft kept for another version of the offer, or for a new one: dropped at once. */
  staleDraft: boolean;
  /** Why the form starts again (the offer moved on meanwhile), said until something is sent. */
  notice?: string | undefined;
  refreshLead: () => void;
  refreshOffer: () => void;
}) {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const routes = useRoutes();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const progressOf = useProgress();
  const { cacheTag } = useSession();
  const active = context.active;
  const [fields, setFields] = useState<OfferFields>(initial);
  /** What the server or the phone's photos refused, by field, until that field changes. */
  const [errors, setErrors] = useState<OfferErrors>({});
  /** The phone's own checks refused the preview (F13): they're read again as the form changes, and it
   * waits until they pass. */
  const [checking, setChecking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<"warranty" | "validity" | null>(null);
  const [photos, setPhotos] = useState<FormPhoto[]>(() =>
    (offer?.photoIds ?? []).map((id) => ({ key: id, kept: id, file: null, uploadId: null })),
  );
  const [checked, setChecked] = useState<Checked | null>(null);
  const [busy, setBusy] = useState(false);
  /** A try nobody knows the end of: the preview holds what it sent until "Réessayer" ends it. */
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(notice);
  // The server's time now (T1), for the validities: from the lead's answer, moved on when they're
  // opened and at the preview.
  const [clock, setClock] = useState(() => Date.parse(lead.serverTime));
  const flying = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const registrations = useQuery({
    queryKey: keys.branch(branchId, "products"),
    queryFn: productsQuery(send, branchId),
  });
  const match = lead.matches.find((one) => one.registration === fields.registration) ?? null;
  const line = useQuery({
    queryKey: keys.branch(branchId, "stock", match?.variant.id ?? "", match?.condition ?? ""),
    queryFn: lineQuery(send, branchId, match?.variant.id ?? "", match?.condition ?? "new"),
    enabled: match !== null,
    refetchOnMount: "always",
  });

  // Each picked copy is deleted when the screen closes, sent or not (T14).
  const picked = useRef<FormPhoto[]>([]);
  useEffect(() => {
    picked.current = photos;
  });
  useEffect(
    () => () => {
      for (const photo of picked.current) forgetPicked(photo.file);
    },
    [],
  );

  // The draft is kept once something is typed, when the typing rests (T52); never the stock's
  // confirmation. Nothing is kept once the offer has gone: its draft is deleted then.
  const intentId = lead.id;
  const done = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The form opened, and what its draft is for: both fixed while it's open (a new version remounts it).
  const [first] = useState(initial);
  const [draftBase] = useState(base);
  const keptOnce = useRef(false);
  useEffect(() => {
    if (staleDraft) void dropOffer(branchId, intentId).catch(() => undefined);
  }, [staleDraft, branchId, intentId]);
  useEffect(() => {
    if (!keptOnce.current && sameFields(fields, first)) return;
    timer.current = setTimeout(() => {
      if (done.current) return;
      keptOnce.current = true;
      void keepOffer(cacheTag, branchId, intentId, fields, draftBase).catch(() => undefined);
    }, KEEP_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [first, draftBase, cacheTag, branchId, intentId, fields]);

  // Slice 6: the shop's words, and the values the session proposes, each confirmed, changed or
  // removed (docs/plans/stage-2a-app-offer-guidance.md).
  const guide = useOfferGuide({
    send,
    at: { branchId, intentId: lead.id },
    enabled: guided,
    online,
    lead,
    now: () => serverNowOf(lead.serverTime, leadAt, Date.now()),
    onLead: refreshLead,
    onAccess: () => void client.invalidateQueries({ queryKey: keys.pro(), exact: true }),
  });
  const guideView = guide.guide.view;
  const [words, setWords] = useState("");
  const [decided, setDecided] = useState<Partial<Record<GuidedField, "confirmed" | "gone">>>({});
  const proposals =
    guideView.kind === "form" && guide.guide.session ? proposalsOf(guide.guide.session.draft, lead, clock) : [];
  const proposed = (field: GuidedField) => proposals.find((one) => one.field === field)?.value ?? null;
  useAndroidBack(guideView.kind === "explain" ? guide.back : null);

  const place = active ? placeOf(context, active) : "";
  const items = photos.map((photo, index) => photoItem(photo.key, index, photo.kept !== null));
  const stock = line.data ? line.data.data : line.isError ? ("unread" as const) : undefined;
  const view = composeOf(lead, registrations.data?.data.items ?? null, stock, fields, items, clock);
  const nowOnServer = () => serverNowOf(lead.serverTime, leadAt, Date.now());
  const against = { lead, photos: photos.length, revised: offer };
  const unmet = checking ? checkOffer(fields, { ...against, now: clock }).errors : {};

  const change = (next: Partial<OfferFields>) => {
    setFields((now) => ({ ...now, ...next }));
    setErrors((now) => without(now, Object.keys(next) as (keyof OfferFields)[]));
    setRefusal(undefined);
  };

  async function pick(how: () => Promise<PickResult>) {
    const result = await how().catch((): PickResult => ({ kind: "refused", reason: "unreadable" }));
    if (result.kind === "refused") {
      setErrors((now) => ({ ...now, photos: pickWords(result.reason) }));
      return;
    }
    if (result.kind !== "picked") return;
    const file = result.file;
    setPhotos((now) => {
      if (now.length >= MOST_PHOTOS) {
        forgetPicked(file);
        return now;
      }
      return [...now, { key: file.key, kept: null, file, uploadId: null }];
    });
    setErrors((now) => without(now, ["photos"]));
  }

  function removePhoto(key: string) {
    setPhotos((now) => {
      const gone = now.find((one) => one.key === key);
      forgetPicked(gone?.file);
      return now.filter((one) => one.key !== key);
    });
  }

  function preview() {
    // The server's time now, from the lead's answer (T1): a validity or an expiry that passed while
    // the screen was open is refused here, as the server would.
    const now = nowOnServer();
    setClock(now);
    if (now >= Date.parse(lead.expiresAt)) {
      refreshLead();
      backToForm({}, tp("offers.refusals.closed"));
      return;
    }
    const result = checkOffer(fields, { ...against, now });
    setErrors({});
    setAttempt((n) => n + 1);
    setRefusal(undefined);
    setChecking(result.terms === null);
    if (!result.terms || !result.match) return;
    setChecked({
      terms: result.terms,
      match: result.match,
      card: previewCardOf(result.match, result.terms, place, lead.serverTime),
    });
    // The values the offer will carry, told to the session in the background (slice 6).
    guide.tell({
      registration_id: result.match.registration,
      unit_price_xof: result.terms.unit_price_xof,
      warranty_months: result.terms.warranty_months,
      valid_until: result.terms.valid_until,
    });
  }

  /** A proposal confirmed (its value into the form), changed (the field's own control, holding it, to
   * type over or open) or removed (the field as a new form has it). */
  function decide(field: GuidedField, how: "confirm" | "modify" | "remove") {
    const value = how === "remove" ? newFields(lead.matches)[field] : proposed(field);
    // Only « Retirer » may leave a field empty (a registration to choose); a proposal gone meanwhile
    // (the lead read again) changes nothing.
    if (value === null && !(how === "remove" && field === "registration")) return;
    change(fieldPatch(field, value));
    setDecided((now) => ({ ...now, [field]: how === "confirm" ? "confirmed" : "gone" }));
  }

  /** Sends each picked photo not sent yet (T14): its upload's id once accepted, else null with its
   * words on the form. Throws what isn't about a photo. */
  async function uploadPhotos(): Promise<string[] | null> {
    const ids: string[] = [];
    for (const photo of photos) {
      if (photo.kept) {
        ids.push(photo.kept);
        continue;
      }
      if (photo.uploadId) {
        ids.push(photo.uploadId);
        continue;
      }
      if (!photo.file) continue;
      const sentFile = await sendUpload(send, photo.file, "offer_photo", merchantId, progressOf(photo.file.key));
      if (sentFile.kind !== "ready") {
        const reason = sentFile.kind === "rejected" ? (sentFile.reason ?? "unreadable") : sentFile.kind;
        if (sentFile.kind !== "slow") removePhoto(photo.key);
        backToForm({ photos: pickWords(reason === "gone" ? "again" : reason) });
        return null;
      }
      forgetPicked(photo.file);
      const uploadId = sentFile.uploadId;
      setPhotos((now) => now.map((one) => (one.key === photo.key ? { ...one, file: null, uploadId } : one)));
      ids.push(uploadId);
    }
    return ids;
  }

  function backToForm(next: OfferErrors = {}, words?: string) {
    setChecked(null);
    setErrors(next);
    setAttempt((n) => n + 1);
    setRefusal(words);
  }

  async function sendOffer() {
    if (flying.current || !checked) return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    try {
      const photoIds = await uploadPhotos();
      if (photoIds === null) return;
      const terms: OfferTerms = { ...checked.terms, ...(photoIds.length > 0 ? { photo_upload_ids: photoIds } : {}) };
      const answer = offer
        ? await reviseOffer(send, command.key(JSON.stringify(terms)), branchId, offer.id, offer.version, terms)
        : await createOffer(send, command.key(JSON.stringify({ ...terms, r: checked.match.registration })), lead.id, {
            branch_id: branchId,
            registration_id: checked.match.registration,
            ...terms,
          });
      command.settle();
      done.current = true;
      if (timer.current) clearTimeout(timer.current);
      await dropOffer(branchId, lead.id).catch(() => undefined);
      foldOffer(client, branchId, answer.data, answer.at);
      // A screen closed meanwhile (another branch chosen, T20) goes nowhere.
      if (!mounted.current) return;
      // A revision goes back to the offer's page it was opened from; a new offer takes the composer's place.
      if (offer) router.dismissTo({ pathname: routes.page, params: { id: answer.data.id, fait: "revisee" } });
      else router.replace({ pathname: routes.page, params: { id: answer.data.id, fait: "envoyee" } });
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        // Nobody knows whether it arrived: only "Réessayer" goes on, with the same key (T54).
        setStopped(failure.kind);
        setRefusal(tp("offers.refusals.lost"));
        return;
      }
      if (failure.kind === "rateLimited") {
        // Refused before anything was done: the same key is sent again later.
        setRefusal(tooManyPro(failure.waitSeconds));
        return;
      }
      refused(failure);
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  /** A refusal on its merits: said on its field, or in words, the draft kept. */
  function refused(failure: ReturnType<typeof failureOf>) {
    if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
      backToForm({}, tp("offers.refusals.photo"));
      return;
    }
    if (failure.kind === "rule" && failure.code === "OFFER_STALE") {
      refreshLead();
      backToForm({}, tp("offers.refusals.stale"));
      return;
    }
    if (failure.kind === "stateConflict") {
      refreshLead();
      backToForm({}, tp("offers.refusals.closed"));
      return;
    }
    if (failure.kind === "versionConflict") {
      refreshOffer();
      backToForm({}, tp("offers.refusals.changed"));
      return;
    }
    if (failure.kind === "stockConflict") {
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "stock"), exact: false });
      backToForm(
        {},
        failure.available === null
          ? tp("offers.refusals.stockUnconfirmed")
          : tp("offers.refusals.stock", { available: failure.available }),
      );
      return;
    }
    if (failure.kind === "invalid" || failure.kind === "missing") {
      const param = failure.param ?? "";
      if (param.startsWith("photo_upload_ids")) {
        setPhotos((now) => now.map((one) => (one.kept ? one : { ...one, uploadId: null })));
        backToForm({ photos: tp("attach.errors.again") });
        return;
      }
      if (failure.kind === "invalid") {
        const field = fieldOf(param);
        if (field === "warranty") backToForm({ warranty: tp("offers.refusals.warranty") });
        else if (field === "validity") {
          refreshLead();
          backToForm({ validity: tp("offers.refusals.validity") });
        } else if (field) backToForm({ [field]: tp("offers.refusals.field") });
        else if (param === "quantity" || param === "intent_revision") {
          refreshLead();
          backToForm({}, tp("offers.refusals.stale"));
        } else backToForm({}, tp("offers.refusals.failed"));
        return;
      }
      // NOT_FOUND: the lead (or the offer) is no longer this branch's to answer (T7).
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "leads"), exact: true });
      refreshLead();
      backToForm({}, tp("offers.refusals.closed"));
      return;
    }
    if (failure.kind === "forbidden") {
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      backToForm({}, tp("offers.refusals.forbidden"));
      return;
    }
    backToForm({}, tp("offers.refusals.failed"));
  }

  if (!active) return null;
  if (guideView.kind === "describe")
    return (
      <OfferDescribe
        header={header}
        role={rolesLine(active.roles)}
        place={place}
        card={describeCardOf(lead)}
        words={words}
        onWords={setWords}
        busy={guideView.busy}
        line={guideView.line}
        limited={guideView.line?.kind === "limited" ? tooManyPro(guideView.line.wait) : undefined}
        onPrefill={() => {
          guide.describe(words);
        }}
        onManual={guide.manual}
        offline={!online}
      />
    );
  const explained =
    guideView.kind === "explain" ? lead.requirements.find((one) => one.key === guideView.key) : undefined;
  if (explained)
    return (
      <OfferExplain
        header={header}
        role={rolesLine(active.roles)}
        place={place}
        view={explainOf(explained, lead.reference)}
        onBack={guide.back}
        offline={!online}
      />
    );
  const shownProposals = proposals
    .filter((one) => decided[one.field] !== "gone")
    .map((one) =>
      proposedViewOf(one, decided[one.field] === "confirmed", {
        matches: view.matches,
        conditions: Object.fromEntries(lead.matches.map((match) => [match.registration, match.condition])),
        serverTime: lead.serverTime,
      }),
    );
  const waitingCount = shownProposals.filter((one) => !one.confirmed).length;
  const note =
    guideView.kind === "form" && guideView.note
      ? tp(guideView.note === "manual" ? "offers.guide.manualNote" : "offers.guide.unavailable")
      : undefined;
  const composeGuide: ComposeGuide | undefined =
    note !== undefined || shownProposals.length > 0
      ? {
          note,
          proposals: shownProposals,
          waiting: waitingCount > 0 ? waitingWords(waitingCount) : null,
          onConfirm: (field) => {
            decide(field, "confirm");
          },
          onModify: (field) => {
            decide(field, "modify");
          },
          onRemove: (field) => {
            decide(field, "remove");
          },
        }
      : undefined;
  if (checked)
    return (
      <OfferPreview
        header={header}
        role={rolesLine(active.roles)}
        place={place}
        card={checked.card}
        photos={items.map((one) => one.label)}
        busy={busy}
        locked={stopped !== null}
        stopped={stopped ? { kind: stopped, retry: () => void sendOffer() } : null}
        refusal={refusal}
        onSend={() => void sendOffer()}
        onEdit={() => {
          setChecked(null);
        }}
        offline={!online}
      />
    );
  return (
    <OfferCompose
      header={header}
      role={rolesLine(active.roles)}
      place={place}
      view={view}
      fields={fields}
      // What the server or the photos' own checks said stands before the form's own check of the field.
      errors={{ ...unmet, ...errors }}
      refused={Object.keys(unmet).length > 0}
      attempt={attempt}
      open={open}
      onOpen={(which) => {
        if (which === "validity") setClock(nowOnServer());
        setOpen(which);
      }}
      onChange={change}
      onGallery={() => void pick(() => pickPhoto("gallery"))}
      onCamera={() => void pick(() => pickPhoto("camera"))}
      onRemovePhoto={removePhoto}
      onPreview={preview}
      refusal={refusal}
      offline={!online}
      guide={composeGuide}
    />
  );
}

/** The refusals left once these fields changed: the unit price and the fees both make the total. */
function without(errors: OfferErrors, changed: readonly (keyof OfferFields | "photos")[]): OfferErrors {
  const settled = new Set<string>(changed.map((field) => (field === "confirmed" ? "confirm" : field)));
  if (settled.has("unitPrice") || settled.has("fees")) settled.add("total");
  return Object.fromEntries(Object.entries(errors).filter(([field]) => !settled.has(field)));
}

/** A proposal's value as the form's own field holds it. */
function fieldPatch(field: GuidedField, value: string | null): Partial<OfferFields> {
  if (field === "registration") return { registration: value };
  if (field === "unitPrice") return { unitPrice: value ?? "" };
  if (field === "warranty") return { warranty: value ?? "" };
  return { validity: value ?? "" };
}

/** Whether two forms read the same, the stock's confirmation aside (it's never kept). */
const sameFields = (one: OfferFields, other: OfferFields) =>
  one.registration === other.registration &&
  one.unitPrice === other.unitPrice &&
  one.fees === other.fees &&
  one.warranty === other.warranty &&
  one.validity === other.validity;

/** A photo refused, in Espace Pro's words. */
function pickWords(reason: string): string {
  if (reason === "type") return tp("attach.errors.photoType");
  if (reason === "size") return tp("attach.errors.size");
  if (reason === "camera") return tp("attach.errors.camera");
  if (reason === "slow") return tp("attach.errors.slow");
  if (reason === "again") return tp("attach.errors.again");
  return tp("attach.errors.unreadable");
}

/** The field a refusal names. */
function fieldOf(param: string): keyof OfferErrors | null {
  if (param === "unit_price_xof") return "unitPrice";
  if (param.startsWith("fees")) return "fees";
  if (param === "warranty_months") return "warranty";
  if (param === "valid_until") return "validity";
  if (param === "registration_id") return "registration";
  return null;
}

/** M06 by the offer's state, for the active branch. */
export function OfferPageFlow() {
  const { context, active, branchId, allowed } = useAnswering();
  const header = useProHeader(context);
  const router = useRouter();
  const routes = useRoutes();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const { id = "", fait = "" } = useLocalSearchParams<{ id?: string; fait?: string }>();
  const opened = useOpenedFor(branchId);
  const here = allowed && opened === branchId && id !== "";
  const offer = useOffer(branchId, id, here);
  // The page stays mounted under another tab: back from the reservations, it says what the offer is now.
  useReadOnReturn(branchId, "offer", here, false, id);
  const found = offer.data?.data ?? null;
  const lead = useLead(branchId, found?.intentId ?? "", here && found !== null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"reconfirm" | "withdraw" | null>(null);
  const [stopped, setStopped] = useState<{ kind: Stopped["kind"]; of: "reconfirm" | "withdraw" } | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [done, setDone] = useState<string | null>(null);
  // "Envoyée" or "révisée", said once each time the composer comes back here with it, then taken off
  // the address so a second revision says it again.
  const [said, setSaid] = useState("");
  if (fait !== said) {
    setSaid(fait);
    if (fait === "envoyee") setDone(tp("offers.page.sentNow"));
    if (fait === "revisee") setDone(tp("offers.page.revisedNow"));
  }
  useEffect(() => {
    if (fait !== "") router.setParams({ fait: undefined });
  }, [fait, router]);
  const flying = useRef(false);
  const gone = offer.data !== undefined && found === null;

  const gate = useGate(context, "offer-page-waiting");
  const view = useMemo(
    () =>
      found && context.active ? offerPageOf(found, lead.data?.data ?? null, placeOf(context, context.active)) : null,
    [found, lead.data, context],
  );
  if (gate || !active) return gate;
  if (!here) return <Redirect href={routes.home} />;

  async function run(of: "reconfirm" | "withdraw") {
    if (flying.current || !found) return;
    flying.current = true;
    const doubt = stopped;
    setBusy(of);
    setStopped(null);
    setRefusal(undefined);
    try {
      const current = lead.data?.data;
      let answer: Fetched<OwnOffer>;
      if (of === "withdraw")
        answer = await withdrawOffer(send, command.key(`withdraw ${found.id}`), branchId, found.id, found.version);
      else {
        if (!current) throw new Error("no lead");
        // The same terms as read, on the current revision (F26); the server checks the stock again.
        const terms = reconfirmTermsOf(found, current);
        answer = await reviseOffer(send, command.key(JSON.stringify(terms)), branchId, found.id, found.version, terms);
      }
      command.settle();
      // Whatever was kept to revise it is for a version that's gone now.
      await dropOffer(branchId, found.intentId).catch(() => undefined);
      foldOffer(client, branchId, answer.data, answer.at);
      setAsking(false);
      setDone(tp(of === "withdraw" ? "offers.page.withdrawnNow" : "offers.page.revisedNow"));
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        // Nobody knows whether it arrived: "Réessayer" sends the same key (T54).
        setStopped({ kind: failure.kind, of });
        return;
      }
      if (failure.kind === "rateLimited") {
        setRefusal(tooManyPro(failure.waitSeconds));
        // Too many tries judged nothing: a try nobody knows the end of stays so, with its « Réessayer ».
        setStopped(doubt);
        return;
      }
      void offer.refetch();
      void lead.refetch();
      setRefusal(pageRefusal(failure, of));
      if (failure.kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
    } finally {
      flying.current = false;
      setBusy(null);
    }
  }

  return (
    <OfferPage
      header={header}
      role={rolesLine(active.roles)}
      place={placeOf(context, active)}
      view={view}
      gone={gone}
      stopped={found || gone ? null : stopOf(offer, () => void offer.refetch())}
      done={done}
      asking={asking}
      busy={busy}
      commandStopped={stopped ? { kind: stopped.kind, retry: () => void run(stopped.of) } : null}
      refusal={refusal}
      onRevise={() => {
        if (!found) return;
        setDone(null);
        router.push({ pathname: routes.compose, params: { demande: found.intentId, offre: found.id } });
      }}
      onReconfirm={() => {
        // The same terms answer only the same quantity (F26): otherwise only a revision does.
        if (view?.reconfirm?.sameQuantity) void run("reconfirm");
      }}
      onAskWithdraw={() => {
        setDone(null);
        setRefusal(undefined);
        setAsking(true);
      }}
      onWithdraw={() => void run("withdraw")}
      onKeep={() => {
        setAsking(false);
      }}
      onLeads={() => {
        router.navigate(LEADS);
      }}
      onReservations={
        hasCapability(active.capabilities, "confirm_pickups")
          ? () => {
              // Read again with it: the list may be from before this reservation.
              void client.invalidateQueries({ queryKey: keys.branch(branchId, "reservations"), exact: true });
              router.push(RESERVATIONS, { withAnchor: true });
            }
          : undefined
      }
      onConversation={
        found && (found.threadId !== null || found.state !== "ended")
          ? () => {
              router.push({ pathname: routes.thread, params: { id: found.id } });
            }
          : undefined
      }
      offline={!online}
    />
  );
}

/** A reconfirmation or a withdrawal refused on its merits, in the page's words; the offer and its
 * lead are read again meanwhile. */
function pageRefusal(failure: ReturnType<typeof failureOf>, of: "reconfirm" | "withdraw"): string {
  if (failure.kind === "versionConflict") return tp("offers.refusals.changed");
  if (failure.kind === "stockConflict")
    return failure.available === null
      ? tp("offers.refusals.stockUnconfirmed")
      : tp("offers.refusals.stock", { available: failure.available });
  if (failure.kind === "rule" && failure.code === "OFFER_STALE") return tp("offers.refusals.reconfirmStale");
  if (failure.kind === "invalid" && failure.param === "valid_until") return tp("offers.refusals.validity");
  if (failure.kind === "forbidden") return tp("offers.refusals.forbidden");
  if (failure.kind === "stateConflict" || failure.kind === "missing")
    return tp(of === "withdraw" ? "offers.refusals.withdrawEnded" : "offers.refusals.pageClosed");
  return tp("offers.refusals.failedCommand");
}

/** Offres: the branch's offers for a role holding `answer_requests`, or M06 / Aucune offre; M03 / Accès
 * refusé for any other, as Demandes (FQ104's default). */
export function OffersHome() {
  const { context, active, branchId, allowed } = useAnswering();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const offers = useQuery({
    queryKey: keys.branch(branchId, "offers"),
    queryFn: branchOffersQuery(send, branchId),
    enabled: branchId !== "" && allowed,
  });
  useLost(offers.error);
  useReadOnReturn(branchId, "offers", allowed);
  const gate = useGate(context, "offers-waiting");
  if (gate || !active) return gate;
  if (!allowed) return <Denied context={context} active={active} what="offers" />;
  const read = offers.data;
  if (read && read.data.items.length === 0 && !offers.isError)
    return (
      <ProEmpty
        tab="offers"
        header={header}
        scope={scopeOf(context)}
        onBack={() => {
          router.dismissTo("/moi");
        }}
        onRequests={() => {
          router.navigate(LEADS);
        }}
        onCatalog={() => {
          router.push("/pro/offres/catalogue");
        }}
      />
    );
  const now = read?.data.serverTime ?? read?.at ?? new Date(0).toISOString();
  return (
    <OffersList
      header={header}
      role={rolesLine(active.roles)}
      items={read ? read.data.items.map((one) => offerListCardOf(one, now)) : null}
      stopped={read ? null : stopOf(offers, () => void offers.refetch())}
      stale={
        read && (!online || offers.isError) ? { refreshedAt: read.at, onRetry: () => void offers.refetch() } : null
      }
      onOpen={(offerId) => {
        router.push({ pathname: OFFER, params: { id: offerId } });
      }}
      offline={!online}
    />
  );
}
