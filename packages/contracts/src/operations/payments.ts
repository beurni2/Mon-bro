// The buyer's payments and the partner's messages (spec §11, §15, §17, §30; B28; T7, T9, T33 to T35, T41, T56).
// Declared in Stage 4's contract, part 1 (`docs/plans/stage-4-contract.md`), built in `api/st4-payments` (the partner's
// messages), `api/st4-payment-reads` and `api/st4-refunds`. No operation here starts a payment: « Payer » comes with Stage 6's checkout.
import Type from "typebox";

import { pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as s from "../schemas/payments.ts";

const states = opt(
  Type.Array(s.PaymentState, { minItems: 1, maxItems: 5, uniqueItems: true, description: "Only these states." }),
);

export const PAYMENT_OPERATIONS: Operation[] = [
  {
    id: "listMyPayments",
    method: "get",
    path: "/v1/me/payments",
    summary: "List my payments",
    description:
      "Mes paiements (B28; spec §30), for the signed-in buyer: every payment they started, the last first, whatever became of it, and a second debit the partner made for one of them. `state` takes several values: `state=pending&state=to_verify&limit=1` says whether Accueil shows « Paiement en vérification ». Never the partner's reference, nor an account of the journal (T9).",
    query: Type.Object({ state: states, ...pageQuery }),
    ok: { status: 200, json: s.PaymentPage },
  },
  {
    id: "getPaymentAttempt",
    method: "get",
    path: "/v1/payment-attempts/{payment_id}",
    summary: "Read one of my payments",
    description:
      "For its buyer (B28; spec §30): the money, its place, its refunds and what's left to pay at the shop. Another's answers NOT_FOUND (T7).",
    ok: { status: 200, json: s.Payment },
  },
  {
    id: "checkPaymentAttempt",
    method: "post",
    path: "/v1/payment-attempts/{payment_id}/checks",
    summary: "Ask the partner about my payment",
    description:
      "« Vérifier le statut », for its buyer: the server asks the partner about this same payment, waits a few seconds at most, and answers with what it knows then. It never starts another (T33, T41), and asks at most once every 15 seconds (`asked_recently`). The server also asks by itself, so a payment settles without a press. Another's answers NOT_FOUND (T7).",
    ok: { status: 200, json: s.PaymentCheck },
  },
];

export const PROVIDER_OPERATIONS: Operation[] = [
  {
    id: "receiveProviderEvent",
    method: "post",
    path: "/v1/provider-events/{provider}",
    summary: "Receive a payment partner's message",
    description:
      "For the payment partner's servers alone (spec §15, §30; T34, T56): its message, signed over the raw body. The signature is checked before the body is read; a bad or missing one, or a time too far from ours, answers UNAUTHENTICATED and stores nothing. A message already stored answers the same and changes nothing (F03). It answers once the message is stored, before it's applied: nothing is confirmed by this answer. A provider this environment doesn't have answers NOT_FOUND. The body is the partner's own, so the contract names none of its fields, and no error quotes it.",
    public: true,
    ok: { status: 204 },
    errors: ["UNAUTHENTICATED"],
  },
];
