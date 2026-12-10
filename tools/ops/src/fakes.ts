// The doubles the `ops` tests give the scripts in place of the world: a recording `spawn` (for
// `flyctl` and `psql`) and a recording `fetch` (for Supabase). Each records what it was given and
// answers from a script of replies, so a test can show both what a script asked and what it made of
// the answer.

import type { Spawn, Spawned, SpawnOptions } from "./spawn.ts";

export interface SpawnCall {
  readonly command: string;
  readonly args: readonly string[];
  readonly options: SpawnOptions;
}

export const ok = (stdout = ""): Spawned => ({ code: 0, timedOut: false, stdout, stderr: "" });
export const failed = (stderr: string, code = 1): Spawned => ({ code, timedOut: false, stdout: "", stderr });

/** A `spawn` that records each call and answers with `reply(call)`. */
export function recordingSpawn(reply: (call: SpawnCall) => Spawned = () => ok()): {
  spawn: Spawn;
  calls: SpawnCall[];
} {
  const calls: SpawnCall[] = [];
  const spawn: Spawn = (command, args, options = {}) => {
    const call = { command, args: [...args], options };
    calls.push(call);
    return Promise.resolve(reply(call));
  };
  return { spawn, calls };
}

export interface FetchCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: string | undefined;
  /** A body sent as bytes (an object put in Storage), else undefined. */
  readonly bytes: Uint8Array | undefined;
  /** The call's redirect mode, as given: Storage's calls give "error". */
  readonly redirect: RequestInit["redirect"];
}

/** A fake's answer: a status, a JSON body or raw bytes (an object read from Storage), and headers. */
export interface FakeReply {
  readonly status: number;
  readonly json?: unknown;
  readonly bytes?: Uint8Array;
  readonly headers?: Record<string, string>;
}

/** A `fetch` that records each call and answers with `reply(call)`, or undefined for no answer. */
export function recordingFetch(reply: (call: FetchCall) => FakeReply | undefined): {
  fetch: typeof fetch;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  const fake: typeof fetch = (input, init) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const call: FetchCall = {
      url: input instanceof Request ? input.url : input.toString(),
      method: init?.method ?? "GET",
      headers,
      body: typeof init?.body === "string" ? init.body : undefined,
      bytes: init?.body instanceof Uint8Array ? new Uint8Array(init.body) : undefined,
      redirect: init?.redirect,
    };
    calls.push(call);
    const answer = reply(call);
    if (answer === undefined) return Promise.reject(new TypeError("fetch failed"));
    const body =
      answer.bytes !== undefined ? answer.bytes : answer.json === undefined ? "" : JSON.stringify(answer.json);
    return Promise.resolve(new Response(body, { status: answer.status, headers: answer.headers ?? {} }));
  };
  return { fetch: fake, calls };
}
