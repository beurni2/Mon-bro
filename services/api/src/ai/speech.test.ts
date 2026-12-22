// The speech role's adapter (./speech.ts; ai §11; T57, T70): the transcript as the server keeps it (folded,
// at most 500 characters cut at a word's end, nothing when no word was heard); a call that takes too long
// ends `timeout` and aborts the adapter's signal; the test adapter hears nothing in under a second and its
// one sentence otherwise, plays a test's script first, and counts what it received, never the audio.
import { describe, expect, it, vi } from "vitest";
import {
  FAKE_CLEAR_MS,
  FAKE_TRANSCRIPT,
  fakeSpeech,
  heardText,
  SpeechFailure,
  TRANSCRIPT_MAX,
  transcribed,
  transcribeWithin,
  type SpeechAdapter,
} from "./speech.ts";

const call = (audioMs: number) => ({ audio: new Uint8Array(12), audioMs });

describe("heardText", () => {
  it("folds spaces, trims and composes accents", () => {
    expect(heardText("  Un   téléviseur\n43\tpouces  ")).toBe("Un téléviseur 43 pouces");
    expect(heardText("te\u0301le\u0301viseur")).toBe("téléviseur");
    expect(heardText("43")).toBe("43");
  });

  it("takes control characters as spaces and format marks out, so the database keeps any transcript", () => {
    expect(heardText("Un\u0000frigo\u200b de\u202e 43\u0007 pouces\ud800")).toBe("Un frigo de 43 pouces");
    expect(heardText("\u0000\u200b\u0007")).toBeNull();
  });

  it("is nothing when no letter or digit was heard, or the answer isn't text", () => {
    for (const text of ["", "   ", "...", " ?! ", "\u00a0", null, undefined, 43, ["Un"], { text: "Un" }]) {
      expect(heardText(text)).toBeNull();
    }
  });

  it("cuts a long transcript at a word's end within the limit, and one long word at the limit", () => {
    const words = Array.from({ length: 120 }, (_, i) => `mot${String(i)}`).join(" ");
    const cut = heardText(words);
    expect(cut).not.toBeNull();
    expect(Array.from(cut ?? "").length).toBeLessThanOrEqual(TRANSCRIPT_MAX);
    expect(words.startsWith(`${cut ?? ""} `)).toBe(true);
    expect(heardText("é".repeat(TRANSCRIPT_MAX + 100))).toBe("é".repeat(TRANSCRIPT_MAX));
    expect(heardText("a".repeat(TRANSCRIPT_MAX))).toBe("a".repeat(TRANSCRIPT_MAX));
    // A word ending exactly at the limit is kept whole.
    const exact = `${"a".repeat(TRANSCRIPT_MAX - 4)} bcd efgh`;
    expect(heardText(exact)).toBe(`${"a".repeat(TRANSCRIPT_MAX - 4)} bcd`);
  });

  it("counts characters, not UTF-16 units", () => {
    const wide = "🎤".repeat(TRANSCRIPT_MAX);
    expect(heardText(`a${wide}`)).toBe(`a${"🎤".repeat(TRANSCRIPT_MAX - 1)}`);
  });
});

describe("transcribeWithin", () => {
  it("answers with the adapter's answer", async () => {
    await expect(transcribeWithin(fakeSpeech(), call(2000))).resolves.toEqual({ text: FAKE_TRANSCRIPT });
  });

  it("ends a call that takes too long as timeout, and aborts the adapter's signal", async () => {
    let aborted = false;
    const slow: SpeechAdapter = {
      model: fakeSpeech().model,
      transcribe: (_call, signal) =>
        new Promise<never>(() => {
          signal?.addEventListener("abort", () => {
            aborted = true;
          });
        }),
    };
    await expect(transcribeWithin(slow, call(2000), 20)).rejects.toMatchObject({ outcome: "timeout" });
    expect(aborted).toBe(true);
  });

  it("passes the adapter's failure on", async () => {
    const failing = fakeSpeech();
    failing.script({ fail: "error" });
    const failure = await transcribeWithin(failing, call(2000)).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(SpeechFailure);
    expect(failure).toMatchObject({ outcome: "error" });
  });
});

