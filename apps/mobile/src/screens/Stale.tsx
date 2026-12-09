// Offline, with what was read before (handoff 1's F20, B04 / Données anciennes): "Hors connexion",
// that what the screen shows comes from the last visit, the server's time of the last answer in
// branch time (T1, T52; a screen reader hears the full date, T4), and "Réessayer". Accueil heads
// with it, and so does Mes préférences.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import { tb } from "../copy/index.ts";
import { FailurePanel } from "../ui/Card.tsx";

/** Offline, with the server's time of the last answer (null if none was kept) and the way to read
 * again. */
export type Stale = { refreshedAt: string | null; onRetry: () => void };

function lastRefresh(at: string): { text: string; spoken: string } {
  const when = new Date(at);
  return {
    text: tb("home.lastRefresh", { when: formatDateTime(when, { now: when }) }),
    spoken: tb("home.lastRefresh", { when: formatFullDateTime(when) }),
  };
}

/** The panel, with testIDs `<id>-stale` and `<id>-retry`. */
export function StalePanel({ stale, id }: { stale: Stale; id: string }) {
  return (
    <FailurePanel
      tone="wait"
      icon="offline"
      title={tb("home.offlineTitle")}
      when={stale.refreshedAt ? lastRefresh(stale.refreshedAt) : undefined}
      retry={{ label: tb("home.retry"), onPress: stale.onRetry, testID: `${id}-retry` }}
      testID={`${id}-stale`}
    >
      {tb("home.offlineBody")}
    </FailurePanel>
  );
}
