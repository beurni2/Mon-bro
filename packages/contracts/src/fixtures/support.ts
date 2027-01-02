// Support's and Studio's moderation examples (Stage 2, slice 2, part 4). Three stories, each with its
// own ids so every id keeps one timeline:
// - Debby's pickup problem: on 3 December at 11:10, at Wend Électronique's counter, the television
//   shown isn't the one offered, so she opens a case on her reservation `W4RT-6MHC` (the purchase
//   held from then); she adds the photo at 11:15, the founder takes it at 11:30, cancels the
//   reservation at 12:30 (nothing was paid), and Debby appeals at 13:00, answered at 16:00;
// - Ben's lost number: on 4 December at 09:00 the founder opens a recovery case for his account,
//   found by its last digits, opens the account at 09:05, revokes its two sessions at 09:10 and
//   records the recovery at 09:12;
// - moderation on 2 December: a request of Debby's reported at 09:05 and removed at 10:15 (another
//   request dismissed), a review of Maison Awa's reported at 09:05 and kept at 10:15, and a message
//   reported at 09:20 and hidden at 10:20.
// Accounts read by a random reference and the number's last two digits (T13); no budget anywhere (T8).
import { ecranorCard, familyTv43, imageTv43, value43, wifiYes } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { PAYMENT_CASES } from "./payments.ts";
import { PURCHASE_CASE_EXAMPLES as purchases } from "./purchase-cases.ts";
import { STUDIO_MONEY_CASES } from "./studio-cases.ts";
import { branches, people, zones } from "./world.ts";

const signed = (path: string) => `https://storage.example.invalid/object/sign/private/${path}?token=mock`;
const hourAfter = (instant: string) => new Date(Date.parse(instant) + 3_600_000).toISOString().replace(".000Z", "Z");
const photo = (photoId: string, now: string) => ({
  id: photoId,
  url: signed(`cases/${photoId}`),
  small_url: signed(`small/cases/${photoId}`),
  url_expires_at: hourAfter(now),
});

const founder = { user_id: people.founder.id };

// Debby's pickup problem.
const OPENED = "2026-12-03T11:10:00Z";
const EVIDENCE = "2026-12-03T11:15:00Z";
const TAKEN = "2026-12-03T11:30:00Z";
const RESOLVED = "2026-12-03T12:30:00Z";
const APPEALED = "2026-12-03T13:00:00Z";
const ANSWERED = "2026-12-03T16:00:00Z";

export const debbyAccount = {
  account_id: "acc_debby",
  reference: "A8HV-2NZE",
  phone_suffix: people.debby.phone_suffix,
};
const caseId = "cas_debby_a";
const caseReference = "C2XL-9PDF";
const evidenceId = "upl_case_debby_1";
const statement = "Le produit présenté ne correspond pas à l’offre. Je n’ai pas accepté la remise.";
const subject = {
  type: "reservation",
  id: "res_debby_a",
  reference: "W4RT-6MHC",
  title: ecranorCard.title,
  branch: branches.wendElectroniquePissy,
};
const askedShop = "Nous avons demandé des précisions à la boutique. La remise reste suspendue pendant l’examen.";
const decided = "Le produit ne correspondait pas à l’offre : ta réservation est annulée et l’achat n’a pas été remis.";
const decisionReason = "Photo et déclaration concordantes ; la boutique confirme un autre modèle en rayon.";
const appealStatement = "Je souhaite que les différences avec l’offre soient réexaminées.";
const appealAnswer = "Nous avons réexaminé ton dossier : la décision est maintenue. Aucun paiement n’a été fait.";
const money = { paid_online_xof: 0, paid_at_counter_xof: 0, refund_due_xof: 0 };

const opened = { kind: "opened", at: OPENED, text: statement };
const evidenceAdded = { kind: "evidence_added", at: EVIDENCE, photos: 1 };
const taken = { kind: "taken", at: TAKEN };
const toBuyer = { kind: "support_message", at: TAKEN, text: askedShop };
const resolvedEvent = { kind: "resolved", at: RESOLVED, text: decided };
const appealedEvent = { kind: "appealed", at: APPEALED, text: appealStatement };
const answeredEvent = { kind: "appeal_answered", at: ANSWERED, text: appealAnswer };

