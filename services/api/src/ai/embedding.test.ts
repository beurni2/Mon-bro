// The embedding role's adapter and its checks (ai §6.3, §17; ADR-048; T57, T69; ./embedding.ts): only a
// vector pgvector stores and cosine distance can read passes, with a whole count of tokens; a call that
// takes too long ends `timed_out` and aborts the adapter's signal; the test adapter's vector is the text's
// folded words, so texts that fold alike are one vector and texts sharing words are near.
import { describe, expect, it } from "vitest";
import {
  DIMENSIONS,
  EmbeddingFailure,
  embedWithin,
  fakeEmbedding,
  fakeVector,
  meaningDistance,
  validVector,
  vectorText,
  type EmbeddingAdapter,
} from "./embedding.ts";
import { EVALUATED_MODELS, modelFor } from "./models.ts";

const ones = () => new Array<number>(DIMENSIONS).fill(1);

/** `ones()` with `value` at its first place. */
const withFirst = (value: unknown) => [value, ...ones().slice(1)];

/** An adapter answering `vector` and `inputTokens` at once. */
const answering = (vector: unknown, inputTokens = 3): EmbeddingAdapter => ({
  model: fakeEmbedding().model,
  embed: () => Promise.resolve({ vector, inputTokens }),
});

const cosine = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);

describe("validVector", () => {
  it("passes 768 finite numbers, not all zero, within a single-precision float's range", () => {
    expect(validVector(ones())).toEqual(ones());
    expect(validVector(withFirst(-3.4e38))).toHaveLength(DIMENSIONS);
  });

  it("refuses anything else: another length, a non-number, NaN or infinity, all zeros, past float4's range", () => {
    expect(validVector(ones().slice(1))).toBeNull();
    expect(validVector([...ones(), 1])).toBeNull();
    expect(validVector("[1,2,3]")).toBeNull();
    expect(validVector(null)).toBeNull();
    expect(validVector(withFirst("1"))).toBeNull();
    expect(validVector(withFirst(Number.NaN))).toBeNull();
    expect(validVector(withFirst(Number.POSITIVE_INFINITY))).toBeNull();
    expect(validVector(new Array<number>(DIMENSIONS).fill(0))).toBeNull();
    expect(validVector(withFirst(3.5e38))).toBeNull();
    expect(validVector(withFirst(-1e300))).toBeNull();
  });

  it("writes a checked vector as pgvector's text input", () => {
    expect(vectorText([0.5, -1, 2])).toBe("[0.5,-1,2]");
  });
});

describe("embedWithin", () => {
  it("answers the checked vector and the tokens counted", async () => {
    expect(await embedWithin(answering(ones(), 7), "Téléviseur", "document")).toEqual({
      vector: ones(),
      inputTokens: 7,
    });
    expect(await embedWithin(answering(ones(), 0), "Téléviseur", "document")).toEqual({
      vector: ones(),
      inputTokens: 0,
    });
  });

  it("ends an answer that isn't a vector, or a count the month's usage can't hold, as invalid_output", async () => {
    const refused = [
      answering([1, 2, 3]),
      answering(withFirst(4e38)),
      answering(ones(), -1),
      answering(ones(), 1.5),
      answering(ones(), Number.NaN),
      answering(ones(), Number.MAX_SAFE_INTEGER + 1),
    ];
    for (const adapter of refused) {
      await expect(embedWithin(adapter, "Téléviseur", "document")).rejects.toMatchObject({ kind: "invalid_output" });
    }
  });

  it("passes the adapter's own failure by its kind", async () => {
    const failing = fakeEmbedding();
    failing.script({ fail: "provider_refused" }, { fail: "provider_unavailable" });
    const refused = embedWithin(failing, "Téléviseur", "document");
    await expect(refused).rejects.toBeInstanceOf(EmbeddingFailure);
    await expect(refused).rejects.toMatchObject({ kind: "provider_refused" });
    await expect(embedWithin(failing, "Téléviseur", "document")).rejects.toMatchObject({
      kind: "provider_unavailable",
    });
  });

  it("ends a call that takes too long as timed_out, and aborts the adapter's signal", async () => {
    let aborted = false;
    const slow: EmbeddingAdapter = {
      model: fakeEmbedding().model,
      embed: (_text, _use, signal) =>
        new Promise<never>(() => {
          signal?.addEventListener("abort", () => {
            aborted = true;
          });
        }),
    };
    await expect(embedWithin(slow, "Téléviseur", "document", 20)).rejects.toMatchObject({ kind: "timed_out" });
    expect(aborted).toBe(true);
  });
});

describe("meaningDistance", () => {
  it("is set for every embedding model in use or evaluated, and refuses another", () => {
    const models = [modelFor("embedding"), EVALUATED_MODELS.embedding].map(({ model }) => model);
    expect(models.map(meaningDistance)).toEqual([0.75, 0.33]);
    expect(() => meaningDistance("other")).toThrow("ai: other has no MEANING_DISTANCE");
  });
});

describe("the test adapter, fake", () => {
  it("makes a unit vector of the folded words: texts that fold alike are one vector, texts sharing words are near", () => {
    const tv = fakeVector("Téléviseur Samsung 55 pouces");
    expect(tv).toHaveLength(DIMENSIONS);
    expect(cosine(tv, tv)).toBeCloseTo(1, 10);
    expect(fakeVector("TELEVISEUR  samsung, 55 pouces")).toEqual(tv);
    const near = cosine(tv, fakeVector("Téléviseur Samsung 65 pouces"));
    const far = cosine(tv, fakeVector("Riz parfumé 25 kg"));
    expect(near).toBeGreaterThan(far);
    expect(validVector(fakeVector(""))).not.toBeNull();
  });

  it("keeps the texts it received only when asked, counts characters over four, and plays its script first", async () => {
    const kept = fakeEmbedding({ keep: true });
    const silent = fakeEmbedding();
    expect(await kept.embed("Téléviseur", "document")).toEqual({ vector: fakeVector("Téléviseur"), inputTokens: 3 });
    await silent.embed("Téléviseur", "document");
    expect(kept.received).toEqual(["Téléviseur"]);
    expect(silent.received).toEqual([]);
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    kept.script({ vector: [1] }, { wait: gate, then: { fail: "timed_out" } });
    expect((await kept.embed("a", "document")).vector).toEqual([1]);
    const waiting = kept.embed("b", "document");
    release();
    await expect(waiting).rejects.toMatchObject({ kind: "timed_out" });
    expect((await kept.embed("c", "document")).vector).toEqual(fakeVector("c"));
  });
});
