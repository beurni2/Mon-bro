// M05 · Demandes as a person uses it, in Espace Pro's second tab (spec §5, §18; cat §7, §8.1; T1,
// T7, T8, T14, T20, T52, T65; docs/plans/stage-2-app-pro-demandes.md):
// - `LeadsHome`: the active branch's leads for a role holding `answer_requests` (anyone else gets
//   M03 / Accès refusé and reads nothing; the server refuses them anyway, T20), every page, kept for
//   reading offline and replaced by each answer (src/api/leads.ts); above them, for a role holding
//   `confirm_prices`, the prices asked for (M09, FQ114; src/pro/AskedFlow.tsx); M05 / Aucune demande with
//   its way to Mes produits when there are neither.
// - `LeadPage`: one lead, read for the branch it was opened at (another branch chosen closes it,
//   back to the list), in memory only with the buyer's reference photos (T14). While the branch may
//   answer it, the page is M06's form under what the buyer wants (`AnswerForm`; ADR-067,
//   docs/plans/simple-answer.md), or, for a request sent to its category's shops, the way to add a product it hasn't yet
//   (ADR-094); otherwise what became of it, with the branch's offer when it has one.
//   A lead the branch may no longer read answers like one that doesn't exist (T7): "Demande
//   indisponible", and the list is read again so it leaves it. « Signaler cette demande » while the
//   request is open to the branch (reportIntent; spec §19, FQ102).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { branchOfferQuery, leadQuery, leadsQuery, reportIntent, type IntentReportReason } from "../api/leads.ts";
import { useOnline } from "../api/online.ts";
import { requestReportView, useReport } from "../requests/reportFlow.ts";
import { Lead, Leads, LeadsHead } from "../screens/Leads.tsx";
import { ProEmpty, ProWaiting } from "../screens/Pro.tsx";
import { useAskedRows } from "./AskedFlow.tsx";
import { useProContext } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadAgainOnReturn, useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { ASKED, LEAD, LEADS, OFFER_FROM_LEAD, THREAD_FROM_LEAD } from "./leadRoutes.ts";
import {
  answerable,
  conversable,
  currentOffer,
  leadCardOf,
  leadPageOf,
  leadReportWords,
  reportable,
  toAdd,
  unlisted,
} from "./leadWords.ts";
import { AnswerForm, type HeldLead } from "./OffersFlow.tsx";
import {
  FIND,
  HOME as PRODUCTS,
  mayRegister,
  staleOf,
  stopOf,
  useGate,
  useLost,
  useOpenedFor,
} from "./ProductsFlow.tsx";
import { useReportSend } from "./reporting.ts";
import { hasCapability, mayConfirmPrices } from "./words.ts";

/** F16 · Liste, M05 / Aucune demande, or M03 / Accès refusé. */
export function LeadsHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const answers = active !== null && hasCapability(active.capabilities, "answer_requests");
  const leads = useQuery({
    queryKey: keys.branch(branchId, "leads"),
    queryFn: leadsQuery(send, branchId),
    enabled: branchId !== "" && answers,
  });
  useLost(leads.error);
  useReadOnReturn(branchId, "leads", answers);
  const confirms = mayConfirmPrices(active);
  const asked = useAskedRows(branchId, confirms);

  const gate = useGate(context, "leads-waiting");
  if (gate || !active) return gate;
  if (!answers && !confirms) return <Denied context={context} what="requests" />;
  const read = leads.data;
  // Each list shows as soon as it's read: a slow one never holds the other (T52).
  const items = !answers ? [] : read ? read.data.items : null;
  const failing = leads.isError || asked.query.isError;
  if (items?.length === 0 && asked.rows?.length === 0 && !failing && online)
    return (
      <ProEmpty
        tab="requests"
        header={header}
        head={<LeadsHead />}
        onBack={() => {
          router.dismissTo("/moi");
        }}
        onProducts={
          mayRegister(active)
            ? () => {
                router.navigate(PRODUCTS);
              }
            : undefined
        }
      />
    );
  const now = read?.data.serverTime ?? read?.at ?? new Date(0).toISOString();
  const seen = answers ? read : asked.query.data;
  const askedStop = asked.rows === null && online ? stopOf(asked.query, () => void asked.query.refetch()) : null;
  const stopped = !answers || read ? null : stopOf(leads, () => void leads.refetch());
  const retry = () => {
    if (answers) void leads.refetch();
    if (confirms) void asked.query.refetch();
  };
  return (
    <Leads
      header={header}
      items={items ? items.map((lead) => leadCardOf(lead, now)) : null}
      loading={(items === null && !stopped) || (items?.length === 0 && asked.rows === null && !askedStop && online)}
      stopped={stopped}
      stale={seen ? staleOf(seen.at, online, asked.rows === null ? [leads] : [leads, asked.query], retry) : null}
      onOpen={(id) => {
        router.push({ pathname: LEAD, params: { id } });
      }}
      asked={
        (asked.rows !== null && asked.rows.length > 0) || askedStop
          ? {
              rows: asked.rows ?? [],
              stopped: askedStop,
              onOpen: (id) => {
                router.push({ pathname: ASKED, params: { id } });
              },
            }
          : null
      }
      offline={!online}
    />
  );
}