const caseAt = (now: string) => ({
  id: caseId,
  reference: caseReference,
  kind: "pickup_problem",
  state: "open",
  subject,
  statement,
  evidence: [] as unknown[],
  on_hold: true,
  history: [opened] as unknown[],
  opened_at: OPENED,
  updated_at: OPENED,
  server_time: now,
});
const withEvidence = (now: string) => ({
  ...caseAt(now),
  evidence: [photo(evidenceId, now)],
  history: [opened, evidenceAdded],
  updated_at: EVIDENCE,
});
const inReview = (now: string) => ({
  ...withEvidence(now),
  state: "in_review",
  history: [opened, evidenceAdded, taken, toBuyer],
  updated_at: TAKEN,
});
const resolution = { outcome: "reservation_cancelled", message: decided, decided_at: RESOLVED, money };
const resolved = (now: string) => ({
  ...inReview(now),
  state: "resolved",
  on_hold: false,
  history: [opened, evidenceAdded, taken, toBuyer, resolvedEvent],
  resolution,
  updated_at: RESOLVED,
});
const appealed = (now: string) => ({
  ...resolved(now),
  state: "appealed",
  history: [opened, evidenceAdded, taken, toBuyer, resolvedEvent, appealedEvent],
  appeal: { statement: appealStatement, sent_at: APPEALED },
  updated_at: APPEALED,
});
const summaryOf = (c: ReturnType<typeof caseAt>) => ({
  id: c.id,
  reference: c.reference,
  kind: c.kind,
  state: c.state,
  subject: c.subject,
  on_hold: c.on_hold,
  opened_at: c.opened_at,
  updated_at: c.updated_at,
});

// The same case as Studio reads it.
const studioSubject = {
  ...subject,
  quantity: 1,
  reservation_state: "reserved",
  purchase_state: "ready",
  total_xof: 160_000,
  amount_due_xof: 160_000,
  deadline: "2026-12-03T17:00:00Z",
};
const note = "Boutique appelée : le modèle offert n’est plus en rayon.";
const studioCaseAt = (now: string) => ({
  id: caseId,
  reference: caseReference,
  kind: "pickup_problem",
  state: "in_review",
  opened_by: "buyer",
  account: debbyAccount,
  subject: studioSubject,
  statement,
  evidence: [photo(evidenceId, now)],
  on_hold: true,
  assignee: founder,
  history: [
    opened,
    evidenceAdded,
    { ...taken, by: founder },
    { ...toBuyer, by: founder },
    { kind: "note", at: TAKEN, text: note, by: founder },
  ],
  version: 5,
  opened_at: OPENED,
  updated_at: TAKEN,
  server_time: now,
});
const studioResolved = (now: string) => {
  const before = studioCaseAt(now);
  return {
    ...before,
    state: "resolved",
    // reservation_cancelled: the reservation reads `resolved`, its purchase cancelled, nothing left to pay.
    subject: { ...studioSubject, reservation_state: "resolved", purchase_state: "cancelled", amount_due_xof: 0 },
    on_hold: false,
    history: [...before.history, { ...resolvedEvent, by: founder }],
    resolution: { ...resolution, reason: decisionReason, by: founder },
    version: 6,
    updated_at: RESOLVED,
  };
};
const studioSummaryOf = (c: ReturnType<typeof studioCaseAt>) => ({
  id: c.id,
  reference: c.reference,
  kind: c.kind,
  state: c.state,
  opened_by: c.opened_by,
  account: c.account,
  subject_title: c.subject.title,
  on_hold: c.on_hold,
  assignee: c.assignee,
  opened_at: c.opened_at,
  updated_at: c.updated_at,
});

/** The same of Ben's case about what he paid, which has its problem and its branch, and waits for the shop. */
const { asked } = STUDIO_MONEY_CASES;
const askedSummary = {
  id: asked.id,
  reference: asked.reference,
  kind: asked.kind,
  problem: asked.money.problem,
  state: asked.state,
  opened_by: asked.opened_by,
  account: asked.account,
  branch: asked.shop.branch,
  subject_title: asked.money.order.for.variant.title,
  simulated: asked.money.simulated,
  waits_for_shop: true,
  on_hold: asked.on_hold,
  assignee: asked.assignee,
  opened_at: asked.opened_at,
  updated_at: asked.updated_at,
};

