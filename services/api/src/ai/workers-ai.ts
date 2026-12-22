// Cloudflare Workers AI's adapter for the language role (ADR-047; ai §2.2, §12, §15.3; FQ59, FQ93; T8, T13,
// T57, T67, T68; docs/plans/stage-2a-live.md section 3), through its REST API. The worker makes it on `dev`
// for the evaluation alone (../worker.ts; FQ103); the server the app talks to never does. A call
// carries what `LanguageCall` holds and nothing else: the instructions as the system's message, the context
// as the user's, so the words stay data, and a repair's problems. No other try is made and no redirect
// followed. A failure is named by a code made here, never by what Cloudflare said, and no error or line holds
// the account, the token, a context or an answer.

import type { EvaluatedModels } from "./eval/run.ts";
import { ModelFailure, type LanguageAdapter, type LanguageCall } from "./language.ts";
import { EVALUATED_MODELS, type ActiveModel } from "./models.ts";
import { repairOf } from "./prompts.ts";
import { RESPONSES } from "./responses.ts";

/** The longest answer, in tokens: ai §2.2's first cap. */
export const MAX_OUTPUT_TOKENS = 256;
/** The most a call can be given: granite-4.0-h-micro's context window. */
const MAX_INPUT_TOKENS = 131_000;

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
export function evaluatedModels(env: Readonly<Record<string, string | undefined>>): EvaluatedModels | undefined {
  const keys = workersAiKeys(env);
  return keys === undefined ? undefined : { language: workersAiLanguage(EVALUATED_MODELS.language, keys) };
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

/** What the model reads: the instructions, then the context as data, then what a last answer got wrong. */
const messagesOf = ({ instructions, context, problems }: LanguageCall) => [
  { role: "system", content: instructions },
  { role: "user", content: context },
  ...(problems === undefined ? [] : [{ role: "user", content: repairOf(problems) }]),
];

/**
 * `counted`, when it's from 1 to `most`; else a token for two characters, about twice what a text has.
 * Cloudflare's own default is 0, so a count of none is no count (T69).
 */
const tokensOf = (counted: unknown, most: number, characters: number): number =>
  typeof counted === "number" && Number.isSafeInteger(counted) && counted > 0 && counted <= most
    ? counted
    : Math.ceil(characters / 2);

/** `model` on Workers AI, called with `keys`. */
export function workersAiLanguage(
  model: ActiveModel,
  keys: WorkersAiKeys,
  fetcher: typeof fetch = fetch,
): LanguageAdapter {
  const url = `https://api.cloudflare.com/client/v4/accounts/${keys.accountId}/ai/run/${model.model}`;
  const answered = async (body: string, signal: AbortSignal | undefined) => {
    try {
      const response = await fetcher(url, {
        method: "POST",
        headers: { authorization: `Bearer ${keys.token}`, "content-type": "application/json" },
        body,
        redirect: "error",
        ...(signal === undefined ? {} : { signal }),
      });
      return { status: response.status, ok: response.ok, body: await response.text() };
    } catch {
      throw signal?.aborted === true ? new ModelFailure("timeout", "timeout") : new ModelFailure("error", "network");
    }
  };
  return {
    model,
    async interpret(call, signal) {
      const messages = messagesOf(call);
      const body = JSON.stringify({
        messages,
        response_format: { type: "json_schema", json_schema: RESPONSES[call.mode] },
        temperature: 0,
        max_tokens: MAX_OUTPUT_TOKENS,
        stream: false,
      });
      const { status, ok, body: answer } = await answered(body, signal);
      const envelope = jsonOf(answer);
      const given = messages.reduce((sum, { content }) => sum + content.length, 0);
      if (!ok || envelope["success"] !== true) {
        const [error] = Array.isArray(envelope["errors"]) ? envelope["errors"].map(objectOf) : [];
        // The model wrote nothing in the shape asked: its failure, not the provider's, so it's refused and repaired.
        if (/JSON Mode couldn't be met/iu.test(String(error?.["message"]))) {
          return { text: "", inputTokens: Math.ceil(given / 2), outputTokens: MAX_OUTPUT_TOKENS };
        }
        const code = error?.["code"];
        const named = typeof code === "number" && Number.isSafeInteger(code) && code >= 0 ? `_${String(code)}` : "";
        throw new ModelFailure("error", `http_${String(status)}${named}`);
      }
      const result = objectOf(envelope["result"]);
      const response = result["response"];
      // JSON Mode gives the object it read; without it, the model's own text.
      const text = typeof response === "string" ? response : response == null ? undefined : JSON.stringify(response);
      if (text === undefined) throw new ModelFailure("error", "no_answer");
      const usage = objectOf(result["usage"]);
      return {
        text,
        inputTokens: tokensOf(usage["prompt_tokens"], MAX_INPUT_TOKENS, given),
        outputTokens: tokensOf(usage["completion_tokens"], MAX_OUTPUT_TOKENS, text.length),
      };
    },
  };
}
