// A guard for T13 in the tests: nothing about a number, a code, a token, an installation or a
// challenge reaches the console. Every call's arguments are read as text, an Error's message and
// stack included (JSON alone turns an Error into "{}").
const LEVELS = ["log", "info", "warn", "error", "debug"] as const;

function asText(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ""}`;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, (_key, inner: unknown) => (inner instanceof Error ? asText(inner) : inner));
  } catch {
    return String(value);
  }
}

export function watchConsole() {
  for (const level of LEVELS) jest.spyOn(console, level).mockImplementation(() => undefined);
}

/** Fails if any secret appears in what the console was given since `watchConsole`. */
export function expectNothingSaid(secrets: readonly string[]) {
  for (const level of LEVELS) {
    const calls = (console[level] as jest.Mock).mock.calls as unknown[][];
    const said = calls.map((args) => args.map(asText).join(" ")).join("\n");
    for (const secret of secrets) expect(said).not.toContain(secret);
  }
}