// Ben's lost number.
const RECOVERY = "2026-12-04T09:00:00Z";
const ACCESS = "2026-12-04T09:05:00Z";
const REVOKED = "2026-12-04T09:10:00Z";
const RECORDED = "2026-12-04T09:12:00Z";

const benAccount = { account_id: "acc_ben", reference: "B3KD-5RWU", phone_suffix: people.ben.phone_suffix };
const recoveryRef = { id: "cas_ben_recovery", reference: "R5JB-7TQS", kind: "account_recovery", state: "open" };
const recoveryStatement = "Numéro déclaré perdu par téléphone ; le client demande à sécuriser son compte.";
const accessReason = "Examiner la déclaration de numéro perdu.";
const revokeReason = "Numéro déclaré perdu ; sécuriser le compte.";
const access = {
  id: "acs_ben_1",
  case: recoveryRef,
  reason: accessReason,
  opened_by: founder,
  opened_at: ACCESS,
  expires_at: "2026-12-04T10:05:00Z",
};
const benView = (now: string, state: string, sessions: number, allowed: string[]) => ({
  access,
  account: {
    id: benAccount.account_id,
    reference: benAccount.reference,
    phone_suffix: benAccount.phone_suffix,
    state,
    zones: [zones.gounghin, zones.pissy],
    active_sessions: sessions,
    created_at: "2026-11-20T10:00:00Z",
    cases: [recoveryRef],
  },
  allowed_actions: allowed,
  server_time: now,
});

// Moderation, 2 December.
const REPORTED = "2026-12-02T09:05:00Z";
const DECIDED = "2026-12-02T10:15:00Z";
const reportedIntentId = "int_tv43_r";
const offerAwa = { id: "off_tv43_r_awa", branch: branches.maisonAwaGounghin, state: "sent", total_xof: 135_000 };
const intentReport = {
  id: "rpt_int_tv43_r",
  state: "open",
  branch: branches.wendElectroniquePissy,
  reason: "other",
  note: "La description promet un modèle qui n’existe pas au catalogue.",
  received_at: REPORTED,
};
const removalReason = "Signalement reçu. Suspendre pendant la vérification.";
const effect = { offers_suspended: 1, threads_read_only: 1, reservations_kept: 0 };
const removal = {
  id: "dec_int_tv43_r",
  intent_id: reportedIntentId,
  outcome: "removed",
  reason: removalReason,
  by: founder,
  decided_at: DECIDED,
  reports_decided: 1,
  applied: effect,
  suspended_offers: [{ ...offerAwa, state: "ended" }],
};
const shown = (value: { type: string; key: string; label: string; display: string; value: unknown }) => ({
  type: value.type,
  key: value.key,
  label: value.label,
  display: value.display,
  value: value.value,
});
const reportedIntent = (now: string) => ({
  id: reportedIntentId,
  state: "active",
  buyer: debbyAccount.reference,
  product: {
    kind: "family",
    entry_id: familyTv43.id,
    version: 2,
    title: familyTv43.title,
    image: imageTv43,
    archived: false,
  },
  requirements: [
    { ...shown(value43), importance: "required", source: "explicit", comparison: "equal" },
    { ...shown(wifiYes), importance: "required", source: "explicit" },
  ],
  condition: "new",
  quantity: 1,
  zones: [zones.gounghin, zones.pissy, zones.patteDoie],
  description: "Le modèle 43 pouces de la marque Écranor, garanti cinq ans.",
  accepts_alternatives: false,
  warranty: "required",
  photos: [] as unknown[],
  reports: [intentReport],
  offers: [offerAwa],
  threads: 1,
  reservations: 0,
  decisions: [] as unknown[],
  expires_at: "2026-12-09T08:00:00Z",
  created_at: "2026-12-02T08:00:00Z",
  server_time: now,
});

const reviewReport = {
  id: "rpt_rev_awa_b",
  state: "open",
  review_id: "rev_awa_b",
  branch: branches.maisonAwaGounghin,
  price_compliance: 5,
  accuracy: 5,
  availability: 4,
  service: 5,
  collection: 4,
  text: "Produit conforme, retrait bien organisé.",
  purchase_month: "2026-11",
  response: "Merci pour votre retour.",
  hidden: false,
  reason: "other",
  note: "Contenu contesté par la boutique.",
  received_at: REPORTED,
};
const keptReview = {
  ...reviewReport,
  state: "decided",
  decision: {
    outcome: "kept",
    reason: "L’avis décrit une expérience d’achat sans contenu interdit.",
    by: founder,
    decided_at: DECIDED,
  },
};

