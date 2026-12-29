// The products' photos in Studio's smoke tests, where the contract's examples don't give them (e2e/fixtures.ts says how
// the test front serves them, and e2e/geography.spec.ts checks each against the contract). The contract's own examples
// point at `storage.example.invalid`, which Studio refuses; these point at the smoke tests' storage origin
// (playwright.config.ts's SUPABASE_URL), whose `PUT`s and images e2e/storage.ts answers itself, with no picture of
// anything: every image here is the labelled missing state, a request answered empty, or a plain ground (FQ56; T60).
// The story follows the contract's (packages/contracts src/fixtures/catalog-v2.ts): Ben sends a photograph of the
// Télésahel 43TS on 2 December; it's checked, approved as exact at 08:40 and put on the product.
import { messageOf, type ErrorCodeName } from "@monbro/contracts";

import type { WebFixture } from "./fixtures.ts";

export const STORAGE = "https://storage.monbro.test";
const PUBLIC = `${STORAGE}/storage/v1/object/public/monbro-public/catalog`;
export const UPLOAD = `${STORAGE}/storage/v1/object/upload/sign/monbro-private/pending/upl_studio_img_web_new?token=web-upload`;

const SERVER_TIME = "2026-12-02T08:40:00Z";

const ben = { user_id: "usr_founder", display_name: "Ben" };
const telesahel = { id: "var_telesahel_43ts", kind: "variant", title: "Télésahel 43TS · 43 pouces" };
const ecranor = { id: "var_ecranor_43ex1", kind: "variant", title: "Écranor 43EX1 · 43 pouces" };
const tv43 = { id: "prd_smart_tv_43", kind: "family", title: "Smart TV 43 pouces" };
const sizes = (image: string) =>
  [160, 320, 640, 1200].map((width) => ({ width, url: `${PUBLIC}/${image}/1/${String(width)}.jpg` }));

/** The image a public card carries (the contract's CatalogImage). */
export const PHOTO_ON_CARD = {
  id: "img_telesahel_43ts",
  kind: "exact",
  alt_text: "Téléviseur Télésahel 43TS, vu de face",
  sizes: sizes("img_telesahel_43ts"),
};

const list = {
  operation: "listStudioCatalogImages",
  method: "GET",
  path: "/v1/studio/catalog-images",
  status: 200,
} as const;
const read = {
  operation: "getStudioCatalogImage",
  method: "GET",
  path: "/v1/studio/catalog-images/{image_id}",
  status: 200,
} as const;
const decide = {
  operation: "decideCatalogImage",
  method: "POST",
  path: "/v1/studio/catalog-images/{image_id}/decisions",
  status: 201,
} as const;
const revoke = {
  operation: "revokeCatalogImage",
  method: "POST",
  path: "/v1/studio/catalog-images/{image_id}/revocations",
  status: 201,
} as const;
const upload = {
  operation: "createStudioCatalogUpload",
  method: "POST",
  path: "/v1/studio/catalog-images",
  status: 201,
} as const;

const error = (code: ErrorCodeName, request_id: string, param?: string) => ({
  code,
  message: messageOf(code),
  request_id,
  ...(param === undefined ? {} : { param }),
});

const image = <T extends object>(fields: T) => ({
  content_type: "image/jpeg",
  used_by: [],
  uploaded_by: ben,
  uploaded_at: "2026-12-02T08:10:00Z",
  version: 1,
  ...fields,
});

