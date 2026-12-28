// Cloudflare Workers AI's adapters for the language, the embedding and the speech roles (ADR-047 to ADR-049;
// ai §2.2, §6.3, §11.1, §12, §15.3; FQ59, FQ93, FQ97; T8, T13, T57, T67, T68, T70;
// docs/plans/stage-2a-live.md sections 3, 7 and 8), through its REST API. The worker makes them on `dev` for
// the evaluation alone (../worker.ts; FQ103); the server the app talks to never does. The language model's call carries what `LanguageCall` holds and nothing else: the
// instructions as the system's message, with a repair's problems, and the context as the user's, so the words
// stay data. The embedding's carries one text: a published version's (`app.catalog_text`) without what looks
// like a contact detail, or a case's words without contact details or amounts. The speech model's carries one
// machine-made recording (./eval/recordings/), asked for its words in French. No other try is made and no
// redirect followed. A failure is named by a code made here, never by what Cloudflare said, and no error or
// line holds the account, the token, a context, a recording or an answer.

import { DIMENSIONS, EmbeddingFailure, type EmbeddingAdapter, type EmbeddingUse } from "./embedding.ts";
import type { TObject } from "typebox";
import type { EvaluatedAdapters } from "./eval/run.ts";
import { ModelFailure, type LanguageAdapter, type LanguageCall } from "./language.ts";
import { EVALUATED_MODELS, type ActiveModel, type AiMode } from "./models.ts";
import { repairOf } from "./prompts.ts";
import { SpeechFailure, type SpeechAdapter } from "./speech.ts";

/** The longest answer, in tokens: ai §2.2's first cap. */
export const MAX_OUTPUT_TOKENS = 256;
/** A plan's terms say more things in one message than a search does: up to twelve, each with its words. */
const MAX_TERMS_TOKENS = 512;
const longestOf = (mode: AiMode): number =>
  mode === "merchant_offering_plan_creation" ? MAX_TERMS_TOKENS : MAX_OUTPUT_TOKENS;
/** The most a call can be given: the smallest context window of the language candidates, and embeddinggemma-2's. */
const MAX_INPUT_TOKENS = 128_000;
const MAX_EMBEDDED_TOKENS = 8_192;
/** The largest error number taken as Cloudflare's: its own have four or five figures. */
const MAX_CODE = 99_999;

const ACCOUNT_ID = /^[0-9a-f]{32}$/u;
// A user's or an account's API token, or one made before 2026, which has no prefix; never the global key,
// `cfk_` or hexadecimal alone before 2026, which can do anything on the account (Cloudflare's token
// formats, read on 21 December 2026).
const API_TOKEN = /^(?:cf[ua]t_[A-Za-z0-9_-]{41,}|(?![0-9a-f]+$)[A-Za-z0-9_-]{40})$/u;

export interface WorkersAiKeys {
  readonly accountId: string;
  readonly token: string;
}

export const isAccountId = (value: string): boolean => ACCOUNT_ID.test(value);
export const isApiToken = (value: string): boolean => API_TOKEN.test(value);

/**
 * The two values `ops ai-keys` stages on Fly (tools/ops/src/ai-keys.ts); undefined unless both are usable, and
 * anywhere but `dev`, whatever is set there: `prod` needs the founder's own yes (FQ59; T63).
 */
export function workersAiKeys(env: Readonly<Record<string, string | undefined>>): WorkersAiKeys | undefined {
  if (env["MONBRO_ENV"] !== "dev") return undefined;
  const accountId = env["CLOUDFLARE_ACCOUNT_ID"] ?? "";
  const token = env["CLOUDFLARE_AI_TOKEN"] ?? "";
  return isAccountId(accountId) && isApiToken(token) ? { accountId, token } : undefined;
}

/** The evaluation's models (FQ93), which only the worker makes; undefined without the keys. */
export function evaluatedModels(env: Readonly<Record<string, string | undefined>>): EvaluatedAdapters | undefined {
  const keys = workersAiKeys(env);
  if (keys === undefined) return undefined;
  return {
    languages: EVALUATED_MODELS.languages.map((model) => workersAiLanguage(model, keys)),
    embedding: workersAiEmbedding(EVALUATED_MODELS.embedding, keys),
    speech: workersAiSpeech(EVALUATED_MODELS.speech, keys),
  };
}

type Json = Record<string, unknown>;
const objectOf = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};

/** `text`'s object; an empty one when it isn't JSON, so without a `success`. */
function jsonOf(text: string): Json {
  try {
    return objectOf(JSON.parse(text));
  } catch {
    return {};
  }
}

