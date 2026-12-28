// Cloudflare Workers AI's adapters (docs/plans/stage-2a-live.md sections 3, 7 and 8; FQ59, FQ93, FQ97; T8,
// T13, T57, T67, T68, T70), against a fetch that answers as its documentation says: `ci` never calls the provider. What it's sent, to
// the letter; what it reads of an answer; and a failure told by a code, with nothing of the keys, the words
// or Cloudflare's text.
import { readdirSync, readFileSync } from "node:fs";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { DIMENSIONS, EmbeddingFailure, embedWithin } from "./embedding.ts";
import { interpretWithin, ModelFailure, type LanguageCall } from "./language.ts";
import { costOf, EVALUATED_MODELS, LANGUAGE_CANDIDATES, type ActiveModel } from "./models.ts";
import { shapeOf } from "./responses.ts";
import { SpeechFailure, transcribeWithin } from "./speech.ts";
import {
  evaluatedModels,
  isAccountId,
  isApiToken,
  workersAiEmbedding,
  workersAiKeys,
  workersAiLanguage,
  workersAiSpeech,
} from "./workers-ai.ts";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const TOKEN = `cfut_${"Ab1_".repeat(11)}`;
const KEYS = { accountId: ACCOUNT, token: TOKEN };
const [MODEL, GEMMA, MISTRAL] = LANGUAGE_CANDIDATES;
const EMBEDDING = EVALUATED_MODELS.embedding;
const SPEECH = EVALUATED_MODELS.speech;
const CONTEXT = '{"schemas":[{"attributes":[{"key":"wifi"}]}],"words":"Une télé, 185 000 maximum"}';
const CALL: LanguageCall = {
  mode: "individual_search",
  instructions: "Interpret.",
  context: CONTEXT,
  shape: shapeOf("individual_search", CONTEXT),
};
const ANSWER = '{"facts":[]}';
const answered = (response: unknown, usage: unknown = { prompt_tokens: 812, completion_tokens: 31 }) => ({
  result: { response, usage },
  success: true,
  errors: [],
  messages: [],
});
/** The same answer in OpenAI's shape, which Workers AI gives for some models whatever their pages say. */
const chosen = (content: unknown, finish: unknown = "stop") => ({
  result: {
    id: "chatcmpl-1",
    object: "chat.completion",
    created: 1_793_902_589,
    model: MODEL.model,
    choices: [{ index: 0, message: { role: "assistant", content, tool_calls: [] }, finish_reason: finish }],
    usage: { prompt_tokens: 812, completion_tokens: 31, total_tokens: 843 },
  },
  success: true,
  errors: [],
  messages: [],
});
const refusedWith = (code: unknown, message = "Une télé, 185 000 maximum") => ({
  result: null,
  success: false,
  errors: [{ code, message }],
  messages: [],
});

/** The three adapters, `model`'s for the language, on a fetch that keeps what it's sent and answers `body` with `status`. */
function on(body: unknown, status = 200, model: ActiveModel = MODEL) {
  const sent: { readonly url: string; readonly init: RequestInit }[] = [];
  const fetcher = ((url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: url instanceof Request ? url.url : String(url), init: init ?? {} });
    return Promise.resolve(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  }) as typeof fetch;
  return {
    sent,
    adapter: workersAiLanguage(model, KEYS, fetcher),
    embedding: workersAiEmbedding(EMBEDDING, KEYS, fetcher),
    speech: workersAiSpeech(SPEECH, KEYS, fetcher),
  };
}
const bodyOf = (sent: { readonly init: RequestInit } | undefined): Record<string, unknown> =>
  JSON.parse(typeof sent?.init.body === "string" ? sent.init.body : "null") as Record<string, unknown>;
async function failureOf(call: Promise<unknown>): Promise<ModelFailure> {
  const error: unknown = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof ModelFailure)) throw new Error("the call didn't end in a ModelFailure");
  return error;
}