describe("transcribed", () => {
  it("gives the words as the server keeps them, and the call to charge", async () => {
    const speech = fakeSpeech();
    speech.script({ text: "  Un   frigo " }, { text: " ... " });
    expect(await transcribed(speech, "individual_search", call(2_345))).toEqual({
      text: "Un frigo",
      usage: {
        mode: "individual_search",
        model: speech.model,
        versions: null,
        inputTokens: 0,
        outputTokens: 0,
        audioMs: 2_345,
        latencyMs: expect.any(Number) as unknown,
        outcome: "ok",
      },
    });
    expect(await transcribed(speech, "merchant_product_selection", call(2_345))).toMatchObject({
      text: null,
      usage: { mode: "merchant_product_selection", outcome: "policy_reject" },
    });
  });

  it("waits 15 seconds for an answer, and no longer", async () => {
    vi.useFakeTimers();
    try {
      const silent: SpeechAdapter = { model: fakeSpeech().model, transcribe: () => new Promise(() => undefined) };
      const ended = vi.fn();
      const waiting = transcribed(silent, "individual_search", call(2_000)).then((came) => {
        ended();
        return came;
      });
      await vi.advanceTimersByTimeAsync(14_999);
      expect(ended).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(await waiting).toMatchObject({ failed: "timeout", usage: { outcome: "timeout" } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives a failure's code, never its text, and its call to charge all the same (T13)", async () => {
    const failing = (error: Error): SpeechAdapter => ({
      model: fakeSpeech().model,
      transcribe: () => Promise.reject(error),
    });
    for (const [error, failed, outcome] of [
      [new SpeechFailure("timeout"), "timeout", "timeout"],
      [new SpeechFailure("error", "http_429_3036"), "http_429_3036", "error"],
      [new SpeechFailure("error", "Un frigo, dit-il"), "error", "error"],
      [new TypeError("Un frigo"), "error", "error"],
    ] as const) {
      const came = await transcribed(failing(error), "individual_search", call(2_000));
      expect(came).toMatchObject({ failed, usage: { outcome, audioMs: 2_000 } });
      expect(JSON.stringify(came)).not.toContain("frigo");
    }
  });
});

describe("the test adapter, fake", () => {
  it("hears nothing in under a second, and its one sentence otherwise", async () => {
    const speech = fakeSpeech();
    expect(speech.model.provider).toBe("fake");
    await expect(speech.transcribe(call(FAKE_CLEAR_MS - 1))).resolves.toEqual({ text: "" });
    await expect(speech.transcribe(call(FAKE_CLEAR_MS))).resolves.toEqual({ text: FAKE_TRANSCRIPT });
    expect(heardText("")).toBeNull();
    expect(heardText(FAKE_TRANSCRIPT)).toBe(FAKE_TRANSCRIPT);
  });

  it("plays a script first, then its rule, and counts what it received but keeps no audio", async () => {
    const speech = fakeSpeech();
    let release = () => {};
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    speech.script({ text: "Un frigo" }, { fail: "timeout" }, { wait, then: { text: "Après l'attente" } }, { wait });
    await expect(speech.transcribe(call(5000))).resolves.toEqual({ text: "Un frigo" });
    await expect(speech.transcribe(call(5000))).rejects.toMatchObject({ outcome: "timeout" });
    const waiting = speech.transcribe(call(5000));
    const ruled = speech.transcribe(call(500));
    release();
    await expect(waiting).resolves.toEqual({ text: "Après l'attente" });
    await expect(ruled).resolves.toEqual({ text: "" });
    await expect(speech.transcribe(call(4000))).resolves.toEqual({ text: FAKE_TRANSCRIPT });
    expect(speech.received).toEqual([
      { bytes: 12, audioMs: 5000 },
      { bytes: 12, audioMs: 5000 },
      { bytes: 12, audioMs: 5000 },
      { bytes: 12, audioMs: 500 },
      { bytes: 12, audioMs: 4000 },
    ]);
    expect(Object.keys(speech.received[0] ?? {})).toEqual(["bytes", "audioMs"]);
  });
});
