// B30 / Mes dossiers (ux §15: Moi holds support; spec §17; docs/plans/stage-2-app-support.md, part 10b;
// src/screens/MyCases.tsx draws it): every case the buyer opened (`listMySupportCases`), those still open
// apart from those decided, and the way to contact the assistance about anything else. It's the only way
// back to a decided case, whose appeal is there. Read again each time the screen shows anew, since the
// assistance answers there; in memory only (T14), so offline it's what was last read this session, with
// when (T49).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useRouter } from "expo-router";
import { useEffect } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { myCasesQuery } from "../api/support.ts";
import { MyCases } from "../screens/MyCases.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { refreshedOf } from "./pickupWords.ts";
import { caseListOf } from "./supportWords.ts";

export function MyCasesScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const cases = useQuery({ queryKey: keys.supportCases(), queryFn: myCasesQuery(send), enabled: signedIn });
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !signedIn) return;
    void client.refetchQueries({ queryKey: keys.supportCases(), type: "active" }, { cancelRefetch: false });
  }, [focused, signedIn, client]);
  if (session.status === "loading") return null;
  if (!signedIn) return <Redirect href="/moi" />;

  const kept = cases.data;
  const retry = () => void cases.refetch();
  const offline = !online || cases.fetchStatus === "paused";
  const failed = cases.error !== null && cases.fetchStatus !== "fetching";
  return (
    <MyCases
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/moi");
      }}
      list={
        kept ? caseListOf(kept.data, Date.parse(kept.at ?? kept.data[0]?.openedAt ?? new Date(0).toISOString())) : null
      }
      stopped={
        kept
          ? null
          : offline
            ? { kind: "offline", onRetry: retry }
            : failed
              ? { kind: "failed", onRetry: retry }
              : { kind: "loading" }
      }
      stale={
        kept && (offline || failed)
          ? {
              reason: offline ? "offline" : "failed",
              refreshedAt: kept.at === null ? null : refreshedOf(kept.at),
              onRetry: retry,
            }
          : null
      }
      onOpen={(caseId) => {
        router.push({ pathname: "/assistance/[id]", params: { id: caseId } });
      }}
      onContact={() => {
        router.push("/assistance/nouveau");
      }}
    />
  );
}