/** Alimentation Wend's words on its rice, reported (ADR-092). */
const detailsReport = {
  id: "rpt_details_wend_riz",
  state: "open",
  details_id: "sdt_alimentation_wend_riz_25kg",
  branch: branches.alimentationWendPissy,
  variant: { id: "var_riz_parfume_25kg", title: "Riz parfumé Marque du Marché · 25 kg" },
  shop_note: "Riz de cette année, sac bien fermé. On peut le mettre sur ta moto.",
  voice: { seconds: 14 },
  saved_at: "2026-12-02T08:40:00Z",
  shown: true,
  hidden: false,
  reason: "contact_details",
  note: "La boutique donne son numéro dans l'enregistrement.",
  received_at: "2026-12-02T09:40:00Z",
};
/** Its own photos of the rice, reported (ADR-104): two, with neither note nor recording. */
const photosReport = {
  id: "rpt_details_wend_photos",
  state: "open",
  details_id: "sdt_alimentation_wend_riz_25kg_photos",
  branch: branches.alimentationWendPissy,
  variant: { id: "var_riz_parfume_25kg", title: "Riz parfumé Marque du Marché · 25 kg" },
  photos: ["upl_wend_riz_1", "upl_wend_riz_2"].map((uploadId) => ({
    id: uploadId,
    url: signed(`checked/${uploadId}`),
    small_url: signed(`small/${uploadId}`),
    url_expires_at: hourAfter("2026-12-02T10:00:00Z"),
  })),
  saved_at: "2026-12-02T09:20:00Z",
  shown: true,
  hidden: false,
  reason: "contact_details",
  note: "Un numéro est écrit sur le sac.",
  received_at: "2026-12-02T09:50:00Z",
};
const hiddenDetails = {
  ...detailsReport,
  state: "decided",
  shown: false,
  hidden: true,
  decision: {
    outcome: "hidden",
    reason: "Numéro de téléphone donné dans l'enregistrement.",
    by: founder,
    decided_at: "2026-12-02T10:20:00Z",
  },
};
/** What Maison Awa · Gounghin says of itself on its page, reported (ADR-099): no product. */
const presentationReport = {
  id: "rpt_details_awa_page",
  state: "open",
  details_id: "sdt_maison_awa_page",
  branch: branches.maisonAwaGounghin,
  shop_note: "Du neuf, essayé devant vous au comptoir. On vous aide à choisir et à charger.",
  voice: { seconds: 18 },
  saved_at: "2026-12-02T08:20:00Z",
  shown: true,
  hidden: false,
  reason: "contact_details",
  note: "Un numéro est dit dans l'enregistrement.",
  received_at: "2026-12-02T09:45:00Z",
};
const recordingLink = {
  url: "https://storage.example.invalid/object/sign/monbro-private/voice/upl_wend_voix_1?token=mock",
  url_expires_at: "2026-12-02T09:51:00Z",
  seconds: 14,
  server_time: "2026-12-02T09:41:00Z",
};
const messageReport = {
  id: "rpt_msg_awa_r",
  state: "open",
  message_id: "msg_tv43_r_awa_2",
  thread_id: "thr_tv43_r_awa",
  branch: branches.maisonAwaGounghin,
  author: "buyer",
  body: "Vos prix sont du vol, vous êtes des escrocs.",
  sent_at: "2026-12-02T09:15:00Z",
  reported_by: "branch",
  reason: "abusive",
  note: "Insultes envers la boutique.",
  received_at: "2026-12-02T09:20:00Z",
};
const hiddenMessage = {
  ...messageReport,
  state: "decided",
  decision: {
    outcome: "hidden",
    reason: "Propos injurieux envers la boutique.",
    by: founder,
    decided_at: "2026-12-02T10:20:00Z",
  },
};

const emptyPage = (now: string) => ({ items: [], server_time: now });

