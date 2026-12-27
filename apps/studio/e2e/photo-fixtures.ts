// S02 / Photothèque's answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against
// the contract). The contract's own examples point at `storage.example.invalid`, which Studio refuses;
// these point at the smoke tests' storage origin (playwright.config.ts's SUPABASE_URL), whose `PUT`s
// and images e2e/photos.spec.ts answers itself, with no picture: every image here is the labelled
// missing state or a request answered empty (FQ56; T60). The story follows the contract's
// (packages/contracts src/fixtures/catalog-v2.ts): Ben sends a photograph of the Télésahel 43TS at
// 08:10 on 2 December; it's checked and waits for review; he approves it as exact at 08:40, or
// refuses it. The library adds the other states.
import { messageOf, type ErrorCodeName } from "@monbro/contracts";

import type { WebFixture } from "./fixtures.ts";

export const STORAGE = "https://storage.monbro.test";
const PUBLIC = `${STORAGE}/storage/v1/object/public/monbro-public/catalog`;
export const ORIGINAL = `${STORAGE}/storage/v1/object/sign/monbro-private/catalog/img_telesahel_43ts?token=web-read`;
export const UPLOAD = `${STORAGE}/storage/v1/object/upload/sign/monbro-private/pending/upl_studio_img_web_new?token=web-upload`;

/** One transparent pixel, as a PNG: something to draw, and no picture. */
export const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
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
const readUrl = {
  operation: "createCatalogImageReadUrl",
  method: "POST",
  path: "/v1/studio/catalog-images/{image_id}/read-urls",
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
// Approved as representative, its derivatives not made yet.
const approvedRepresentative = {
  ...toReview,
  ...decided,
  state: "approved",
  kind: "representative",
  rights_basis: "licensed",
  source: "Licence de l’agence Sahel Images, contrat 2026-14",
  alt_text: "Téléviseur 43 pouces, vu de face",
};
const rejected = {
  ...toReview,
  ...decided,
  state: "rejected",
  reason: "Un numéro de téléphone est visible sur le carton.",
};
// The contract's revoked Écranor photograph.
const revoked = image({
  id: "img_ecranor_43ex1",
  state: "revoked",
  width: 1600,
  height: 1600,
  checksum: "3f0a9c1e5b7d2f4a6c8e0b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a",
  kind: "exact",
  exact_for: ecranor,
  rights_basis: "owned",
  source: "Photographie Mon Bro, prise en boutique le 30 novembre 2026",
  alt_text: "Téléviseur Écranor 43EX1, vu de face",
  reason: "Droits de la photographie à vérifier.",
  uploaded_at: "2026-12-01T09:50:00Z",
  decided_by: ben,
  decided_at: "2026-12-02T08:20:00Z",
  version: 4,
});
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
// R08: a family's look shown by two variants, withdrawn with no replacement.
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

const refused = image({ id: "img_web_refused", state: "refused", refusal: "dimensions", version: 2 });
const checking = image({ id: "img_web_checking", state: "checking", content_type: "image/png" });
const uploading = image({ id: "img_web_new", state: "uploading", content_type: "image/webp" });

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

export const PHOTO_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // F25's library, newest first, a state of each kind, with a next page.
  "web-photos": {
    ...list,
    body: { items: [uploading, checking, toReview, refused, revoked, approvedFamily], next_cursor: "web-photos-2" },
  },
  "web-photos-last": { ...list, body: { items: [approvedFamily] } },
  "web-photos-to-review": { ...list, body: { items: [toReview] } },
  "web-photos-empty": { ...list, body: { items: [] } },
  "web-photo-to-review": { ...read, body: toReview },
  // Read as the page opens and after the variant search, then again after the decision.
  "web-photo-to-review-then-approved": {
    ...read,
    body: approvedExact,
    inTurn: [toReview, toReview, approvedExact],
  },
  // Read as the page opens, then again after the decision.
  "web-photo-to-review-then-representative": {
    ...read,
    body: approvedRepresentative,
    inTurn: [toReview, approvedRepresentative],
  },
  "web-photo-to-review-then-rejected": { ...read, body: rejected, inTurn: [toReview, rejected] },
  "web-photo-approved": { ...read, body: approvedExact },
  "web-photo-rejected": { ...read, body: rejected },
  "web-photo-revoked": { ...read, body: revoked },
  "web-photo-refused": { ...read, body: refused },
  "web-photo-checking": { ...read, body: checking },
  "web-photo-uploading": { ...read, body: uploading },
  // The original, for four and a half minutes, at the smoke tests' storage origin.
  "web-photo-original": {
    ...readUrl,
    body: { url: ORIGINAL, expires_at: "2026-12-02T08:44:30Z", server_time: SERVER_TIME },
  },
  "web-photo-approve-exact": { ...decide, body: approvedExact },
  "web-photo-approve-representative": { ...decide, body: approvedRepresentative },
  "web-photo-reject": { ...decide, body: rejected },
  "web-photo-decision-conflict": {
    ...decide,
    status: 409,
    body: error("STATE_CONFLICT", "req_web_photo_conflict"),
  },
  "web-photo-decision-shows": {
    ...decide,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_photo_shows", "shows"),
  },
  // The approved images a choice is made from (state=approved): the Télésahel's own, the Écranor's
  // (exact for another variant), and the family's representative look.
  "web-photos-approved": { ...list, body: { items: [approvedExact, approvedEcranor, approvedFamily] } },
  // The same once the Télésahel photograph is withdrawn.
  "web-photos-approved-after": { ...list, body: { items: [approvedEcranor, approvedFamily] } },
  "web-photos-approved-long": {
    ...list,
    body: { items: [approvedExact, approvedTelesahelNew, approvedEcranor, approvedFamily, ...looks] },
  },
  "web-photo-revoked-telesahel": { ...read, body: revokedTelesahel },
  "web-photo-approved-shared": { ...read, body: approvedShared },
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
  "web-photo-revoke-replaced": {
    ...revoke,
    body: revocation([{ entry: telesahel, now_shows: "image", image_id: "img_smart_tv_43" }]),
  },
  "web-photo-revoke-version": {
    ...revoke,
    status: 409,
    body: error("VERSION_CONFLICT", "req_web_revoke_version"),
  },
  "web-photo-revoke-state": { ...revoke, status: 409, body: error("STATE_CONFLICT", "req_web_revoke_state") },
  "web-photo-revoke-replacement": {
    ...revoke,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_revoke_replacement", "replacement_image_id"),
  },
  "web-photo-revoke-forbidden": { ...revoke, status: 403, body: error("FORBIDDEN", "req_web_revoke_forbidden") },
  "web-photo-ticket": { ...upload, body: ticket },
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
