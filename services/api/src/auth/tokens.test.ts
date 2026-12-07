// Tokens, codes and their keyed hashes (ADR-008; T13): random, of their kind, kept only as an HMAC.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  codeHash,
  isToken,
  keyedHash,
  newCode,
  newSeed,
  newToken,
  sameHash,
  successorTokens,
  tokenHash,
} from "./tokens.ts";

const KEY = randomBytes(32);

describe("tokens", () => {
  it("are 32 random bytes behind their kind's prefix, and pass only as their own kind", () => {
    const access = newToken("mba");
    expect(access).toMatch(/^mba_[A-Za-z0-9_-]{43}$/u);
    expect(Buffer.from(access.slice(4), "base64url")).toHaveLength(32);
    expect(newToken("mba")).not.toBe(access);
    expect(isToken(access, "mba")).toBe(true);
    expect(isToken(access, "mbr")).toBe(false);
    expect(isToken(`${access}x`, "mba")).toBe(false);
    expect(isToken("mba_short", "mba")).toBe(false);
  });

  it("are kept as a keyed hash: another key or another token gives another hash", () => {
    const token = newToken("mbr");
    expect(tokenHash(KEY, token)).toHaveLength(32);
    expect(sameHash(tokenHash(KEY, token), tokenHash(KEY, token))).toBe(true);
    expect(sameHash(tokenHash(KEY, token), tokenHash(randomBytes(32), token))).toBe(false);
    expect(sameHash(tokenHash(KEY, token), tokenHash(KEY, newToken("mbr")))).toBe(false);
    expect(sameHash(Buffer.alloc(32), Buffer.alloc(31))).toBe(false);
  });

  it("hash their parts unambiguously, and a code only with its challenge", () => {
    expect(keyedHash(KEY, "ab", "c").equals(keyedHash(KEY, "a", "bc"))).toBe(false);
    expect(codeHash(KEY, "chl_a", "123456").equals(codeHash(KEY, "chl_b", "123456"))).toBe(false);
  });

  it("give six digits for a code", () => {
    const codes = new Set(Array.from({ length: 200 }, () => newCode()));
    for (const code of codes) expect(code).toMatch(/^[0-9]{6}$/u);
    expect(codes.size).toBeGreaterThan(190);
  });

  it("derive a refresh token's successors: the same for the same token and seed, of their kinds, else unrelated", () => {
    const token = newToken("mbr");
    const seed = newSeed();
    expect(seed).toHaveLength(32);
    const next = successorTokens(KEY, token, seed);
    expect(successorTokens(KEY, token, seed)).toEqual(next);
    expect(isToken(next.access, "mba")).toBe(true);
    expect(isToken(next.refresh, "mbr")).toBe(true);
    expect(successorTokens(KEY, newToken("mbr"), seed).refresh).not.toBe(next.refresh);
    expect(successorTokens(randomBytes(32), token, seed).refresh).not.toBe(next.refresh);
    expect(successorTokens(KEY, token, newSeed()).refresh).not.toBe(next.refresh);
  });
});