describe("workersAiLanguage", () => {
  it("sends the instructions, the context as the user's data and the mode's schema, and nothing else (T68)", async () => {
    const { sent, adapter } = on(answered(ANSWER));
    await adapter.interpret(CALL);
    expect(sent).toHaveLength(1);
    const [request] = sent;
    expect(request?.url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/ibm-granite/granite-4.0-h-micro`,
    );
    // No redirect is followed, so the token never reaches another host.
    expect({ ...request?.init, body: "read below" }).toEqual({
      body: "read below",
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      redirect: "error",
    });
    expect(bodyOf(request)).toEqual({
      messages: [
        { role: "system", content: CALL.instructions },
        { role: "user", content: CALL.context },
      ],
      response_format: {
        type: "json_schema",
        json_schema: JSON.parse(JSON.stringify(CALL.shape)) as unknown,
      },
      temperature: 0,
      max_tokens: 256,
      stream: false,
    });
  });

  it("holds each candidate to the shape and the longest answer as its own page says, and tells all the same", async () => {
    const shape = JSON.parse(JSON.stringify(CALL.shape)) as unknown;
    const asked = async (model: ActiveModel, body: unknown) => {
      const { sent, adapter } = on(body, 200, model);
      // Each answers in the shape its page gives: OpenAI's for Gemma, `response` for the others.
      expect(await adapter.interpret(CALL)).toEqual({ text: ANSWER, inputTokens: 812, outputTokens: 31 });
      expect(sent[0]?.url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/${model.model}`);
      return bodyOf(sent[0]);
    };
    const common = {
      messages: [
        { role: "system", content: CALL.instructions },
        { role: "user", content: CALL.context },
      ],
      temperature: 0,
      stream: false,
    };
    // Gemma thinks first unless told not to; its longest answer has another name, its schema one of its own.
    expect(await asked(GEMMA, chosen(ANSWER))).toEqual({
      ...common,
      response_format: { type: "json_schema", json_schema: { name: "answer", schema: shape } },
      max_completion_tokens: 256,
      chat_template_kwargs: { enable_thinking: false },
    });
    expect(await asked(MISTRAL, answered(ANSWER))).toEqual({ ...common, guided_json: shape, max_tokens: 256 });
  });

  it("asks for the answer's own shape, whatever the mode", async () => {
    for (const mode of [
      "individual_search",
      "merchant_product_selection",
      "merchant_private_offer",
      "daily_price_search",
    ] as const) {
      const shape = shapeOf(mode, CONTEXT);
      const asked: unknown[] = [];
      for (const model of [MODEL, GEMMA, MISTRAL]) {
        const { sent, adapter } = on(answered(ANSWER), 200, model);
        await adapter.interpret({ ...CALL, mode, shape });
        const { response_format: format, guided_json: guided } = bodyOf(sent[0]) as {
          response_format?: { json_schema: { schema?: unknown } };
          guided_json?: unknown;
        };
        asked.push(guided ?? format?.json_schema.schema ?? format?.json_schema);
      }
      expect(asked).toEqual(Array<unknown>(3).fill(JSON.parse(JSON.stringify(shape))));
    }
  });

  it("makes no adapter for a model whose way of being asked isn't written", () => {
    expect(() => workersAiLanguage({ ...MODEL, model: "@cf/another/model" }, KEYS)).toThrow(/@cf\/another\/model/u);
  });

  it("says what was wrong in the one repair, never the answer that was", async () => {
    const { sent, adapter } = on(answered(ANSWER));
    await adapter.interpret({ ...CALL, problems: ["next", "number_not_said"] });
    // In the instructions: some models' templates refuse two messages of the user's in a row.
    expect(bodyOf(sent[0])["messages"]).toEqual([
      {
        role: "system",
        content:
          'Interpret.\n\nYour last answer was refused: "next" was missing or not one of its values; a number was not in its "said". Answer again with the whole corrected JSON object.',
      },
      { role: "user", content: CALL.context },
    ]);
  });

  it("reads the answer, as text or as the object JSON Mode read, with its tokens", async () => {
    const usage = { inputTokens: 812, outputTokens: 31 };
    expect(await on(answered(ANSWER)).adapter.interpret(CALL)).toEqual({ text: ANSWER, ...usage });
    expect(await on(answered(JSON.parse(ANSWER))).adapter.interpret(CALL)).toEqual({ text: ANSWER, ...usage });
    // Text that isn't JSON is the model's answer, for the validation to refuse.
    expect((await on(answered("Bien sûr !")).adapter.interpret(CALL)).text).toBe("Bien sûr !");
  });

  it("reads the answer in OpenAI's shape too, before `response`, as Cloudflare's own client does", async () => {
    const usage = { inputTokens: 812, outputTokens: 31 };
    expect(await on(chosen(ANSWER)).adapter.interpret(CALL)).toEqual({ text: ANSWER, ...usage });
    expect(await on(chosen(JSON.parse(ANSWER))).adapter.interpret(CALL)).toEqual({ text: ANSWER, ...usage });
    // Cut at its longest or empty, it's still the model's answer, for the validation to refuse.
    expect((await on(chosen('{"next":"rev', "length")).adapter.interpret(CALL)).text).toBe('{"next":"rev');
    expect((await on(chosen("")).adapter.interpret(CALL)).text).toBe("");
    const both = chosen(ANSWER);
    const { adapter } = on({ ...both, result: { ...both.result, response: "autre chose" } });
    expect((await adapter.interpret(CALL)).text).toBe(ANSWER);
    for (const content of [null, undefined, ""]) {
      const { result, ...envelope } = chosen(content);
      const fallen = on({ ...envelope, result: { ...result, response: ANSWER } }).adapter;
      expect((await fallen.interpret(CALL)).text).toBe(ANSWER);
    }
    // One answer is asked for: another one after it isn't read.
    const [first] = both.result.choices;
    const second = { ...first, index: 1, message: { role: "assistant", content: "autre chose" } };
    const two = on({ ...both, result: { ...both.result, choices: [first, second] } }).adapter;
    expect((await two.interpret(CALL)).text).toBe(ANSWER);
  });

  it("counts a token for two characters when Cloudflare's count is none, or more than a call can hold (T69)", async () => {
    const given = CALL.instructions.length + CALL.context.length;
    const COUNTS = [
      { prompt_tokens: "812", completion_tokens: -1 },
      { prompt_tokens: 0, completion_tokens: 0 },
      { prompt_tokens: 2_000_000_000, completion_tokens: 2_000_000_000 },
    ];
    for (const usage of [undefined, null, {}, ...COUNTS]) {
      const { adapter } = on({ result: { response: ANSWER, usage }, success: true });
      expect(await adapter.interpret(CALL)).toEqual({
        text: ANSWER,
        inputTokens: Math.ceil(given / 2),
        outputTokens: Math.ceil(ANSWER.length / 2),
      });
    }
  });

  it("names a failure by its status and Cloudflare's number, and nothing Cloudflare said (T13, T57)", async () => {
    const cases: readonly (readonly [body: unknown, status: number, code: string])[] = [
      [refusedWith(3036), 429, "http_429_3036"],
      [refusedWith(3040), 429, "http_429_3040"],
      [refusedWith(10_000), 401, "http_401_10000"],
      [refusedWith("5006 Une télé"), 400, "http_400"],
      [refusedWith(-1), 400, "http_400"],
      [{ success: false }, 400, "http_400"],
      ["<html>Bad gateway</html>", 502, "http_502"],
      ["", 200, "http_200"],
      [refusedWith(7000), 200, "http_200_7000"],
      [answered(ANSWER), 500, "http_500"],
      [answered(null), 200, "no_answer_null"],
      [answered(undefined), 200, "no_answer_shape"],
      [{ success: true }, 200, "no_answer_shape"],
      [{ result: { output: "Une télé" }, success: true }, 200, "no_answer_shape"],
      // Why the model ended, when it's one of the reasons named here.
      [chosen(null, "length"), 200, "no_answer_length"],
      [chosen(undefined, "content_filter"), 200, "no_answer_content_filter"],
      [chosen(null, "tool_calls"), 200, "no_answer_tool_calls"],
      [chosen(null), 200, "no_answer_stop"],
      [chosen(null, "Une télé"), 200, "no_answer"],
      [chosen(null, { toString: 1 }), 200, "no_answer"],
      ...[[], [null], [{ text: "Une télé", finish_reason: "stop" }], {}, "Une télé"].map(
        (choices) => [{ result: { choices }, success: true }, 200, "no_answer_shape"] as const,
      ),
    ];
    for (const [body, status, code] of cases) {
      const failure = await failureOf(on(body, status).adapter.interpret(CALL));
      expect([failure.outcome, failure.code]).toEqual(["error", code]);
      expect(inspect(failure, { depth: 10 })).not.toMatch(/télé|gateway|0123456789abcdef|cfut_/u);
      expect(failure.cause).toBeUndefined();
    }
  });

  it("reads « JSON Mode couldn't be met » as an answer to repair, charged at its most", async () => {
    const { adapter } = on(refusedWith(5024, "AiError: JSON Mode couldn't be met"), 400);
    const given = CALL.instructions.length + CALL.context.length;
    expect(await adapter.interpret(CALL)).toEqual({
      text: "",
      inputTokens: Math.ceil(given / 2),
      outputTokens: 256,
    });
  });

  it("lets a plan's terms take twice the length, and charges them for it", async () => {
    const context = JSON.stringify({ mode: "merchant_offering_plan_creation", locale: "fr", words: "30 pièces" });
    const mode = "merchant_offering_plan_creation";
    const call: LanguageCall = { mode, instructions: "Read.", context, shape: shapeOf(mode, context) };
    const { sent, adapter } = on(answered(ANSWER, { prompt_tokens: 812, completion_tokens: 400 }));
    expect(await adapter.interpret(call)).toEqual({ text: ANSWER, inputTokens: 812, outputTokens: 400 });
    expect(bodyOf(sent[0])).toMatchObject({ max_tokens: 512 });
    const unmet = on(refusedWith(5024, "AiError: JSON Mode couldn't be met"), 400);
    expect(await unmet.adapter.interpret(call)).toMatchObject({ outputTokens: 512 });
  });

  it("tells a call that never reached Cloudflare from one the server ended", async () => {
    const lost = workersAiLanguage(MODEL, KEYS, () => Promise.reject(new TypeError(`fetch failed: ${TOKEN}`)));
    const failure = await failureOf(lost.interpret(CALL));
    expect([failure.outcome, failure.code]).toEqual(["error", "network"]);
    expect(inspect(failure, { depth: 10 })).not.toContain(TOKEN);

    // Cut while its answer is read, it's the network's too, not an answer Cloudflare gave.
    const cut = workersAiLanguage(MODEL, KEYS, () =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start: (stream) => {
              stream.error(new Error(TOKEN));
            },
          }),
        ),
      ),
    );
    expect((await failureOf(cut.interpret(CALL))).code).toBe("network");

    const signals: (AbortSignal | null | undefined)[] = [];
    const slow = workersAiLanguage(MODEL, KEYS, (_url, init) => {
      signals.push(init?.signal);
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    });
    const late = await failureOf(interpretWithin(slow, CALL, 20));
    expect([late.outcome, late.code]).toEqual(["timeout", "timeout"]);
    // The request itself is ended, not only its wait.
    expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
    const controller = new AbortController();
    const ended = failureOf(slow.interpret(CALL, controller.signal));
    controller.abort();
    expect((await ended).outcome).toBe("timeout");
  });

  it("costs what Workers AI's page says", () => {
    // US$0.017 a million tokens in, US$0.112 out, in micro-dollars; US$0.10 and 0.30; US$0.351 and 0.555.
    const costs = [MODEL, GEMMA, MISTRAL].map((model) => [
      costOf(model, { inputTokens: 1_000_000, outputTokens: 0, audioMs: 0 }),
      costOf(model, { inputTokens: 0, outputTokens: 1_000_000, audioMs: 0 }),
    ]);
    expect(costs).toEqual([
      [17_000, 112_000],
      [100_000, 300_000],
      [351_000, 555_000],
    ]);
  });
});

