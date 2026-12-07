// The steps a sign-in cell takes before its own request (asking for a code, verifying it with
// `client: studio`), through the cell's `inject`, so their answers are scanned and their log lines
// are the run's too.
import type { Inject } from "./matrix.ts";
import type { PlantedWorld, Sentinel, World } from "./world.ts";

/** The world the API's own matrix runs in; a synthetic world has no sign-in to make. */
export function planted(world: World): PlantedWorld {
  if (!("staff" in world)) throw new Error("privacy: this row needs the API's own world (plantWorld)");
  return world as PlantedWorld;
}

/** A value no answer and no log line may carry. */
export function hidden(label: string, value: string): Sentinel {
  return { label, forms: [value], visibleTo: [] };
}

async function post(
  inject: Inject,
  url: `/v1/${string}`,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const answer = await inject({ method: "POST", url, payload });
  if (answer.statusCode >= 300) throw new Error(`privacy: a step at ${url} answered ${String(answer.statusCode)}`);
  return answer.json<Record<string, unknown>>();
}

/** Asks for a code for `phone` from `installation`, and answers the challenge. */
export async function askCode(inject: Inject, phone: string, installation: string): Promise<string> {
  const body = await post(inject, "/v1/auth/code", { phone, installation_id: installation });
  return body["challenge_id"] as string;
}

/** Signs `phone` (staff) in with `client: studio` from `installation`, and answers the second factor's token. */
export async function studioToken(
  inject: Inject,
  world: PlantedWorld,
  phone: string,
  installation: string,
): Promise<string> {
  const challenge = await askCode(inject, phone, installation);
  const body = await post(inject, "/v1/auth/verify", {
    challenge_id: challenge,
    code: world.code(phone),
    installation_id: installation,
    client: "studio",
  });
  return body["second_factor_token"] as string;
}