// The contract's image to review (F26).
const toReview = image({
  id: "img_telesahel_43ts",
  state: "to_review",
  width: 1400,
  height: 1400,
  checksum: "9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3f0a9c1e5b7d2f4a6c8e",
  version: 2,
});
const decided = { decided_by: ben, decided_at: SERVER_TIME, version: 3 };
const approvedExact = {
  ...toReview,
  ...decided,
  state: "approved",
  kind: "exact",
  exact_for: telesahel,
  rights_basis: "owned",
  source: "Photographie Mon Bro, prise en boutique le 1er décembre 2026",
  alt_text: "Téléviseur Télésahel 43TS, vu de face",
  sizes: sizes("img_telesahel_43ts"),
  used_by: [telesahel],
};
// A family's look, approved, shown by the family.
const approvedFamily = image({
  id: "img_smart_tv_43",
  state: "approved",
  width: 1200,
  height: 1200,
  checksum: "1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3f0a9c1e5b7d2f4a6c8e9b",
  kind: "representative",
  rights_basis: "permission",
  source: "Autorisation écrite de Télésahel, 28 novembre 2026",
  alt_text: "Téléviseur 43 pouces, vu de face",
  sizes: sizes("img_smart_tv_43"),
  used_by: [tv43],
  uploaded_at: "2026-11-30T15:00:00Z",
  decided_by: ben,
  decided_at: "2026-11-30T16:00:00Z",
  version: 3,
});
// Another exact photograph, approved for the Écranor 43EX1: it fits that variant alone.
const approvedEcranor = image({
  id: "img_ecranor_43ex1_v2",
  state: "approved",
  width: 1600,
  height: 1600,
  checksum: "5b7d2f4a6c8e0b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3f0a9c1e",
  kind: "exact",
  exact_for: ecranor,
  rights_basis: "owned",
  source: "Photographie Mon Bro, prise en boutique le 2 décembre 2026",
  alt_text: "Téléviseur Écranor 43EX1, vu de face",
  sizes: sizes("img_ecranor_43ex1_v2"),
  used_by: [ecranor],
  uploaded_at: "2026-12-02T08:00:00Z",
  decided_by: ben,
  decided_at: "2026-12-02T08:30:00Z",
  version: 3,
});
// R06's long list: more approved images that fit the Télésahel 43TS, one exact, the others showing a
// family's look.
const looks = [
  ["img_tv_43_a", "Smart TV 43 pouces", "Téléviseur 43 pouces, vu de face"],
  ["img_tv_43_b", "Smart TV 43 pouces", "Téléviseur 43 pouces, vu de côté"],
  ["img_tv_32", "Smart TV 32 pouces", "Téléviseur 32 pouces, vu de face"],
  ["img_tv_50", "Smart TV 50 pouces", "Téléviseur 50 pouces, vu de face"],
].map(([id = "", family = "", alt_text = ""], index) => ({
  ...approvedFamily,
  id,
  checksum: String(index + 2).repeat(64),
  source: `Autorisation écrite, dossier ${String(index + 1)}`,
  alt_text,
  sizes: sizes(id),
  used_by: [{ id: `prd_${id.slice(4)}`, kind: "family", title: family }],
}));
const approvedTelesahelNew = {
  ...approvedExact,
  id: "img_telesahel_43ts_v2",
  checksum: "7".repeat(64),
  sizes: sizes("img_telesahel_43ts_v2"),
  used_by: [],
};
// R08: a family's look shown by two variants, withdrawn.
const approvedShared = { ...approvedFamily, used_by: [telesahel, ecranor] };
const revokedShared = {
  ...approvedFamily,
  state: "revoked",
  sizes: undefined,
  used_by: [],
  reason: "Droits de la photographie à vérifier.",
  decided_at: "2026-12-02T11:00:00Z",
  version: 4,
};
// F27: Ben withdraws the Télésahel photograph at 11:00, its rights to be checked. Its record keeps
// what its approval recorded; no entry shows it any more, and its derivatives are gone.
const revokedTelesahel = {
  ...toReview,
  state: "revoked",
  kind: "exact",
  exact_for: telesahel,
  rights_basis: "owned",
  source: "Photographie Mon Bro, prise en boutique le 1er décembre 2026",
  alt_text: "Téléviseur Télésahel 43TS, vu de face",
  reason: "Droits de la photographie à vérifier.",
  decided_by: ben,
  decided_at: "2026-12-02T11:00:00Z",
  version: 4,
};
const revocation = (entries: readonly unknown[]) => ({
  image: revokedTelesahel,
  entries,
  revoked_at: "2026-12-02T11:00:00Z",
  server_time: "2026-12-02T11:00:00Z",
});

