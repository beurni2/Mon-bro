// S02 / Photo retirée's form and answer on Studio's server (src/revocation.ts; cat §4.3; ADR-046, ADR-082; T9, T54,
// T72): what the form sent, the body it makes (a reason, once ticked), and the withdrawal made read field by field, so
// only what F27 shows reaches the page.
import { describe, expect, it } from "vitest";

import { REASON_MAX } from "./command.ts";
import { pickRevocation, revokeBody, revokeTypedOf, type RevokeTyped } from "./revocation.ts";

const founder = { user_id: "usr_founder", display_name: "Ben" };
const telesahel = { id: "cat_telesahel_43ts", kind: "variant", title: "Télésahel 43TS" };
const family = { id: "cat_tv_43", kind: "family", title: "Smart TV 43 pouces" };

const revokedImage = {
  id: "img_telesahel_43ts",
  state: "revoked",
  content_type: "image/jpeg",
  width: 1400,
  height: 1400,
  checksum: "9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3f0a9c1e5b7d2f4a6c8e",
  kind: "exact",
  exact_for: telesahel,
  rights_basis: "owned",
  source: "Photographie Mon Bro, prise en boutique le 1er décembre 2026",
  alt_text: "Téléviseur Télésahel 43TS, vu de face",
  used_by: [],
  reason: "Droits de la photographie à vérifier.",
  uploaded_by: founder,
  uploaded_at: "2026-12-02T08:10:00Z",
  decided_by: founder,
  decided_at: "2026-12-02T11:00:00Z",
  version: 4,
};
const answer = {
  image: revokedImage,
  entries: [
    { entry: telesahel, now_shows: "placeholder" },
    { entry: family, now_shows: "image", image_id: "img_tv_43_representative" },
  ],
  revoked_at: "2026-12-02T11:00:00Z",
  server_time: "2026-12-02T11:00:00Z",
};

describe("the withdrawal's form", () => {
  const typed = (fields: Partial<RevokeTyped> = {}): RevokeTyped => ({
    reason: "Droits de la photographie à vérifier.",
    confirmed: true,
    ...fields,
  });

  it("is read as sent: the reason kept a little past the limit, the tick only as Studio sends it", () => {
    const read = revokeTypedOf({ reason: "x".repeat(REASON_MAX + 400), confirm: "yes" });
    expect(read.reason).toHaveLength(REASON_MAX + 100);
    expect(read.confirmed).toBe(true);
    expect(revokeTypedOf({ reason: 3, confirm: "on" })).toEqual({ reason: "", confirmed: false });
  });

  it("withdraws with the reason trimmed, and nothing else: each product shows no photo", () => {
    expect(revokeBody(typed({ reason: "  Droits à vérifier.  " }))).toEqual({ body: { reason: "Droits à vérifier." } });
  });

  it("names every field a send lacks, and refuses a reason too long rather than cut it", () => {
    expect(revokeBody(typed({ reason: " ", confirmed: false }))).toEqual({ missing: ["reason", "confirm"] });
    expect(revokeBody(typed({ reason: "x".repeat(REASON_MAX + 1) }))).toEqual({ missing: ["reason"] });
    expect(revokeBody(typed({ confirmed: false }))).toEqual({ missing: ["confirm"] });
  });
});

describe("the withdrawal made", () => {
  it("is read field by field: the photo, who withdrew it and when, and each product that showed it", () => {
    expect(pickRevocation(answer)).toEqual({
      id: "img_telesahel_43ts",
      entries: [telesahel, family],
      by: "Ben",
      revokedAt: "2026-12-02T11:00:00Z",
      serverTime: "2026-12-02T11:00:00Z",
    });
  });

  it("keeps only what F27 shows, never an operator's id or the original's checksum (T9)", () => {
    const shown = JSON.stringify(pickRevocation({ ...answer, extra: "planted" }));
    expect(shown).not.toContain("usr_founder");
    expect(shown).not.toContain(revokedImage.checksum);
    expect(shown).not.toContain("planted");
    expect(shown).not.toContain(revokedImage.source);
  });

  it("reads no product at all", () => {
    expect(pickRevocation({ ...answer, entries: [] })?.entries).toEqual([]);
  });

  it("refuses an answer whose image isn't revoked, or whose fields disagree", () => {
    expect(pickRevocation({ ...answer, image: { ...revokedImage, state: "approved", reason: undefined } })).toBeNull();
    expect(pickRevocation({ ...answer, revoked_at: "hier" })).toBeNull();
    expect(pickRevocation({ ...answer, server_time: undefined })).toBeNull();
    expect(pickRevocation({ ...answer, entries: "none" })).toBeNull();
    expect(pickRevocation(null)).toBeNull();
    const entry = (value: unknown) => pickRevocation({ ...answer, entries: [value] });
    expect(entry({ entry: { id: "cat x" }, now_shows: "placeholder" })).toBeNull();
    expect(entry(telesahel)).toBeNull();
  });
});
