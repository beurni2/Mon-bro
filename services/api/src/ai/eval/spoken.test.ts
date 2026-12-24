// The evaluation's spoken cases (docs/plans/stage-2a-live.md section 8; ai §18.1; FQ60, FQ97; T68): each has its
// recording, made from the words the case holds now, that the app's own checks would take; and its score is the
// numbers a transcript holds, however it writes them.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { withoutContactDetails } from "@monbro/domain/text";
import { describe, expect, it } from "vitest";
import { fingerprintOf, runsOf } from "../../ai-evaluation.ts";
import { mp4LengthMs } from "../../media/mp4.ts";
import { MOST_RECORDING_BYTES, MOST_RECORDING_MS } from "../../voice.ts";
import { numbersHeard, wholeNumbersIn } from "../amounts.ts";
import { EVALUATED_MODELS, LANGUAGE_CANDIDATES } from "../models.ts";
import { fakeSpeech, transcribed, type ScriptedSpeech } from "../speech.ts";
import { CASES } from "./cases.ts";
import { aloud, recordingOf, SPOKEN, spokenScoreOf } from "./spoken.ts";

const FOLDER = new URL("./recordings/", import.meta.url);

describe("the recordings", () => {
  it("are one a spoken case, made from its words as they stand, and the very files that were made (FQ97)", async () => {
    expect(SPOKEN).toHaveLength(60);
    expect(new Set(SPOKEN.map(({ said }) => said.id)).size).toBe(SPOKEN.length);
    expect(readdirSync(FOLDER).sort()).toEqual(["said.json", ...SPOKEN.map(({ id }) => `${id}.m4a`)]);
    const made = JSON.parse(readFileSync(new URL("said.json", FOLDER), "utf8")) as unknown;
    const recordings: Record<string, { said: string; sha256: string }> = {};
    for (const { id, said } of SPOKEN) {
      const sha256 = createHash("sha256")
        .update(await recordingOf(id))
        .digest("hex");
      recordings[id] = { said: aloud(said.words), sha256 };
    }
    // No other sound, a person's above all, can stand under one of these names.
    expect(made).toEqual({
      voice: expect.stringMatching(/^Synthetic, no speaker's: eSpeak NG/u) as unknown,
      recordings,
    });
  });

  it("are in a run's fingerprint by the case each says", () => {
    // A model alone hears them after its cases; beside others, none does.
    const [run, ...beside] = runsOf();
    expect([run?.cases, run?.spoken, beside]).toEqual([CASES, SPOKEN, []]);
    expect(runsOf({ ...EVALUATED_MODELS, languages: LANGUAGE_CANDIDATES.slice(1) }).map((each) => each.spoken)).toEqual(
      [[], []],
    );
    if (run === undefined) throw new Error("no run");
    const [first, ...others] = SPOKEN;
    expect(fingerprintOf(run)).toEqual(fingerprintOf({ ...run }));
    expect(fingerprintOf(run)).not.toEqual(fingerprintOf({ ...run, spoken: others }));
    const second = others[0]?.said;
    if (first === undefined || second === undefined) throw new Error("no spoken cases");
    const moved = [{ ...first, said: second }, ...others];
    expect(fingerprintOf(run)).not.toEqual(fingerprintOf({ ...run, spoken: moved }));
  });

  it("are what the app's own checks take: AAC in MPEG-4, within its size and its 30 seconds (FQ60)", async () => {
    for (const { id } of SPOKEN) {
      const audio = await recordingOf(id);
      const ms = mp4LengthMs(audio);
      expect(ms, id).toBeGreaterThan(1_500);
      expect(ms, id).toBeLessThan(MOST_RECORDING_MS);
      expect(audio.length, id).toBeLessThan(MOST_RECORDING_BYTES);
    }
  });

  it("say a number each, and no contact detail (T68)", () => {
    for (const { id, said } of SPOKEN) {
      const numbers = [...wholeNumbersIn(said.words)];
      expect(numbers.length, id).toBeGreaterThan(0);
      // « un » and « neuf » alone are never read as numbers, so none may be asked for.
      for (const number of numbers) expect([0, 1, 9], id).not.toContain(number);
      expect(withoutContactDetails(said.words), id).toBe(said.words);
    }
  });
});

describe("aloud", () => {
  it("joins an amount's groups and says the currency and the units", () => {
    expect(aloud("Budget de 1.250.000 F CFA pour 7 réfrigérateurs.")).toBe(
      "Budget de 1250000 francs CFA pour 7 réfrigérateurs.",
    );
    expect(aloud("4 smartphones de 128 Go pour 380 000 F CFA.")).toBe(
      "4 smartphones de 128 gigas pour 380000 francs CFA.",
    );
    expect(aloud("2 sacs de riz brisé de 25 kg, 28 000 F CFA.")).toBe(
      "2 sacs de riz brisé de 25 kilos, 28000 francs CFA.",
    );
  });
});

describe("numbersHeard", () => {
  it("reads numbers in digits, in words and in both", () => {
    const heard: readonly (readonly [transcript: string, numbers: readonly number[]])[] = [
      ["Un téléviseur 43 pouces à 150 000 francs CFA", [43, 150_000]],
      ["Un téléviseur 43 pouces, 150.000 FCFA maximum", [43, 150_000]],
      ["quarante-trois pouces, cent cinquante mille francs", [43, 150_000]],
      ["43 pouces, 150 mille francs", [43, 150_000]],
      ["Deux réfrigérateurs de deux cents litres", [2, 200]],
      ["quatre-vingt-dix mille francs et quatre-vingts litres", [90_000, 80]],
      ["un million deux cent cinquante mille francs", [1_250_000]],
      // The last « 000 » is read apart too: only the numbers said are looked for, so it changes no score.
      ["1 million 100 000 francs", [0, 1_100_000]],
      ["Vingt et un mille cinq cents", [21_500]],
      ["soixante-quinze mille, soixante et onze", [75_000, 71]],
      ["entre soixante mille et quatre-vingt-cinq mille francs", [60_000, 85_000]],
      ["deux et trois, vingt-et-une", [2, 3, 21]],
      ["mille francs", [1_000]],
      ["DIX VENTILATEURS", [10]],
      ["une dizaine de sacs, deux douzaines, une centaine", [10, 24, 100]],
      ["Un téléviseur neuf, une télé", []],
      ["Un smartphone neuf de cent vingt-huit gigas", [128]],
      ["le centre-ville, la dixième, les milles", []],
    ];
    for (const [transcript, numbers] of heard) {
      expect([...numbersHeard(transcript)].sort(), transcript).toEqual([...numbers].sort());
    }
  });

  it("finds every number each spoken case says, in its own words", () => {
    for (const { id, said } of SPOKEN) {
      const heard = numbersHeard(aloud(said.words));
      for (const number of wholeNumbersIn(said.words)) expect(heard, id).toContain(number);
    }
  });
});

describe("spokenScoreOf", () => {
  const [first] = SPOKEN;
  if (first === undefined) throw new Error("no spoken case");
  const scored = async (step: ScriptedSpeech) => {
    const speech = fakeSpeech({ model: EVALUATED_MODELS.speech });
    speech.script(step);
    const came = await transcribed(speech, first.said.mode, { audio: new Uint8Array(4), audioMs: 6_358 });
    return spokenScoreOf(first, came);
  };

  it("counts the numbers said that the transcript holds", async () => {
    // « Je cherche un téléviseur de 43 pouces avec wifi, maximum 150 000 F CFA. »
    expect(await scored({ text: first.said.words })).toEqual({
      id: "spoken-001",
      outcome: "heard",
      numbers: { right: 2, of: 2 },
      latencyMs: expect.any(Number) as unknown,
      audioMs: 6_358,
      // US$0.000513 a minute, kept as 9 micro-dollars a second.
      costUsdMicros: 58,
    });
    expect(await scored({ text: "Un téléviseur de 43 pouces, maximum 115 000 francs" })).toMatchObject({
      outcome: "heard",
      numbers: { right: 1, of: 2 },
      held: [43, 115_000],
    });
    // Whatever it writes, eight numbers at most are kept, and none of its words.
    const long = await scored({ text: Array.from({ length: 40 }, (_, at) => `télé ${String(at + 200)}`).join(" ") });
    expect(long.held).toEqual([200, 201, 202, 203, 204, 205, 206, 207]);
  });

  it("counts nothing heard and no answer as numbers missed", async () => {
    const unclear = await scored({ text: " ... " });
    expect(unclear).toMatchObject({ outcome: "unclear", numbers: { right: 0, of: 2 } });
    expect(unclear).not.toHaveProperty("held");
    const silent = await scored({ fail: "timeout" });
    expect(silent).toMatchObject({ outcome: "unavailable", numbers: { right: 0, of: 2 }, failed: "timeout" });
  });
});
