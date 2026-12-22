// S02 / Photo retirée's form and answer on Studio's server (src/revocation.ts; cat §4.3; ADR-046; T9,
// T54, T72): what the form sent, the body it makes (a reason, a replacement only as an image's id, the
// tick), and the revocation made read field by field, so only what F27 shows reaches the page.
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

describe("the revocation's form", () => {
  const typed = (fields: Partial<RevokeTyped> = {}): RevokeTyped => ({
    reason: "Droits de la photographie à vérifier.",
    replacement: "",
    confirmed: true,
    ...fields,
  });

  it("is read as sent: the reason kept a little past the limit, the tick only as Studio sends it", () => {
    const read = revokeTypedOf({ reason: "x".repeat(REASON_MAX + 400), replacement: "img_a", confirm: "yes" });
    expect(read.reason).toHaveLength(REASON_MAX + 100);
    expect(read.replacement).toBe("img_a");
    expect(read.confirmed).toBe(true);
    expect(revokeTypedOf({ reason: 3, replacement: null, confirm: "on" })).toEqual({
      reason: "",
      replacement: "",
      confirmed: false,
    });
  });

  it("tells no choice from the placeholder chosen: a form that offered replacements lacks one until it's made", () => {
    // After a replacement refused, nothing is chosen (part 7's F57): the send names the field, and
    // never revokes with the placeholder in its place.
    const none = revokeTypedOf({ reason: "Droits à vérifier.", asked: "yes", confirm: "yes" });
    expect(none.replacement).toBeNull();
    expect(revokeBody(none)).toEqual({ missing: ["replacement"] });
    const placeholder = revokeTypedOf({ reason: "Droits à vérifier.", replacement: "", asked: "yes", confirm: "yes" });
    expect(revokeBody(placeholder)).toEqual({ body: { reason: "Droits à vérifier." } });
    // An image no entry shows: nothing asked, nothing to replace.
    expect(revokeBody(revokeTypedOf({ reason: "Droits à vérifier.", confirm: "yes" }))).toEqual({
      body: { reason: "Droits à vérifier." },
    });
  });

  it("revokes with the reason trimmed and, without a replacement, nothing else: the placeholder", () => {
    expect(revokeBody(typed({ reason: "  Droits à vérifier.  " }))).toEqual({ body: { reason: "Droits à vérifier." } });
  });

  it("names the replacement chosen by its id", () => {
    expect(revokeBody(typed({ replacement: "img_tv_43_representative" }))).toEqual({
      body: { reason: "Droits de la photographie à vérifier.", replacement_image_id: "img_tv_43_representative" },
    });
  });

  it("names every field a send lacks, and refuses a reason too long rather than cut it", () => {
    expect(revokeBody(typed({ reason: " ", confirmed: false }))).toEqual({ missing: ["reason", "confirm"] });
    expect(revokeBody(typed({ reason: "x".repeat(REASON_MAX + 1) }))).toEqual({ missing: ["reason"] });
    expect(revokeBody(typed({ replacement: "img a/../b" }))).toEqual({ missing: ["replacement"] });
    expect(revokeBody(typed({ confirmed: false }))).toEqual({ missing: ["confirm"] });
  });
});

describe("the revocation made", () => {
  it("is read field by field: the image revoked, who and why, each entry and what it shows now", () => {
    expect(pickRevocation(answer)).toEqual({
      id: "img_telesahel_43ts",
      version: 4,
      kind: "exact",
      entries: [
        {
          entry: { id: "cat_telesahel_43ts", kind: "variant", title: "Télésahel 43TS" },
          nowShows: "placeholder",
          imageId: null,
        },
        {
          entry: { id: "cat_tv_43", kind: "family", title: "Smart TV 43 pouces" },
          nowShows: "image",
          imageId: "img_tv_43_representative",
        },
      ],
      reason: "Droits de la photographie à vérifier.",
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

  it("reads no entry at all", () => {
    expect(pickRevocation({ ...answer, entries: [] })?.entries).toEqual([]);
  });

  it("refuses an answer whose image isn't revoked, or whose fields disagree", () => {
    expect(pickRevocation({ ...answer, image: { ...revokedImage, state: "approved", reason: undefined } })).toBeNull();
    expect(pickRevocation({ ...answer, revoked_at: "hier" })).toBeNull();
    expect(pickRevocation({ ...answer, server_time: undefined })).toBeNull();
    expect(pickRevocation({ ...answer, entries: "none" })).toBeNull();
    expect(pickRevocation(null)).toBeNull();
    const entry = (value: unknown) => pickRevocation({ ...answer, entries: [value] });
    expect(entry({ entry: telesahel, now_shows: "image" })).toBeNull();
    expect(entry({ entry: telesahel, now_shows: "placeholder", image_id: "img_a" })).toBeNull();
    expect(entry({ entry: telesahel, now_shows: "photo" })).toBeNull();
    expect(entry({ entry: { id: "cat x" }, now_shows: "placeholder" })).toBeNull();
    expect(entry({ entry: telesahel, now_shows: "image", image_id: "img a" })).toBeNull();
  });
});
