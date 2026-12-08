// The pinned root of Supabase's pooler (./tls.ts; docs/plans/stage-0-ops.md section 1; T57).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { X509Certificate } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  checkPinnedRoot,
  poolerTls,
  SUPABASE_ROOT_CA_PATH,
  SUPABASE_ROOT_CA_SHA256,
  supabaseRootCa,
  tlsPinnedTo,
} from "./tls.ts";

const ROOT = readFileSync(SUPABASE_ROOT_CA_PATH, "utf8");

/** A self-signed certificate with Supabase's root's name and another key, made by openssl. */
function sameNameOtherKey(): string {
  const dir = mkdtempSync(join(tmpdir(), "monbro-tls-"));
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      join(dir, "key.pem"),
      "-out",
      join(dir, "cert.pem"),
      "-days",
      "1",
      "-subj",
      "/C=US/ST=Delware/L=New Castle/O=Supabase Inc/CN=Supabase Root 2021 CA",
    ],
    { stdio: "ignore" },
  );
  return readFileSync(join(dir, "cert.pem"), "utf8");
}

describe("Supabase's root", () => {
  it("is the committed file, one CA certificate named Supabase Root 2021 CA, with the pinned SHA-256", () => {
    const certificate = new X509Certificate(ROOT);
    expect(certificate.fingerprint256).toBe(SUPABASE_ROOT_CA_SHA256);
    expect(certificate.ca).toBe(true);
    expect(certificate.subject).toContain("CN=Supabase Root 2021 CA");
    expect(certificate.validTo).toContain("2031");
    expect(supabaseRootCa()).toBe(ROOT);
    expect(() => {
      checkPinnedRoot(ROOT);
    }).not.toThrow();
  });

  it("refuses anything but exactly that one certificate", () => {
    const other = sameNameOtherKey();
    for (const [pem, why] of [
      ["", /one certificate in PEM/u],
      ["  \n", /one certificate in PEM/u],
      [ROOT + ROOT, /one certificate in PEM/u],
      [ROOT + other, /one certificate in PEM/u],
      [`${ROOT}-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n`, /one certificate in PEM/u],
      [`text\n${ROOT}`, /one certificate in PEM/u],
      ["-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n", /doesn't read as a certificate/u],
      [other, /its SHA-256 is/u],
    ] as const) {
      expect(() => {
        checkPinnedRoot(pem);
      }).toThrow(why);
    }
  });
});

describe("the pooler's TLS options", () => {
  it("trust the root alone and refuse what it doesn't vouch for, with nothing else set, frozen", () => {
    const tls = poolerTls();
    expect(tls).toEqual({ ca: [ROOT], rejectUnauthorized: true });
    expect(Object.keys(tls).sort()).toEqual(["ca", "rejectUnauthorized"]);
    expect(Object.isFrozen(tls)).toBe(true);
    expect(Object.isFrozen(tls.ca)).toBe(true);
    expect(tlsPinnedTo("x")).toEqual({ ca: ["x"], rejectUnauthorized: true });
  });
});
