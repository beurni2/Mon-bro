// Espace Pro's lists, and an offer's page, when their screen shows anew: tabs stay mounted, so a list read on an earlier visit
// is still on screen, and nothing else asks for it again. Accueil's counts (M04) are read at every
// visit; the lists its lines open read again here, so a line never opens a list from before it
// (docs/plans/stage-2-app-dashboard.md).
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useEffect } from "react";

import { keys } from "../api/keys.ts";

/** Reads the branch's `what` again when the screen shows anew: once its copy is old, or whatever its age
 * (`always`). `what` is a list, or with `id` one thing the branch reads by it. A
 * read under way isn't doubled; offline, it waits for the connection. */
export function useReadOnReturn(branchId: string, what: string, allowed: boolean, always = false, id = ""): void {
  const client = useQueryClient();
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !allowed || branchId === "") return;
    void client.refetchQueries(
      {
        queryKey: keys.branch(branchId, what, ...(id === "" ? [] : [id])),
        exact: true,
        type: "active",
        ...(always ? {} : { stale: true }),
      },
      { cancelRefetch: false },
    );
  }, [focused, allowed, branchId, what, always, id, client]);
}
