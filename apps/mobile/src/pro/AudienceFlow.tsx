// M24 · Mon audience and M25 · Mon QR code as a person uses them (ADR-100; docs/plans/stage-6-app-mes-boutiques.md), for
// whoever holds `manage_branches` at the active branch, as its fiche: anyone else gets F11's refusal and nothing is read for
// them. The counts are the server's (`getShopAudience`), in memory only and read again each time the page opens; no buyer is
// in them (T9). The shop's public address is its own preview's, and is shared or printed only once buyers can open it.
// The QR code and the poster are the public site's (apps/site), which holds that address and nothing else: the app draws none.
import { useQuery } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { audienceQuery } from "../api/shops.ts";
import { previewKey, previewQuery } from "../api/storefront.ts";
import { Audience, QrCode } from "../screens/Audience.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { openShopPoster, shopCode } from "../session/site.ts";
import { canShare, shareShop } from "../shops/share.ts";
import { audienceViewOf } from "./audienceWords.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { earliest, staleOf } from "./ProductsFlow.tsx";
import { stopOf, useGate, useLost } from "./StorefrontFlow.tsx";

/** The shop as buyers see it: its public id, and whether they can open its page. */
function useOwnFront(branchId: string) {
  const send = useApi();
  const preview = useQuery({
    queryKey: previewKey(branchId),
    queryFn: previewQuery(send, branchId),
    refetchOnMount: "always",
  });
  useLost(preview.error);
  return preview;
}

export function AudienceFlow() {
  const context = useProContext();
  const gate = useGate(context, "audience-waiting", "audience");
  if (gate || !context.active) return gate;
  return <Counts key={context.active.branch.id} context={context} active={context.active} />;
}

function Counts({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const branchId = active.branch.id;
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const audience = useQuery({
    queryKey: keys.branch(branchId, "audience"),
    queryFn: audienceQuery(send, branchId),
    refetchOnMount: "always",
  });
  useLost(audience.error);
  const preview = useOwnFront(branchId);
  const again = () => void Promise.all([audience.refetch(), preview.refetch()]);
  const [read, front] = [audience.data, preview.data];
  if (!read || !front)
    return (
      <ProWaiting
        header={header}
        testID="audience-waiting"
        stopped={stopOf(audience, again) ?? stopOf(preview, again)}
      />
    );
  const { public_id: publicId, name } = front.data.storefront;
  return (
    <Audience
      header={header}
      stale={staleOf(earliest(read.at, front.at), online, [audience, preview], again)}
      view={read.data && audienceViewOf(read.data)}
      known={
        front.data.published && canShare
          ? {
              code: shopCode(publicId),
              onQr: () => {
                router.push("/pro/boutique/qr");
              },
              onShare: () => {
                shareShop({ publicId, name });
              },
            }
          : null
      }
    />
  );
}

export function QrFlow() {
  const context = useProContext();
  const gate = useGate(context, "qr-waiting", "audience");
  if (gate || !context.active) return gate;
  return <Code key={context.active.branch.id} context={context} active={context.active} />;
}

function Code({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const online = useOnline();
  const preview = useOwnFront(active.branch.id);
  const again = () => void preview.refetch();
  const read = preview.data;
  if (!read) return <ProWaiting header={header} testID="qr-waiting" stopped={stopOf(preview, again)} />;
  const { public_id: publicId, name, zone } = read.data.storefront;
  const code = shopCode(publicId);
  // A link opened before buyers can see the shop: « Mon audience » says why there's no code yet.
  if (!read.data.published || code === null) return <Redirect href="/pro/boutique/audience" />;
  return (
    <QrCode
      header={header}
      stale={staleOf(read.at, online, [preview], again)}
      shop={name}
      zone={zone.name}
      code={code}
      onPrint={() => {
        openShopPoster(publicId);
      }}
      onShare={() => {
        shareShop({ publicId, name });
      }}
    />
  );
}
