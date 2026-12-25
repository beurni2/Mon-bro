// Offline, or without an answer from the server, with what was read before (handoff 1's F20, B04 / Données anciennes): "Hors connexion",
// that what the screen shows comes from the last visit, the server's time of the last answer in
// branch time (T1, T52; a screen reader hears the full date, T4), and "Réessayer". Accueil heads
// with it, and so does Mes préférences; B09's comparison in handoff 4's look (part 3's F26).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import { tb } from "../copy/index.ts";
import { FailurePanel } from "../ui/Card.tsx";

/** What's shown couldn't be read again: the server's time of the last answer (null if none was kept) and
 * the way to read again. */
export type Stale = {
  refreshedAt: string | null;
  onRetry: () => void;
  /** The connection is there and the server didn't answer. */
  failed?: boolean;
};

function lastRefresh(at: string): { text: string; spoken: string } {
  const when = new Date(at);
  return {
    text: tb("home.lastRefresh", { when: formatDateTime(when, { now: when }) }),
    spoken: tb("home.lastRefresh", { when: formatFullDateTime(when) }),
  };
}

/** The panel, with testIDs `<id>-stale` and `<id>-retry`; `look="notice"` as handoff 4's buyer
 * frames draw it (part 3's F26: the time of the last refresh beside its clock, « Réessayer » an
 * outlined button); `body` a screen's own words for what it shows (part 4's F04: « Tes recherches
 * ci-dessous… »), left out when the server failed: the time says enough. */
export function StalePanel({
  stale,
  id,
  look,
  body,
}: {
  stale: Stale;
  id: string;
  look?: "notice" | undefined;
  body?: string | undefined;
}) {
  return (
    <FailurePanel
      tone="wait"
      look={look}
      icon={stale.failed ? "warning" : "offline"}
      title={tb(stale.failed ? "prefs.unavailableTitle" : "home.offlineTitle")}
      when={stale.refreshedAt ? lastRefresh(stale.refreshedAt) : undefined}
      retry={{ label: tb("home.retry"), onPress: stale.onRetry, testID: `${id}-retry` }}
      testID={`${id}-stale`}
    >
      {stale.failed ? undefined : (body ?? tb("home.offlineBody"))}
    </FailurePanel>
  );
}
