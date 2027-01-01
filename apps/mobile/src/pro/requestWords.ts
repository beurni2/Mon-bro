// The clients' requests as Accueil shows them (M04, M05, M09; ADR-108; docs/plans/stage-6-app-pro-home.md), for the branch's
// staff (vous): those that wait for the branch, a private request to answer or a price asked for, whichever must be answered
// first at the top, by the server's time (T1). One it has answered is in « Mes réponses »; one that ended or expired is
// nowhere. After them, those open still whose buyer no longer has its answer: it expired, and may be given again (ux §16).
// A paused one, which takes no offer for now, comes after; then a price given to every client who asked, while it holds,
// where it can be taken back. No budget, buyer's name or phone exists here (T8).
import type { AskedPack } from "../api/branch-inquiries.ts";
import type { OwnLead } from "../api/leads.ts";
import type { RequestCardView } from "../screens/ProHome.tsx";
import { photoHeard } from "../screens/SaleCard.tsx";
import { askedRowsOf } from "./askedWords.ts";
import { expiredAt, leadCardOf } from "./leadWords.ts";

const asOne = (parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(". ");

/** The ones first that must be answered first; those with nothing to answer, as they came. */
export function requestsOf(leads: readonly OwnLead[], asked: readonly AskedPack[], now: number): RequestCardView[] {
  const at = new Date(now).toISOString();
  const waiting: { until: number; card: RequestCardView }[] = [];
  const lapsed: typeof waiting = [];
  const after: RequestCardView[] = [];
  for (const lead of leads) {
    if (lead.state === "ended" || expiredAt(lead, at)) continue;
    // Its answer stands, or it's over but the request takes none for now.
    const again = lead.offerState === "expired" && lead.state === "open";
    if (lead.offerState && !again) continue;
    const { id, title, badge, needs, terms, note, expires } = leadCardOf(lead, at);
    const line = [terms, needs].filter(Boolean).join(" · ");
    const photo = lead.image ?? null;
    const card: RequestCardView = {
      key: `lead-${id}`,
      of: "lead",
      id,
      photo,
      title,
      line,
      badge,
      note,
      until: expires.text,
      spoken: asOne([title, badge, line, note, expires.spoken, photoHeard(photo)]),
    };
    if (lead.state === "paused") after.push(card);
    else (again ? lapsed : waiting).push({ until: Date.parse(lead.expiresAt), card });
  }
  for (const row of askedRowsOf(asked, now)) {
    const card: RequestCardView = {
      key: `asked-${row.id}`,
      of: "asked",
      id: row.id,
      photo: row.photo,
      title: row.title,
      line: [row.detail, row.line].filter(Boolean).join(" · "),
      badge: null,
      note: null,
      until: row.until,
      spoken: asOne([row.spoken, photoHeard(row.photo)]),
    };
    if (row.endsAt === null) after.push(card);
    else waiting.push({ until: Date.parse(row.endsAt), card });
  }
  const soonest = (list: typeof waiting) => list.sort((a, b) => a.until - b.until).map((one) => one.card);
  return [...soonest(waiting), ...soonest(lapsed), ...after];
}

/** Every instant at which one of these requests is over. */
export const requestEnds = (leads: readonly OwnLead[]) =>
  leads.filter((one) => one.state !== "ended").map((one) => one.expiresAt);