// The file an operator sends: on its way, checked, refused by the worker, then approved for the Télésahel 43TS, its
// derivatives not made yet, then made.
const newToReview = { ...toReview, id: "img_web_new", checksum: "8".repeat(64), uploaded_at: SERVER_TIME };
const newChecking = image({ id: "img_web_new", state: "checking", uploaded_at: SERVER_TIME });
const newRefused = image({ id: "img_web_new", state: "refused", refusal: "dimensions", version: 2 });
const newShown = {
  ...approvedExact,
  id: "img_web_new",
  checksum: "8".repeat(64),
  uploaded_at: SERVER_TIME,
  source: "Mon Bro",
  sizes: sizes("img_web_new"),
};
const newApproved = { ...newShown, sizes: undefined };
const newRevoked = {
  ...newApproved,
  state: "revoked",
  used_by: [],
  reason: "Droits de la photographie à vérifier.",
  decided_at: "2026-12-02T11:00:00Z",
  version: 4,
};
const theOthers = {
  img_telesahel_43ts: approvedExact,
  img_telesahel_43ts_v2: approvedTelesahelNew,
  img_smart_tv_43: approvedFamily,
  ...Object.fromEntries(looks.map((look) => [look.id, look])),
};
// A second file of the same press (ADR-084), of the same very product.
const secondOf = <T extends object>(photo: T) => ({ ...photo, id: "img_web_second", checksum: "9".repeat(64) });
const secondShown = {
  ...secondOf(newShown),
  alt_text: "Télésahel 43TS · 43 pouces, photo 5",
  sizes: sizes("img_web_second"),
};

const ticket = {
  image_id: "img_web_new",
  upload: {
    upload_id: "upl_studio_img_web_new",
    upload_url: UPLOAD,
    headers: [
      { name: "Content-Type", value: "image/jpeg" },
      { name: "Cache-Control", value: "no-store" },
    ],
    expires_at: "2026-12-02T08:50:00Z",
    server_time: SERVER_TIME,
  },
};

const secondTicket = {
  ...ticket,
  image_id: "img_web_second",
  upload: { ...ticket.upload, upload_id: "upl_studio_img_web_second" },
};
// The same file sent again, for a new general product (ADR-083).
const copyTicket = {
  ...ticket,
  image_id: "img_web_copy",
  upload: { ...ticket.upload, upload_id: "upl_studio_img_web_copy" },
};
const copyToReview = { ...newToReview, id: "img_web_copy" };
const copyShown = {
  ...approvedFamily,
  id: "img_web_copy",
  checksum: "8".repeat(64),
  uploaded_at: SERVER_TIME,
  source: "Mon Bro",
  sizes: sizes("img_web_copy"),
  used_by: [],
};

