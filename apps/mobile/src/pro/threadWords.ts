// M06 / Conversation's words (F27; docs/plans/stage-2-app-offers.md, part 6c): the request and the
// branch's offer above the messages, each message by its side (« Acheteur · RCH-4827 », never the
// buyer's name or phone, FQ48; « Votre boutique · Gounghin »), its time in branch time (T4). The Lab
// uses them too.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { LeadDetail, OwnOffer } from "../api/leads.ts";
import type { ThreadLine } from "../api/threads.ts";
import { tp } from "../copy/index.ts";
import type { MessageView, ThreadCardView } from "../screens/Thread.tsx";
import { countText } from "../requests/terms.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";

/** F27's card: the request by its reference, its product and its quantity now (after a revision, the
 * request's, not the offer's, T26), the branch's offer and its warranty. */
export function proCard(
  offer: Pick<OwnOffer, "variant" | "total" | "warrantyMonths">,
  lead: Pick<LeadDetail, "reference" | "product" | "quantity">,
): ThreadCardView {
  return {
    reference: {
      text: tp("thread.reference", { reference: shownReference(lead.reference) }),
      spoken: tp("thread.reference", { reference: spokenReference(lead.reference) }),
    },
    request: tp("thread.request", { title: lead.product.title, count: countText(lead.quantity) }),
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