/** One lead: its answer page while the branch may answer, else F18 to F21 or "Demande en pause". */
export function LeadPage() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  /** The send under way or of unknown end, on the lead as it was sent. */
  const [held, setHeld] = useState<HeldLead | null>(null);
  /** Why the form gave way to this page: the lead takes no offer any more. */
  const [closed, setClosed] = useState<string | undefined>(undefined);
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const opened = useOpenedFor(branchId);
  const allowed = active !== null && hasCapability(active.capabilities, "answer_requests");
  const here = allowed && opened === branchId && id !== "";
  const lead = useQuery({
    queryKey: keys.branch(branchId, "lead", id),
    queryFn: leadQuery(send, branchId, id),
    enabled: here,
  });
  useLost(lead.error);
  const found = lead.data?.data ?? null;
  // Back from adding the product it asks for (ADR-094), the request says what the branch may offer now.
  const adds = answerable(found) && found !== null && unlisted(found);
  useReadAgainOnReturn(branchId, "lead", id, here && adds);
  const onAdd = () => {
    router.push(FIND, { withAnchor: true });
  };
  const shown = found ? currentOffer(found.offers) : null;
  // Keyed by the version the lead names, so a newer one is read once, never refetched in a loop.
  const offer = useQuery({
    queryKey: keys.branch(branchId, "offer", shown?.id ?? "", String(shown?.version ?? 0)),
    queryFn: branchOfferQuery(send, branchId, shown?.id ?? ""),
    enabled: here && shown !== null,
  });
  const gone = lead.data !== undefined && found === null;
  // An offer at another version than the lead names (a colleague revised it since the lead was
  // read): the lead is read again, once, so its words agree; a newer offer is the one shown, an
  // older answer never is.
  const kept = offer.data?.data ?? null;
  const differs = shown !== null && kept !== null && kept.version !== shown.version;
  const readLead = lead.refetch;
  useEffect(() => {
    if (differs) void readLead();
  }, [differs, readLead]);

  // A lead this branch may no longer read leaves the list too (T7, T65).
  useEffect(() => {
    if (gone) void client.invalidateQueries({ queryKey: keys.branch(branchId, "leads"), exact: true });
  }, [gone, client, branchId]);

  const mayReport = reportable(found);
  const report = useReport<IntentReportReason>(
    keys.branch(branchId, "lead", id),
    here,
    mayReport ? [id] : [],
    (intentId, words, key) => reportIntent(send, key, branchId, intentId, words),
  );
  const reporting = useReportSend(report.submit, online, { onLost: () => void lead.refetch() });

  const gate = useGate(context, "lead-waiting");
  if (gate || !active) return gate;
  if (!here) return <Redirect href={LEADS} />;
  const read = lead.data;
  const theOffer = shown && kept && kept.version >= shown.version ? kept : null;
  const reportItem = mayReport
    ? requestReportView(report, id, leadReportWords(), online, reporting.failures, reporting.send, reporting.clear)
    : null;
  const onThread = conversable(found)
    ? () => {
        // By the offer when the lead shows one (its rows above the messages), else by the lead.
        router.push({ pathname: THREAD_FROM_LEAD, params: shown ? { id: shown.id } : { demande: id } });
      }
    : undefined;
  // A send whose end isn't known keeps its form, with what it sent, whatever the lead reads meanwhile (T54).
  const answering =
    held?.lead.id === id
      ? held
      : found && answerable(found) && !toAdd(found)
        ? { lead: found, at: lead.dataUpdatedAt }
        : null;
  if (answering) {
    // The offers' drafts come with the person's own notes, read once at launch.
    if (context.reading) return <ProWaiting header={header} testID="lead-waiting" />;
    return (
      <AnswerForm
        key={`${branchId} ${id}`}
        branchId={branchId}
        merchantId={active.branch.merchant_id}
        lead={answering.lead}
        leadAt={answering.at}
        refreshLead={() => void lead.refetch()}
        onHold={setHeld}
        onClosed={setClosed}
        onThread={onThread}
        onAdd={adds ? onAdd : undefined}
        report={reportItem}
      />
    );
  }
  return (
    <>
      {/* The form may have stood on a page over it, where an iPhone's swipe is held (src/pro/OffersFlow.tsx). */}
      <Stack.Screen options={{ gestureEnabled: true }} />
      <Lead
        header={header}
        refusal={read ? closed : undefined}
        view={read ? leadPageOf(found, theOffer) : null}
        stopped={read ? null : stopOf(lead, () => void lead.refetch())}
        offerStopped={
          shown && !theOffer
            ? (stopOf(offer, () => void offer.refetch()) ??
              (kept ? { kind: "unavailable", retry: () => void offer.refetch() } : null))
            : null
        }
        report={reportItem}
        offline={!online}
        onList={() => {
          void client.invalidateQueries({ queryKey: keys.branch(branchId, "leads"), exact: true });
          if (router.canGoBack()) router.back();
          else router.replace(LEADS);
        }}
        onOffer={
          shown
            ? () => {
                router.push({ pathname: OFFER_FROM_LEAD, params: { id: shown.id } });
              }
            : undefined
        }
        add={
          toAdd(found)
            ? {
                onAdd,
                onReread: () => void lead.refetch(),
              }
            : undefined
        }
        onThread={onThread}
      />
    </>
  );
}
