// M05 · Demandes as a person uses it, in Espace Pro's second tab (spec §5, §18; cat §7, §8.1; T1,
// T7, T8, T14, T20, T52, T65; docs/plans/stage-2-app-pro-demandes.md):
// - `LeadsHome`: the active branch's leads for a role holding `answer_requests` (anyone else gets
//   M03 / Accès refusé and reads nothing; the server refuses them anyway, T20), every page, kept for
//   reading offline and replaced by each answer (src/api/leads.ts); M05 / Aucune demande with its
//   way to Mes produits when there are none.
// - `LeadPage`: one lead, read for the branch it was opened at (another branch chosen closes it,
//   back to the list), in memory only with the buyer's reference photos (T14), and the branch's offer
//   on it when it has one. A lead the branch may no longer read answers like one that doesn't exist
//   (T7): "Demande indisponible", and the list is read again so it leaves it.
//   « Signaler cette demande » while the request is open to the branch (reportIntent; spec §19, FQ102).
// Mes produits' list (read for anyone at the branch, already kept for offline) says whether each
// matched registration is active, and its availability.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { branchOfferQuery, leadQuery, leadsQuery, reportIntent, type IntentReportReason } from "../api/leads.ts";
import { useOnline } from "../api/online.ts";
import { productsQuery } from "../api/products.ts";
import { requestReportView, useReport } from "../requests/reportFlow.ts";
import { Lead, Leads, LeadsHead } from "../screens/Leads.tsx";
import { ProEmpty } from "../screens/Pro.tsx";
import { useProContext } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { scopeOf, useProHeader } from "./header.tsx";
import {
  answerable,
  conversable,
  currentOffer,
  leadCardOf,
  leadPageOf,
  leadReportWords,
  reportable,
} from "./leadWords.ts";
import { HOME as PRODUCTS, mayRegister, placeOf, stopOf, useGate, useLost, useOpenedFor } from "./ProductsFlow.tsx";
import { useReportSend } from "./reporting.ts";
import { hasCapability, rolesLine } from "./words.ts";

export const LEADS = "/pro/demandes";
export const LEAD = "/pro/demandes/demande";
/** M06 inside Demandes: the composer for a lead, and the branch's offer on it (src/pro/OffersFlow.tsx). */
export const COMPOSE_FROM_LEAD = "/pro/demandes/offre";
export const OFFER_FROM_LEAD = "/pro/demandes/mon-offre";
/** M06 / Conversation inside Demandes: by the branch's offer (`?id=`), or by the lead before any
 * offer (`?demande=`; part 6d, part 3). */
export const THREAD_FROM_LEAD = "/pro/demandes/conversation";

/** The branch's registrations, for what a match says of its own (kept for offline by Mes produits). */
function useRegistrations(branchId: string) {
  const send = useApi();
  return useQuery({
    queryKey: keys.branch(branchId, "products"),
    queryFn: productsQuery(send, branchId),
    enabled: branchId !== "",
  });
}

/** F16 · Liste, M05 / Aucune demande, or M03 / Accès refusé. */
export function LeadsHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = active !== null && hasCapability(active.capabilities, "answer_requests");
  const leads = useQuery({
    queryKey: keys.branch(branchId, "leads"),
    queryFn: leadsQuery(send, branchId),
    enabled: branchId !== "" && allowed,
  });
  useLost(leads.error);
  useReadOnReturn(branchId, "leads", allowed);

  const gate = useGate(context, "leads-waiting");
  if (gate || !active) return gate;
  if (!allowed) return <Denied context={context} active={active} what="requests" />;
  const read = leads.data;
  if (read && read.data.items.length === 0 && !leads.isError && online)
    return (
      <ProEmpty
        tab="requests"
        header={header}
        head={<LeadsHead role={rolesLine(active.roles)} zone={active.branch.zone.name} />}
        scope={scopeOf(context)}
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
  return (
    <Leads
      header={header}
      role={rolesLine(active.roles)}
      zone={active.branch.zone.name}
      items={read ? read.data.items.map((lead) => leadCardOf(lead, now)) : null}
      stopped={read ? null : stopOf(leads, () => void leads.refetch())}
      stale={read && (!online || leads.isError) ? { refreshedAt: read.at, onRetry: () => void leads.refetch() } : null}
      onOpen={(id) => {
        router.push({ pathname: LEAD, params: { id } });
      }}
      offline={!online}
    />
  );
}

/** F17 to F21, and "Demande en pause". */
export function LeadPage() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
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
  const shown = found ? currentOffer(found.offers) : null;
  // Keyed by the version the lead names, so a newer one is read once, never refetched in a loop.
  const offer = useQuery({
    queryKey: keys.branch(branchId, "offer", shown?.id ?? "", String(shown?.version ?? 0)),
    queryFn: branchOfferQuery(send, branchId, shown?.id ?? ""),
    enabled: here && shown !== null,
  });
  const registrations = useRegistrations(here ? branchId : "");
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
  return (
    <Lead
      header={header}
      role={rolesLine(active.roles)}
      place={placeOf(context, active)}
      view={read ? leadPageOf(found, theOffer, registrations.data?.data.items ?? null) : null}
      stopped={read ? null : stopOf(lead, () => void lead.refetch())}
      offerStopped={
        shown && !theOffer
          ? (stopOf(offer, () => void offer.refetch()) ??
            (kept ? { kind: "unavailable", retry: () => void offer.refetch() } : null))
          : null
      }
      report={
        mayReport
          ? requestReportView(
              report,
              id,
              leadReportWords(),
              online,
              reporting.failures,
              reporting.send,
              reporting.clear,
            )
          : null
      }
      offline={!online}
      onList={() => {
        void client.invalidateQueries({ queryKey: keys.branch(branchId, "leads"), exact: true });
        if (router.canGoBack()) router.back();
        else router.replace(LEADS);
      }}
      onPrepare={
        answerable(found)
          ? () => {
              router.push({ pathname: COMPOSE_FROM_LEAD, params: { demande: id } });
            }
          : undefined
      }
      onOffer={
        shown
          ? () => {
              router.push({ pathname: OFFER_FROM_LEAD, params: { id: shown.id } });
            }
          : undefined
      }
      onThread={
        conversable(found)
          ? () => {
              // By the offer when the lead shows one (its rows above the messages), else by the lead.
              router.push({ pathname: THREAD_FROM_LEAD, params: shown ? { id: shown.id } : { demande: id } });
            }
          : undefined
      }
    />
  );
}
