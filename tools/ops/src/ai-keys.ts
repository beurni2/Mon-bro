// `ops ai-keys`: the Cloudflare account id and API token that dev's live models are called with, checked
// against Workers AI and staged on the API's Fly app (FQ59; ADR-047; docs/plans/stage-2a-api.md section
// 10). The founder puts both in GitHub's `dev` environment, and they reach Fly from there alone, as
// DEV_TEST_CODES does. The check lists models, which sends no text and costs nothing: it proves the
// account, the token and its reading of Workers AI, not that it may run a model, which the evaluation's
// first call tells. No line carries either value, nor what Cloudflare said (T57).

import { isAccountId, isApiToken, type WorkersAiKeys } from "@monbro/api";
import { OpsError } from "./ops-error.ts";
import { askStorage } from "./storage.ts";

/** Both values, which must be an account id and an API token; the errors quote neither. */
export function cloudflareKeys(accountId: string, token: string): WorkersAiKeys {
  if (!isAccountId(accountId)) {
    throw new OpsError("CLOUDFLARE_ACCOUNT_ID isn't a Cloudflare account id: 32 digits and letters a to f");
  }
  if (!isApiToken(token)) {
    throw new OpsError(
      "CLOUDFLARE_AI_TOKEN isn't a Cloudflare API token (cfut_… or cfat_…): make one for Workers AI alone, never the global API key",
    );
  }
  return { accountId, token };
}

/** Lists one of Workers AI's models with the keys: throws unless Cloudflare takes them. */
export async function checkCloudflareKeys(fetcher: typeof fetch, keys: WorkersAiKeys): Promise<void> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${keys.accountId}/ai/models/search?per_page=1`;
  // The same call as Storage's: no redirect followed, so the token never reaches another host.
  const reply = await askStorage(fetcher, url, { headers: { authorization: `Bearer ${keys.token}` } });
  if (reply === undefined) throw new OpsError("ai-keys: Cloudflare didn't answer; nothing was staged");
  const success = (reply.json as { readonly success?: unknown } | null | undefined)?.success;
  if (reply.status !== 200 || success !== true) {
    throw new OpsError(
      `ai-keys: Cloudflare refused the account id and the token together (status ${String(reply.status)}): the token needs Workers AI's Read and Edit on that account; nothing was staged`,
    );
  }
}