export const PHOTO_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-photo-approved": { ...read, body: approvedExact, bodies: theOthers },
  "web-photo-approved-shared": { ...read, body: approvedShared },
  "web-photo-revoked-telesahel": { ...read, body: revokedTelesahel },
  // The photo a file made, beside those the product may show: still being checked once, then checked; and, once
  // approved, its public sizes on their way, then made.
  "web-photo-sent": {
    ...read,
    body: newShown,
    bodies: theOthers,
    inTurn: [newChecking, newToReview, newApproved, newShown],
  },
  // Checked already, and its sizes made as soon as it's approved.
  "web-photo-sent-checked": { ...read, body: newShown, bodies: theOthers, inTurn: [newToReview, newShown] },
  // Approved, its sizes not made whatever the time; then made.
  "web-photo-sent-unmade": { ...read, body: newApproved, bodies: theOthers, inTurn: [newToReview, newApproved] },
  "web-photo-sent-made": { ...read, body: newShown, bodies: theOthers },
  // Withdrawn since.
  "web-photo-sent-revoked": { ...read, body: newRevoked, bodies: theOthers },
  // Still to review whenever it's read.
  "web-photo-sent-to-review": { ...read, body: newToReview, bodies: theOthers },
  "web-photo-sent-refused": { ...read, body: newRefused, bodies: theOthers },
  // The photo of a product being added (ADR-083): looked for before the product is created, then approved on it.
  "web-photo-added": {
    ...read,
    body: newShown,
    bodies: theOthers,
    inTurn: [newChecking, newToReview, newToReview, newApproved, newShown],
  },
  // A photo sent twice, once for the product and once for its new general product: checked, then its sizes made. The
  // product's is looked for first, before anything is created.
  "web-photos-sent-checked": {
    ...read,
    body: newShown,
    inTurnById: {
      img_web_new: [newToReview, newToReview, newShown],
      img_web_second: [secondOf(newToReview), secondOf(newToReview), secondShown],
      img_web_copy: [copyToReview, copyShown],
    },
  },
  // Two files of one press: each checked, then its sizes made; the second refused by the worker.
  "web-photos-two-checked": {
    ...read,
    body: newShown,
    bodies: { ...theOthers, img_web_second: secondShown },
    inTurnById: { img_web_new: [newToReview, newShown], img_web_second: [secondOf(newToReview), secondShown] },
  },
  "web-photos-two-one-refused": {
    ...read,
    body: newShown,
    bodies: { ...theOthers, img_web_second: secondOf(newRefused) },
    inTurnById: { img_web_new: [newToReview, newShown] },
  },
  "web-photo-approve": { ...decide, body: newApproved },
  "web-photo-approve-forbidden": { ...decide, status: 403, body: error("FORBIDDEN", "req_web_photo_approve") },
  // The approved photos a choice is made from (state=approved): the Télésahel's own, the Écranor's (exact for another
  // variant), and the family's representative look.
  "web-photos-approved": { ...list, body: { items: [approvedExact, approvedEcranor, approvedFamily] } },
  "web-photos-approved-long": {
    ...list,
    body: { items: [approvedExact, approvedTelesahelNew, approvedEcranor, approvedFamily, ...looks] },
  },
  // More than a page of them.
  "web-photos-approved-more": { ...list, body: { items: [approvedTelesahelNew, approvedFamily], next_cursor: "c2" } },
  "web-photos-none": { ...list, body: { items: [] } },
  "web-photo-revoke-shared": {
    ...revoke,
    body: {
      ...revocation([
        { entry: telesahel, now_shows: "placeholder" },
        { entry: ecranor, now_shows: "placeholder" },
      ]),
      image: revokedShared,
    },
  },
  "web-photo-revoke": { ...revoke, body: revocation([{ entry: telesahel, now_shows: "placeholder" }]) },
  "web-photo-revoke-version": {
    ...revoke,
    status: 409,
    body: error("VERSION_CONFLICT", "req_web_revoke_version"),
  },
  "web-photo-revoke-state": { ...revoke, status: 409, body: error("STATE_CONFLICT", "req_web_revoke_state") },
  "web-photo-revoke-forbidden": { ...revoke, status: 403, body: error("FORBIDDEN", "req_web_revoke_forbidden") },
  "web-photo-ticket": { ...upload, body: ticket },
  "web-photo-ticket-twice": { ...upload, body: ticket, inTurn: [ticket, copyTicket] },
  // Two photos and the main one's copy, in the order they're sent (ADR-084).
  "web-photo-ticket-three": { ...upload, body: ticket, inTurn: [ticket, secondTicket, copyTicket] },
  "web-photo-ticket-two": { ...upload, body: ticket, inTurn: [ticket, secondTicket] },
  // The same key once the file arrived.
  "web-photo-ticket-arrived": {
    ...upload,
    status: 409,
    body: error("STATE_CONFLICT", "req_web_photo_arrived"),
  },
  "web-photo-ticket-forbidden": {
    ...upload,
    status: 403,
    body: error("FORBIDDEN", "req_web_photo_forbidden"),
  },
};
