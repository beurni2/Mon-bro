// M06 / Conversation's words (F27; docs/plans/stage-2-app-offers.md, part 6c): the request and the
// branch's offer above the messages, each message by its side (« Acheteur · RCH-4827 », never the
// buyer's name or phone, FQ48; « Votre boutique · Gounghin »), its time in branch time (T4). The Lab
// uses them too.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { LeadDetail, OwnOffer } from "../api/leads.ts";
import type { ReportReason, ThreadLine } from "../api/threads.ts";
import { tp } from "../copy/index.ts";
import type { ReportWords } from "../requests/reportFlow.ts";
import type { MessageView, ThreadCardView } from "../screens/Thread.tsx";
import { countText } from "../requests/terms.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";

/** Part 6d, part 3: the card of a conversation the branch opened from its lead before any offer:
 * the request by its reference, its product and its quantity now, and no offer's rows. */
export function leadThreadCard(lead: Pick<LeadDetail, "reference" | "product" | "quantity">): ThreadCardView {
  return {
    reference: {
      text: tp("thread.reference", { reference: shownReference(lead.reference) }),
      spoken: tp("thread.reference", { reference: spokenReference(lead.reference) }),
    },
    request: tp("thread.request", { title: lead.product.title, count: countText(lead.quantity) }),
    rows: [],
  };
}

/** F27's card: the request by its reference, its product and its quantity now (after a revision, the
 * request's, not the offer's, T26), the branch's offer and its warranty. */
export function proCard(
  offer: Pick<OwnOffer, "variant" | "total" | "warrantyMonths">,
  lead: Pick<LeadDetail, "reference" | "product" | "quantity">,
): ThreadCardView {
  return {
    ...leadThreadCard(lead),
    rows: [
      {
        label: tp("thread.yourOffer", { product: offer.variant.title }),
        value: formatAmount(offer.total),
        testID: "thread-total",
      },
      {
        label: tp("thread.warranty"),
        value: offer.warrantyMonths > 0 ? tp("leads.months", { count: offer.warrantyMonths }) : tp("leads.noWarranty"),
        testID: "thread-warranty",
      },
    ],
  };
}

/** Each message as the branch reads it: the buyer by the request's reference, its own by its zone. */
export function proMessages(
  lines: readonly ThreadLine[],
  lead: Pick<LeadDetail, "reference">,
  zone: string,
  now: string,
) {
  return lines.map((line): MessageView => {
    const buyer = line.author === "buyer";
    const author = buyer
      ? tp("thread.buyer", { reference: shownReference(lead.reference) })
      : tp("thread.you", { zone });
    const heard = buyer ? tp("thread.buyer", { reference: spokenReference(lead.reference) }) : author;
    const body = line.hidden ? tp("thread.hidden") : line.body;
    const when = { text: formatDateTime(line.sentAt, { now }), spoken: formatFullDateTime(line.sentAt) };
    return {
      id: line.id,
      mine: !buyer,
      author,
      body,
      hidden: line.hidden,
      when,
      spoken: tp("thread.spoken", { author: heard, date: when.spoken, body }),
    };
  });
}

/** Part 6d: reporting the buyer's message, in vous; a screen reader hears the request's reference
 * letter by letter, as the message itself says it. */
export const proReportWords = (lead: Pick<LeadDetail, "reference">): ReportWords => ({
  label: tp("thread.report.action"),
  spoken: (view) =>
    tp("thread.report.actionSpoken", {
      author: tp("thread.buyer", { reference: spokenReference(lead.reference) }),
      date: view.when.spoken,
    }),
  done: tp("thread.report.done"),
  thanks: { title: tp("thread.report.done"), body: tp("thread.report.thanks") },
  title: tp("thread.report.title"),
  question: tp("thread.report.question"),
  reason: (reason: ReportReason) => tp(`thread.report.reasons.${reason}`),
  noteLabel: tp("thread.report.note"),
  noteHint: tp("thread.report.noteHint"),
  privacy: tp("thread.report.private"),
  send: tp("thread.report.send"),
  sending: tp("thread.report.sending"),
  cancel: tp("thread.report.cancel"),
});