export const SUPPORT_EXAMPLES: Record<string, Examples> = {
  createSupportCase: {
    pickup_problem: {
      summary: "Debby reports, at the counter, that the television shown isn't the one offered: the purchase is held",
      value: caseAt(OPENED),
    },
    payment_problem: {
      summary: "Debby reports, from a payment, a refund that hasn't come: nothing of the shop's is held",
      value: PAYMENT_CASES.opened,
    },
  },
  listMySupportCases: {
    one: {
      summary: "Debby's case, in review, holding her reservation",
      value: { items: [summaryOf(inReview(TAKEN))], server_time: TAKEN },
    },
    payment: {
      summary: "Debby's case about a payment",
      value: { items: [PAYMENT_CASES.summary], server_time: PAYMENT_CASES.open.server_time },
    },
    none: { summary: "No case", value: emptyPage(TAKEN) },
  },
  getSupportCase: {
    in_review: { summary: "Taken: support asked the shop, the purchase still held", value: inReview(TAKEN) },
    resolved: {
      summary: "Resolved: the reservation cancelled, nothing paid, nothing to refund",
      value: resolved(RESOLVED),
    },
    appeal_answered: {
      summary: "The appeal answered: the resolution stands",
      value: {
        ...appealed(ANSWERED),
        state: "resolved",
        history: [opened, evidenceAdded, taken, toBuyer, resolvedEvent, appealedEvent, answeredEvent],
        appeal: { statement: appealStatement, sent_at: APPEALED, answer: appealAnswer, answered_at: ANSWERED },
        updated_at: ANSWERED,
      },
    },
    payment: { summary: "About a payment: a refund that hasn't come, just reported", value: PAYMENT_CASES.open },
    refund_waiting: {
      summary: "About a payment, decided for Debby: the refund waits for the shop's money to come back",
      value: PAYMENT_CASES.waiting,
    },
  },
  addSupportCaseMessage: {
    photo_added: { summary: "The photo that failed sent again, into the same case", value: withEvidence(EVIDENCE) },
  },
  appealSupportCase: {
    appealed: { summary: "Debby contests the resolution", value: appealed(APPEALED) },
  },
  searchStudioAccounts: {
    found: {
      summary: "One account ends with these digits: masked, with its open case",
      value: {
        items: [
          {
            ...debbyAccount,
            cases: [{ id: caseId, reference: caseReference, kind: "pickup_problem", state: "in_review" }],
          },
        ],
        more: false,
        server_time: "2026-12-03T11:40:00Z",
      },
    },
    none: {
      summary: "Aucun compte trouvé",
      value: { items: [], more: false, server_time: "2026-12-03T11:40:00Z" },
    },
  },
  createStudioSupportCase: {
    recovery: {
      summary: "A recovery case for Ben's account, his number reported lost",
      value: {
        id: recoveryRef.id,
        reference: recoveryRef.reference,
        kind: "account_recovery",
        state: "open",
        opened_by: "studio",
        account: benAccount,
        statement: recoveryStatement,
        evidence: [],
        on_hold: false,
        history: [{ kind: "opened", at: RECOVERY, text: recoveryStatement, by: founder }],
        version: 1,
        opened_at: RECOVERY,
        updated_at: RECOVERY,
        server_time: RECOVERY,
      },
    },
  },
  openStudioAccount: {
    opened: {
      summary: "Ben's account opened for the recovery case, still masked",
      value: benView(ACCESS, "active", 2, ["revoke_sessions", "record_recovery", "record_deletion"]),
    },
  },
  getStudioAccount: {
    recovery_recorded: {
      summary: "After the sessions were revoked and the recovery recorded",
      value: benView(RECORDED, "recovery_requested", 0, ["revoke_sessions", "record_deletion"]),
    },
  },
  revokeStudioAccountSessions: {
    revoked: {
      summary: "Two sessions ended",
      value: {
        id: "act_ben_revoke",
        kind: "revoke_sessions",
        case: recoveryRef,
        reason: revokeReason,
        by: founder,
        at: REVOKED,
        sessions_ended: 2,
        state_before: "active",
        state_after: "active",
        active_sessions_after: 0,
        server_time: REVOKED,
      },
    },
  },
  recordStudioAccountRequest: {
    recovery: {
      summary: "The recovery recorded: more proof needed before the payment history",
      value: {
        id: "act_ben_recovery",
        kind: "record_recovery",
        case: recoveryRef,
        reason: revokeReason,
        by: founder,
        at: RECORDED,
        state_before: "active",
        state_after: "recovery_requested",
        active_sessions_after: 0,
        server_time: RECORDED,
      },
    },
  },
  listStudioSupportCases: {
    queue: {
      summary: "Debby's held case first",
      value: { items: [studioSummaryOf(studioCaseAt(TAKEN))], server_time: TAKEN },
    },
    empty: { summary: "Aucun dossier à traiter", value: emptyPage(TAKEN) },
    money: {
      summary: "Ben's case about what he paid, whose shop was asked",
      value: { items: [askedSummary], server_time: asked.server_time },
    },
  },
  getStudioSupportCase: {
    in_review: { summary: "Debby's case with the internal note", value: studioCaseAt(TAKEN) },
    ...purchases.getStudioSupportCase,
  },
  updateStudioSupportCase: {
    noted: { summary: "An internal note added: the buyer never reads it", value: studioCaseAt(TAKEN) },
    taken_again: {
      summary: "A sale reported again, taken: it holds none of the shop's money (FQ145)",
      value: STUDIO_MONEY_CASES.reported_again,
    },
  },
  resolveStudioSupportCase: {
    resolved: {
      summary: "Resolved: the reservation released, its units free, its code invalid, nothing to pay",
      value: studioResolved(RESOLVED),
    },
    ...purchases.resolveStudioSupportCase,
  },
  listStudioIntentReports: {
    one: {
      summary: "One reported request, the buyer masked",
      value: {
        items: [
          {
            intent_id: reportedIntentId,
            title: familyTv43.title,
            condition: "new",
            quantity: 1,
            buyer: debbyAccount.reference,
            reasons: ["other"],
            reports: 1,
            state: "open",
            first_reported_at: REPORTED,
          },
        ],
        server_time: "2026-12-02T10:00:00Z",
      },
    },
    decided: {
      summary: "After the decision: removed",
      value: {
        items: [
          {
            intent_id: reportedIntentId,
            title: familyTv43.title,
            condition: "new",
            quantity: 1,
            buyer: debbyAccount.reference,
            reasons: ["other"],
            reports: 1,
            state: "decided",
            outcome: "removed",
            first_reported_at: REPORTED,
          },
        ],
        server_time: DECIDED,
      },
    },
    empty: { summary: "Aucun dossier à traiter", value: emptyPage("2026-12-02T10:00:00Z") },
  },
  getStudioIntent: {
    reported: { summary: "The reported request, without its budget", value: reportedIntent("2026-12-02T10:00:00Z") },
    removed: {
      summary: "After its removal: Maison Awa's offer ended for it",
      value: {
        ...reportedIntent(DECIDED),
        state: "removed",
        reports: [{ ...intentReport, state: "decided" }],
        offers: [{ ...offerAwa, state: "ended" }],
        decisions: [removal],
      },
    },
  },
  previewStudioIntentRemoval: {
    preview: {
      summary: "Removing it suspends Maison Awa's offer and makes one thread read-only",
      value: {
        preview_id: "prv_int_tv43_r",
        intent_id: reportedIntentId,
        buyer: debbyAccount.reference,
        offers: [offerAwa],
        effect,
        expires_at: "2026-12-02T10:20:00Z",
        server_time: "2026-12-02T10:10:00Z",
      },
    },
  },
  removeStudioIntent: {
    removed: { summary: "Removed, as previewed", value: removal },
  },
  dismissStudioIntentReports: {
    dismissed: {
      summary: "Another request's reports dismissed: it stays",
      value: {
        id: "dec_int_tv43_c",
        intent_id: "int_tv43_c",
        outcome: "dismissed",
        reason: "La demande décrit un produit du catalogue.",
        by: founder,
        decided_at: DECIDED,
        reports_decided: 2,
      },
    },
  },
  listStudioReviewReports: {
    one: {
      summary: "Maison Awa's reported review",
      value: { items: [reviewReport], server_time: "2026-12-02T10:00:00Z" },
    },
    empty: { summary: "Aucun dossier à traiter", value: emptyPage("2026-12-02T10:00:00Z") },
  },
  getStudioReviewReport: {
    open: { summary: "The review, its response and the report", value: reviewReport },
    kept: { summary: "Kept, with the reason", value: keptReview },
  },
  decideStudioReviewReport: {
    kept: { summary: "Kept: the review stays public", value: keptReview },
  },
  listStudioMessageReports: {
    one: {
      summary: "A reported message, as its snapshot",
      value: { items: [messageReport], server_time: "2026-12-02T10:00:00Z" },
    },
    empty: { summary: "No reported message", value: emptyPage("2026-12-02T10:00:00Z") },
  },
  getStudioMessageReport: {
    open: { summary: "The message as reported, and the report", value: messageReport },
    hidden: { summary: "Hidden, with the reason", value: hiddenMessage },
  },
  decideStudioMessageReport: {
    hidden: { summary: "Hidden: it reads hidden in its thread, and stays recorded", value: hiddenMessage },
  },
  listStudioDetailsReports: {
    one: {
      summary: "What a shop says of a rice, reported by a buyer",
      value: { items: [detailsReport], server_time: "2026-12-02T10:00:00Z" },
    },
    with_presentation: {
      summary: "The same, and what another shop says of itself on its page",
      value: { items: [detailsReport, presentationReport], server_time: "2026-12-02T10:00:00Z" },
    },
    with_photos: {
      summary: "The same, and photos a shop added to a product (ADR-104)",
      value: { items: [detailsReport, photosReport], server_time: "2026-12-02T10:00:00Z" },
    },
    empty: { summary: "None reported", value: emptyPage("2026-12-02T10:00:00Z") },
  },
  getStudioDetailsReport: {
    open: { summary: "The note and the recording as reported, and the report", value: detailsReport },
    hidden: { summary: "Hidden, with the reason", value: hiddenDetails },
    presentation: { summary: "What a shop says of itself on its page, reported", value: presentationReport },
    photos: { summary: "Photos a shop added to a product, reported", value: photosReport },
  },
  getStudioDetailsRecording: {
    address: { summary: "Where the operator hears it", value: recordingLink },
  },
  decideStudioDetailsReport: {
    hidden: { summary: "Hidden: no buyer reads or hears it any more", value: hiddenDetails },
    kept: {
      summary: "Kept: nothing changes",
      value: {
        ...detailsReport,
        state: "decided",
        decision: {
          outcome: "kept",
          reason: "La boutique décrit son produit, sans rien d'interdit.",
          by: founder,
          decided_at: "2026-12-02T10:20:00Z",
        },
      },
    },
  },
  createShopRecording: {
    recording: {
      summary: "Where to put the recording",
      value: {
        recording_id: "upl_boutique_a_voix_1",
        upload_url: "https://storage.example.invalid/upload/sign/pending/upl_boutique_a_voix_1?token=mock",
        headers: [
          { name: "Content-Type", value: "audio/mp4" },
          { name: "Cache-Control", value: "no-store" },
        ],
        expires_at: "2026-12-02T08:55:00Z",
        server_time: "2026-12-02T08:40:00Z",
      },
    },
  },
  getShopRecordingUpload: {
    ready: {
      summary: "Checked: fourteen seconds, ready to save",
      value: {
        id: "upl_boutique_a_voix_1",
        status: "ready",
        seconds: 14,
        created_at: "2026-12-02T08:40:00Z",
        ready_at: "2026-12-02T08:40:05Z",
        server_time: "2026-12-02T08:40:06Z",
      },
    },
    processing: {
      summary: "Still being checked",
      value: {
        id: "upl_boutique_a_voix_1",
        status: "processing",
        created_at: "2026-12-02T08:40:00Z",
        server_time: "2026-12-02T08:40:02Z",
      },
    },
    too_long: {
      summary: "Refused: past 30 seconds",
      value: {
        id: "upl_boutique_a_voix_2",
        status: "rejected",
        rejection: "length",
        created_at: "2026-12-02T08:40:00Z",
        server_time: "2026-12-02T08:40:06Z",
      },
    },
  },
  getShopRecording: {
    address: { summary: "Where to hear it, for ten minutes at most", value: recordingLink },
  },
  reportShopDetails: {
    received: {
      summary: "Report received",
      value: { id: "rpt_details_wend_riz", received_at: "2026-12-02T09:40:00Z" },
    },
  },
};