describe("workersAiEmbedding", () => {
  const VECTOR = Array.from({ length: DIMENSIONS }, (_, index) => (index % 7) / 100 - 0.03);
  const TEXT = "Téléviseur 43 pouces | télé | Samsung";
  /** What the model's page answers, on Cloudflare's REST envelope. */
  const embedded = (embedding: unknown, usage: unknown = { prompt_tokens: 14, total_tokens: 14 }) => ({
    result: {
      id: "embd-1",
      object: "list",
      created: 1_793_902_589,
      model: EMBEDDING.model,
      data: [{ object: "embedding", index: 0, embedding }],
      usage,
    },
    success: true,
    errors: [],
    messages: [],
  });

  it("sends one text, told as a document or a query, and nothing else (T68)", async () => {
    const { sent, embedding } = on(embedded(VECTOR));
    await embedding.embed(TEXT, "document");
    await embedding.embed("télé pour le salon", "query");
    expect(sent.map(({ url }) => url)).toEqual(
      Array<string>(2).fill(
        `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/google/embeddinggemma-2`,
      ),
    );
    expect(sent.map(bodyOf)).toEqual([
      { input: `title: none | text: ${TEXT}`, dimensions: 768 },
      { input: "task: search result | query: télé pour le salon", dimensions: 768 },
    ]);
    expect(sent[0]?.init).toMatchObject({
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      redirect: "error",
    });
  });

  it("reads the vector and its tokens, and refuses an answer without a whole one", async () => {
    expect(await embedWithin(on(embedded(VECTOR)).embedding, TEXT, "document")).toEqual({
      vector: VECTOR,
      inputTokens: 14,
    });
    for (const body of [
      embedded(VECTOR.slice(1)),
      embedded("AACAPw=="),
      embedded(undefined),
      { result: { data: [] }, success: true },
      { result: null, success: true },
      { success: true },
    ]) {
      const call = embedWithin(on(body).embedding, TEXT, "document");
      await expect(call).rejects.toMatchObject({ kind: "invalid_output" });
    }
  });

  it("counts a token for two characters when Cloudflare's count is none, or more than a text can hold (T69)", async () => {
    const most = Math.ceil(`title: none | text: ${TEXT}`.length / 2);
    for (const usage of [null, {}, { prompt_tokens: 0 }, { prompt_tokens: 8_193 }, { prompt_tokens: 1.5 }]) {
      const { inputTokens } = await on(embedded(VECTOR, usage)).embedding.embed(TEXT, "document");
      expect(inputTokens, JSON.stringify(usage)).toBe(most);
    }
  });

  it("tells a provider out of reach from one that refuses, and nothing Cloudflare said (T13, T57)", async () => {
    const lost = workersAiEmbedding(EMBEDDING, KEYS, () => Promise.reject(new TypeError(`fetch failed: ${TOKEN}`)));
    const cases = [
      [lost, "provider_unavailable"],
      ...[408, 429, 500, 502, 503].map((status) => [on(refusedWith(3040), status).embedding, "provider_unavailable"]),
      ...[400, 401, 403, 404].map((status) => [on(refusedWith(5006), status).embedding, "provider_refused"]),
      [on(refusedWith(7000)).embedding, "provider_refused"],
      [on("<html>Bad gateway</html>", 502).embedding, "provider_unavailable"],
      // An error whose message isn't text is still told by its status.
      [on({ success: false, errors: [{ code: 5006, message: { toString: 1 } }] }, 400).embedding, "provider_refused"],
    ] as const;
    for (const [adapter, kind] of cases as readonly (readonly [typeof lost, string])[]) {
      const failure: unknown = await adapter.embed(TEXT, "document").catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(EmbeddingFailure);
      expect(failure).toMatchObject({ kind });
      expect(inspect(failure, { depth: 10 })).not.toMatch(/télé|gateway|0123456789abcdef|cfut_/u);
    }
  });

  it("ends the request itself when the wait is over", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const slow = workersAiEmbedding(EMBEDDING, KEYS, (_url, init) => {
      signals.push(init?.signal);
      return new Promise(() => undefined);
    });
    await expect(embedWithin(slow, TEXT, "query", 20)).rejects.toMatchObject({ kind: "timed_out" });
    expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
  });

  it("costs what Workers AI's page says, rounded up", () => {
    // US$0.0017 a million tokens: 1.7 micro-dollars a thousand, kept as 2.
    expect(costOf(EMBEDDING, { inputTokens: 1_000_000, outputTokens: 0, audioMs: 0 })).toBe(2_000);
  });
});