/**
 * What the model reads: the instructions, with what a last answer got wrong, then the context as data. Never two
 * messages of the user's in a row, which some models' templates refuse.
 */
const messagesOf = ({ instructions, context, problems }: LanguageCall) => [
  { role: "system", content: [instructions, ...(problems === undefined ? [] : [repairOf(problems)])].join("\n\n") },
  { role: "user", content: context },
];

/**
 * `counted`, when it's from 1 to `most`; else a token for two characters, about twice what a text has.
 * Cloudflare's own default is 0, so a count of none is no count (T69).
 */
const tokensOf = (counted: unknown, most: number, characters: number): number =>
  typeof counted === "number" && Number.isSafeInteger(counted) && counted > 0 && counted <= most
    ? counted
    : Math.ceil(characters / 2);

/** What came of a call: the model's result, or a refusal by its status and Cloudflare's number, never its text. */
type Came = { readonly result: Json } | Refused;
interface Refused {
  readonly status: number;
  readonly code?: number;
  /** JSON Mode's own failure. */
  readonly unmet: boolean;
}

/** A refusal's code: `http_429_3036`, or `http_502` when Cloudflare gave no number. */
const codeOf = ({ status, code }: Refused): string =>
  `http_${String(status)}${code === undefined ? "" : `_${String(code)}`}`;

/** One call of `model` with `keys`, no other try made and no redirect followed; null when nothing came back. */
async function called(
  {
    model,
    keys,
    fetcher,
  }: { readonly model: ActiveModel; readonly keys: WorkersAiKeys; readonly fetcher: typeof fetch },
  body: Json,
  signal: AbortSignal | undefined,
): Promise<Came | null> {
  let response: Response;
  let text: string;
  try {
    response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${keys.accountId}/ai/run/${model.model}`, {
      method: "POST",
      headers: { authorization: `Bearer ${keys.token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      ...(signal === undefined ? {} : { signal }),
    });
    text = await response.text();
  } catch {
    return null;
  }
  const envelope = jsonOf(text);
  if (response.ok && envelope["success"] === true) return { result: objectOf(envelope["result"]) };
  const [error] = Array.isArray(envelope["errors"]) ? envelope["errors"].map(objectOf) : [];
  const { code, message } = error ?? {};
  return {
    status: response.status,
    ...(typeof code === "number" && Number.isInteger(code) && code >= 0 && code <= MAX_CODE ? { code } : {}),
    unmet: typeof message === "string" && /JSON Mode couldn't be met/iu.test(message),
  };
}

/** Why a model ended without an answer, as OpenAI's shape names it: what a failure's code may repeat. */
const ENDINGS: readonly unknown[] = ["stop", "length", "content_filter", "tool_calls"];

/**
 * What the model answered, wherever this result keeps it. Cloudflare's page for the language model says
 * `response`, but some models are answered in OpenAI's shape (docs/LIMITATIONS.md, 2026-12-22), so
 * `choices[0].message.content` is read first and `response` when it's missing or empty, as Cloudflare's own
 * client does (`workers-ai-provider` 4.0.1). JSON Mode can give the object it read instead of its text.
 * Without either, the failure's code says what the result held: no message and no `response` (`_shape`), a
 * `response` of null (`_null`), or a message without its content, by why the model ended.
 */
function answerIn({ choices, response }: Json): string {
  const [choice] = Array.isArray(choices) ? choices.map(objectOf) : [];
  const message = choice?.["message"];
  const content = objectOf(message)["content"];
  const given = content === "" ? (response ?? content) : (content ?? response);
  if (typeof given === "string") return given;
  if (given != null) return JSON.stringify(given);
  if (message == null) throw new ModelFailure("error", response === null ? "no_answer_null" : "no_answer_shape");
  const ending = choice?.["finish_reason"];
  throw new ModelFailure("error", ENDINGS.includes(ending) ? `no_answer_${String(ending)}` : "no_answer");
}

/**
 * How each language candidate is held to an answer's shape and to its longest, by the parameters its own page on
 * Workers AI lists (read on 23 December 2026): each of the three takes them another way. Gemma thinks before it
 * answers unless told not to, and its thoughts would count in the longest.
 */