describe("workersAiSpeech", () => {
  const RECORDING = { audio: new Uint8Array([0, 255, 16, 128, 7]), audioMs: 2_000 };
  /** What the model's page answers, on Cloudflare's REST envelope. */
  const heard = (text: unknown) => ({
    result: { text, word_count: 2, transcription_info: { language: "fr", duration: 2 }, segments: [], vtt: "WEBVTT" },
    success: true,
    errors: [],
    messages: [],
  });

  it("sends the recording, whole, to be written down in French, and nothing else (T68, T70)", async () => {
    const { sent, speech } = on(heard(" Un frigo."));
    expect(await speech.transcribe(RECORDING)).toEqual({ text: " Un frigo." });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/openai/whisper-large-v3-turbo`,
    );
    expect(bodyOf(sent[0])).toEqual({ audio: "AP8QgAc=", task: "transcribe", language: "fr" });
    expect(sent[0]?.init).toMatchObject({
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      redirect: "error",
    });
  });

  it("names a failure by a code, and nothing Cloudflare said (T13, T57)", async () => {
    const lost = workersAiSpeech(SPEECH, KEYS, () => Promise.reject(new TypeError(`fetch failed: ${TOKEN}`)));
    const cases: readonly (readonly [adapter: typeof lost, code: string])[] = [
      [lost, "network"],
      [on(refusedWith(3036), 429).speech, "http_429_3036"],
      [on("<html>Bad gateway</html>", 502).speech, "http_502"],
      // A number longer than any of Cloudflare's isn't one.
      [on(refusedWith(Number.MAX_SAFE_INTEGER), 429).speech, "http_429"],
      [on(heard(undefined)).speech, "no_answer"],
      [on(heard(["Un frigo"])).speech, "no_answer"],
      [on({ text: "Un frigo" }).speech, "http_200"],
    ];
    for (const [adapter, code] of cases) {
      const failure: unknown = await adapter.transcribe(RECORDING).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(SpeechFailure);
      expect(failure).toMatchObject({ outcome: "error", code });
      expect(inspect(failure, { depth: 10 })).not.toMatch(/frigo|télé|gateway|0123456789abcdef|cfut_/u);
    }
  });

  it("ends the request itself when the wait is over", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const slow = workersAiSpeech(SPEECH, KEYS, (_url, init) => {
      signals.push(init?.signal);
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new Error("aborted"));
        });
      });
    });
    await expect(transcribeWithin(slow, RECORDING, 20)).rejects.toMatchObject({ outcome: "timeout", code: "timeout" });
    expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
    // Told by the adapter too, whoever ends the wait.
    const controller = new AbortController();
    const ended = slow.transcribe(RECORDING, controller.signal);
    controller.abort();
    await expect(ended).rejects.toMatchObject({ outcome: "timeout", code: "timeout" });
  });

  it("costs what Workers AI's page says, rounded up", () => {
    // US$0.000513 a minute: 8.55 micro-dollars a second, kept as 9.
    expect(costOf(SPEECH, { inputTokens: 0, outputTokens: 0, audioMs: 60_000 })).toBe(540);
  });
});

describe("workersAiKeys", () => {
  it("takes an account id and an API token together, and neither alone nor the global key", () => {
    const env = { MONBRO_ENV: "dev", CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_AI_TOKEN: TOKEN };
    expect(workersAiKeys(env)).toEqual(KEYS);
    const before2026 = `Ab1_${"Ab1-".repeat(9)}`;
    expect(workersAiKeys({ ...env, CLOUDFLARE_AI_TOKEN: before2026 })?.token).toBe(before2026);
    for (const wrong of [
      { CLOUDFLARE_ACCOUNT_ID: undefined },
      { CLOUDFLARE_AI_TOKEN: undefined },
      { CLOUDFLARE_ACCOUNT_ID: "" },
      { CLOUDFLARE_ACCOUNT_ID: `${ACCOUNT}/../x` },
      { CLOUDFLARE_ACCOUNT_ID: ACCOUNT.toUpperCase() },
      { CLOUDFLARE_AI_TOKEN: `cfk_${"Ab1_".repeat(11)}` },
      { CLOUDFLARE_AI_TOKEN: "0123456789".repeat(4) },
      { CLOUDFLARE_AI_TOKEN: `${TOKEN}\r\nx: y` },
    ]) {
      expect(workersAiKeys({ ...env, ...wrong })).toBeUndefined();
    }
    expect([isAccountId(ACCOUNT), isApiToken(TOKEN)]).toEqual([true, true]);
    // Only on `dev`, whatever is set elsewhere (FQ59, T63).
    for (const MONBRO_ENV of ["prod", undefined]) expect(workersAiKeys({ ...env, MONBRO_ENV })).toBeUndefined();
  });

  it("gives the worker the very models `ops ai-eval` asks a run of, or none without the keys", () => {
    const env = { MONBRO_ENV: "dev", CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_AI_TOKEN: TOKEN };
    const models = evaluatedModels(env);
    expect(models?.languages.map(({ model }) => model)).toEqual(EVALUATED_MODELS.languages);
    // The founder's choice, alone (ADR-070).
    expect(EVALUATED_MODELS.languages).toEqual([MISTRAL]);
    expect([models?.embedding.model, models?.speech.model]).toEqual([EMBEDDING, SPEECH]);
    expect(evaluatedModels({ ...env, MONBRO_ENV: "prod" })).toBeUndefined();
  });

  it("is reached by the worker alone: the server the app talks to never calls a live model (FQ93)", () => {
    const source = new URL("../", import.meta.url);
    const naming = readdirSync(source, { recursive: true, encoding: "utf8" })
      .filter((file) => /(?<!\.test)\.ts$/u.test(file))
      .flatMap((file) =>
        readFileSync(new URL(file, source), "utf8")
          .split("\n")
          .filter((line) => /^(?:import|export|\}).*workers-ai\.ts"|import\(.*workers-ai/u.test(line))
          .map((line) => `${file}: ${line}`),
      );
    // The package's own exports check the keys' shapes for `ops ai-keys`, and make no adapter.
    expect(naming).toEqual([
      'index.ts: export { isAccountId, isApiToken, type WorkersAiKeys } from "./ai/workers-ai.ts";',
      'worker.ts: import { evaluatedModels } from "./ai/workers-ai.ts";',
    ]);
  });
});