const HOLDS: Readonly<Record<string, (shape: TObject, longest: number) => Json>> = {
  "@cf/ibm-granite/granite-4.0-h-micro": (shape, longest) => ({
    response_format: { type: "json_schema", json_schema: shape },
    max_tokens: longest,
  }),
  "@cf/google/gemma-4-26b-a4b-it": (shape, longest) => ({
    response_format: { type: "json_schema", json_schema: { name: "answer", schema: shape } },
    max_completion_tokens: longest,
    chat_template_kwargs: { enable_thinking: false },
  }),
  "@cf/mistralai/mistral-small-3.1-24b-instruct": (shape, longest) => ({
    guided_json: shape,
    max_tokens: longest,
  }),
};

/** The language role on Workers AI: `model`, one of `HOLDS`'s, called with `keys`. */
export function workersAiLanguage(
  model: ActiveModel,
  keys: WorkersAiKeys,
  fetcher: typeof fetch = fetch,
): LanguageAdapter {
  const holds = HOLDS[model.model];
  if (holds === undefined) throw new Error(`ai: how ${model.model} is asked for a shape isn't written`);
  return {
    model,
    async interpret(call, signal) {
      const messages = messagesOf(call);
      const came = await called(
        { model, keys, fetcher },
        { messages, ...holds(call.shape, longestOf(call.mode)), temperature: 0, stream: false },
        signal,
      );
      if (came === null) {
        throw signal?.aborted === true ? new ModelFailure("timeout", "timeout") : new ModelFailure("error", "network");
      }
      const given = messages.reduce((sum, { content }) => sum + content.length, 0);
      if (!("result" in came)) {
        // The model wrote nothing in the shape asked: its failure, not the provider's, so it's refused and repaired.
        if (came.unmet) return { text: "", inputTokens: Math.ceil(given / 2), outputTokens: longestOf(call.mode) };
        throw new ModelFailure("error", codeOf(came));
      }
      const text = answerIn(came.result);
      const usage = objectOf(came.result["usage"]);
      return {
        text,
        inputTokens: tokensOf(usage["prompt_tokens"], MAX_INPUT_TOKENS, given),
        outputTokens: tokensOf(usage["completion_tokens"], longestOf(call.mode), text.length),
      };
    },
  };
}

/**
 * What embeddinggemma reads before a text, by what the text is (its page on Workers AI). The kept vectors don't
 * say which prefix made them: another one means deleting this model's first (docs/plans/stage-2a-live.md
 * section 7).
 */
const PREFIXES: Readonly<Record<EmbeddingUse, string>> = {
  document: "title: none | text: ",
  query: "task: search result | query: ",
};

/** The embedding role on Workers AI: `model`, called with `keys`, one text a call. */
export function workersAiEmbedding(
  model: ActiveModel,
  keys: WorkersAiKeys,
  fetcher: typeof fetch = fetch,
): EmbeddingAdapter {
  return {
    model,
    async embed(text, use, signal) {
      const input = `${PREFIXES[use]}${text}`;
      const came = await called({ model, keys, fetcher }, { input, dimensions: DIMENSIONS }, signal);
      // Out of reach or too busy, another time may do; anything else is refused each time.
      if (came === null) throw new EmbeddingFailure("provider_unavailable");
      if (!("result" in came)) {
        const busy = came.status === 408 || came.status === 429 || came.status >= 500;
        throw new EmbeddingFailure(busy ? "provider_unavailable" : "provider_refused");
      }
      const { data } = came.result;
      const [made] = Array.isArray(data) ? data.map(objectOf) : [];
      return {
        // Checked by who asked (./embedding.ts `embedWithin`).
        vector: made?.["embedding"],
        inputTokens: tokensOf(objectOf(came.result["usage"])["prompt_tokens"], MAX_EMBEDDED_TOKENS, input.length),
      };
    },
  };
}

/** The speech role on Workers AI: `model`, called with `keys`, one recording a call, whole. */
export function workersAiSpeech(model: ActiveModel, keys: WorkersAiKeys, fetcher: typeof fetch = fetch): SpeechAdapter {
  return {
    model,
    async transcribe({ audio }, signal) {
      const came = await called(
        { model, keys, fetcher },
        // The words said, in French: never a translation (T70).
        { audio: Buffer.from(audio).toString("base64"), task: "transcribe", language: "fr" },
        signal,
      );
      if (came === null) {
        throw signal?.aborted === true
          ? new SpeechFailure("timeout", "timeout")
          : new SpeechFailure("error", "network");
      }
      if (!("result" in came)) throw new SpeechFailure("error", codeOf(came));
      const { text } = came.result;
      if (typeof text !== "string") throw new SpeechFailure("error", "no_answer");
      return { text };
    },
  };
}
