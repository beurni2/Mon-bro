// The files `ops deploy` deploys with, read as files (docs/plans/stage-0-deploy.md sections 1, 2
// and 5): each app's infra/<app>/fly.toml against its image and the repository, and the site's and
// Studio's Dockerfiles and allowlists against the API's (whose own are read by
// services/api/src/image.test.ts) and the workspace. Adapted from Tadayo's
// tools/ops/src/deploy-files.test.ts (beurni2/tadayo at 9e4fda0, ADR-018).

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEALTH } from "./deploy.ts";
import { DEV_APPS, type DevApp } from "./environment.ts";
import { WEB_COMMAND } from "./web-image.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

type Value = string | number | boolean | readonly string[];
type Table = Record<string, Value>;

/**
 * The subset of TOML the three fly.toml files are written in: `[table]`, `[[array.of.tables]]` and
 * `key = value` with a plain string, an integer, a boolean or a one-line list of plain strings. Any
 * other line is refused, so a file that grows past the subset fails here rather than being read wrong.
 */
function flyToml(path: string): Map<string, Table[]> {
  const tables = new Map<string, Table[]>([["", [{}]]]);
  let current: Table = tables.get("")?.[0] ?? {};
  for (const [index, raw] of read(path).split("\n").entries()) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const header = /^(\[\[?)([a-z_.]+)(\]\]?)$/u.exec(line);
    if (header !== null) {
      const [, open, name = "", close] = header;
      const many = open === "[[";
      expect(close, `${path}:${String(index + 1)}`).toBe(many ? "]]" : "]");
      const found = tables.get(name) ?? [];
      expect(many || found.length === 0, `${path}: [${name}] twice`).toBe(true);
      current = {};
      found.push(current);
      tables.set(name, found);
      continue;
    }
    const pair =
      /^([A-Za-z_][A-Za-z0-9_]*) = (?:"([^"\\]*)"|(-?\d+)|(true|false)|\[((?:"[^"\\]*")(?:, "[^"\\]*")*)\])$/u.exec(
        line,
      );
    expect(pair, `${path}:${String(index + 1)} is outside the subset this test reads: ${line}`).not.toBeNull();
    const [, key = "", text, integer, flag, list] = pair ?? [];
    expect(current[key], `${path}: ${key} twice`).toBeUndefined();
    current[key] =
      list !== undefined
        ? list.split(", ").map((item) => item.slice(1, -1))
        : (text ?? (integer === undefined ? flag === "true" : Number(integer)));
  }
  return tables;
}

const one = (tables: Map<string, Table[]>, name: string): Table => {
  const found = tables.get(name) ?? [];
  expect(found, `[${name}]`).toHaveLength(1);
  return found[0] ?? {};
};

interface Instruction {
  readonly name: string;
  readonly args: string;
}

/** A Dockerfile's instructions, comments dropped and continued lines joined with one space. */
function dockerfile(path: string): Instruction[] {
  const instructions: Instruction[] = [];
  let pending = "";
  for (const raw of read(path).split("\n")) {
    const line = raw.trim();
    if (pending === "" && (line === "" || line.startsWith("#"))) continue;
    const joined = pending + line;
    if (joined.endsWith("\\")) {
      pending = `${joined.slice(0, -1)} `;
      continue;
    }
    pending = "";
    const [name = "", ...rest] = joined.split(/\s+/u);
    instructions.push({ name: name.toUpperCase(), args: rest.join(" ") });
  }
  return instructions;
}

function stages(path: string): Instruction[][] {
  const found: Instruction[][] = [];
  for (const instruction of dockerfile(path)) {
    if (instruction.name === "FROM") found.push([]);
    found.at(-1)?.push(instruction);
  }
  return found;
}

const named = (stage: Instruction[], name: string) =>
  stage.filter((instruction) => instruction.name === name).map((instruction) => instruction.args);

/** The sources of a stage's COPY instructions that take from the context (not `--from`). */
const contextSources = (stage: Instruction[]) =>
  named(stage, "COPY")
    .filter((args) => !args.startsWith("--from="))
    .flatMap((args) => args.split(" ").slice(0, -1));

/** The workspace packages an app builds with, by folder: its workspace dependencies of any kind, transitively. */
function buildsWith(app: "site" | "studio"): string[] {
  const folders = readdirSync(join(ROOT, "packages")).map((name) => `packages/${name}`);
  const byName = new Map(
    folders
      .filter((folder) => existsSync(join(ROOT, folder, "package.json")))
      .map((folder) => [(JSON.parse(read(`${folder}/package.json`)) as { name: string }).name, folder]),
  );
  const found = new Set<string>();
  const visit = (folder: string) => {
    const manifest = JSON.parse(read(`${folder}/package.json`)) as Record<string, Record<string, string> | undefined>;
    for (const kind of ["dependencies", "devDependencies"]) {
      for (const [name, version] of Object.entries(manifest[kind] ?? {})) {
        const dependency = byName.get(name);
        if (!version.startsWith("workspace:") || dependency === undefined || found.has(dependency)) continue;
        found.add(dependency);
        visit(dependency);
      }
    }
  };
  visit(`apps/${app}`);
  return [...found].sort();
}

const APPS: readonly DevApp[] = ["api", "site", "studio"];
const WEB = ["site", "studio"] as const;
/** The only settings a fly.toml may set, each public (T57); every secret was staged by `ops`. */
const ENV_ALLOWED: Readonly<Record<DevApp, readonly string[]>> = {
  api: ["MONBRO_ENV", "SUPABASE_URL", "MONBRO_API_URL"],
  site: ["MONBRO_API_URL", "SUPABASE_URL"],
  studio: ["MONBRO_API_URL", "SUPABASE_URL", "MONBRO_SITE_URL"],
};
const SECRET_LIKE = /KEY|TOKEN|SECRET|PASSWORD|DATABASE|CODES|PRIVATE/u;
const API_DOCKERFILE = "infra/api/Dockerfile";

/** The files git tracks: all a fresh checkout holds, and so all a deploy's context can read. */
const tracked = () =>
  execFileSync("git", ["-C", ROOT, "ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter((path) => path !== "");

describe.each(["api", "site", "studio"] as const)("infra/%s/Dockerfile's sources", (app) => {
  it("are each a file git tracks, or a folder holding one: a fresh checkout has nothing else", () => {
    const files = tracked();
    const sources = stages(`infra/${app}/Dockerfile`).flatMap(contextSources);
    expect(sources.length).toBeGreaterThan(5);
    for (const source of sources) {
      expect(files.includes(source) || files.some((path) => path.startsWith(`${source}/`)), source).toBe(true);
    }
  });
});

describe.each(APPS)("infra/%s/fly.toml", (app) => {
  const path = `infra/${app}/fly.toml`;
  const toml = () => flyToml(path);

  it("names the app ops made, in Paris, stopped by SIGTERM with time to finish, and nothing else at its top", () => {
    expect(one(toml(), "")).toEqual({
      app: DEV_APPS[app].name,
      primary_region: "cdg",
      kill_signal: "SIGTERM",
      kill_timeout: 30,
    });
    expect(one(toml(), "deploy")).toEqual({ strategy: "rolling" });
    expect(toml().get("vm")).toEqual([{ size: "shared-cpu-1x", memory: "512mb" }]);
  });

  it("builds nothing, runs the image's own command, and mounts nothing", () => {
    // The image comes from Fly's registry, pushed and checked by `ops deploy`.
    const sections = [...toml().keys()].sort();
    const expected = ["", "deploy", "http_service", "http_service.checks", "vm"];
    if (ENV_ALLOWED[app].length > 0) expected.push("env");
    if (app === "api") expected.push("processes");
    expect(sections).toEqual(expected.sort());
  });

  it("runs the API and its worker as two process groups of the one image, each with --disable-sigusr1, and serves only the API", () => {
    const service = one(toml(), "http_service");
    if (app !== "api") {
      expect(service["processes"]).toBeUndefined();
      return;
    }
    // A group's command takes the place of the image's CMD and keeps its entrypoint (Fly's docs,
    // "Run multiple process groups in an app"); `app` is the image's own command.
    const command = JSON.parse(/^CMD (\[.*\])$/mu.exec(read(API_DOCKERFILE))?.[1] ?? "null") as string[];
    expect(one(toml(), "processes")).toEqual({
      app: command.join(" "),
      worker: "node --disable-sigusr1 src/worker.ts",
    });
    expect(command).toEqual(["node", "--disable-sigusr1", "src/server.ts"]);
    expect(existsSync(join(ROOT, "services/api/src/worker.ts"))).toBe(true);
    expect(service["processes"]).toEqual(["app"]);
  });

  it("serves the port the image listens on, over HTTPS only, with one GET check of the path deploy asks after", () => {
    const service = one(toml(), "http_service");
    if (app === "api") {
      // server.ts listens on PORT or 8080, and neither the image nor fly.toml sets PORT.
      expect(read("services/api/src/server.ts")).toContain(`const port = Number(process.env["PORT"] ?? "8080");`);
      expect(named(stages(API_DOCKERFILE).at(-1) ?? [], "EXPOSE")).toEqual(["8080"]);
      expect(read(API_DOCKERFILE)).not.toMatch(/\bPORT=/u);
      expect(service["internal_port"]).toBe(8080);
    } else {
      const image = stages(`infra/${app}/Dockerfile`).at(-1) ?? [];
      expect(named(image, "EXPOSE")).toEqual(["3000"]);
      expect(named(image, "ENV").join(" ")).toContain("PORT=3000");
      expect(service["internal_port"]).toBe(3000);
    }
    expect(service["force_https"]).toBe(true);
    expect(toml().get("http_service.checks")).toEqual([
      {
        grace_period: "10s",
        interval: app === "api" ? "15s" : "30s",
        method: "GET",
        timeout: app === "api" ? "3s" : "5s",
        path: HEALTH[app],
      },
    ]);
  });

  it("checks a path that exists: the contract's health route, or a page of the app", () => {
    const exists = {
      api: () => read("packages/contracts/src/operations/identity.ts").includes(`path: "/v1/health",`),
      site: () => existsSync(join(ROOT, "apps/site/app/page.tsx")),
      studio: () => existsSync(join(ROOT, "apps/studio/app/connexion/page.tsx")),
    }[app];
    expect(exists()).toBe(true);
  });

  it("keeps one API Machine running, for Home's 3 seconds, and lets the web apps stop when idle", () => {
    const service = one(toml(), "http_service");
    expect(service).toMatchObject(
      app === "api"
        ? { auto_stop_machines: "off", auto_start_machines: true, min_machines_running: 1 }
        : { auto_stop_machines: "stop", auto_start_machines: true, min_machines_running: 0 },
    );
  });

  it("sets only public settings from its allowlist, none with a secret's kind of name", () => {
    const env = toml().get("env")?.[0] ?? {};
    expect(Object.keys(env)).toEqual(ENV_ALLOWED[app]);
    for (const name of Object.keys(env)) expect(name).not.toMatch(SECRET_LIKE);
    if (app === "api") expect(env["MONBRO_ENV"]).toBe("dev");
    // `dev`'s Supabase project, as tools/ci/ops_steps.py pins it: a public address, its ref public.
    // The site's and Studio's are the API's own, whose Storage host their CSP allows: W03's photos,
    // and S02's photo library (its signed uploads and reads, its public squares).
    const ref = /^DEV_PROJECT_REF = "([a-z]{20})"$/mu.exec(read("tools/ci/ops_steps.py"))?.[1];
    expect(env["SUPABASE_URL"]).toBe(`https://${ref ?? "(none)"}.supabase.co`);
    if (app === "site" || app === "studio") {
      const api = flyToml("infra/api/fly.toml").get("env")?.[0] ?? {};
      expect(env["SUPABASE_URL"]).toBe(api["SUPABASE_URL"]);
    }
    // The contract's `dev` server: the web apps' servers call it, and the API's worker sends it the simulated partner's
    // messages.
    const server = /servers: \[\s*\{ url: "([^"]+)"/u.exec(read("packages/contracts/src/document.ts"))?.[1];
    expect(env["MONBRO_API_URL"]).toBe(server);
    expect(server).toBe(`https://${DEV_APPS.api.name}.fly.dev`);
    // The public site's own app, which a shop's page in Studio links to (W03).
    if (app === "studio") expect(env["MONBRO_SITE_URL"]).toBe(`https://${DEV_APPS.site.name}.fly.dev`);
  });
});

describe.each(WEB)("infra/%s/Dockerfile", (app) => {
  const path = `infra/${app}/Dockerfile`;
  const [build = [], image = []] = stages(path);

  it("has the API's base, pinned by digest, for two x86-64 stages", () => {
    const api = dockerfile(API_DOCKERFILE).filter((instruction) => instruction.name === "ARG");
    expect(dockerfile(path).filter((instruction) => instruction.name === "ARG")).toEqual(api);
    expect(stages(path).map((stage) => stage[0]?.args)).toEqual([
      "--platform=linux/amd64 ${NODE_IMAGE} AS build",
      "--platform=linux/amd64 ${NODE_IMAGE}",
    ]);
  });

  it("installs the API's checked pnpm, then the app and the packages it builds with, frozen to the lockfile", () => {
    const apiRuns = named(stages(API_DOCKERFILE)[0] ?? [], "RUN");
    const runs = named(build, "RUN");
    expect(runs[0]).toBe(apiRuns[0]);
    expect(runs[1]).toBe(
      `/usr/local/lib/node_modules/@pnpm/exe.linux-x64/pnpm install --frozen-lockfile --filter monbro --filter "@monbro/${app}..."`,
    );
    expect(runs).toHaveLength(3);
    const install = build.findIndex((instruction) => instruction.args === runs[1]);
    const manifests = build
      .slice(0, install)
      .filter((instruction) => instruction.name === "COPY")
      .flatMap((instruction) => instruction.args.split(" ").slice(0, -1));
    expect(manifests).toEqual([
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "tsconfig.base.json",
      ...buildsWith(app).map((folder) => `${folder}/package.json`),
      `apps/${app}/package.json`,
    ]);
  });

  it("copies sources none of which is a test, a dotfile or a folder of installed packages", () => {
    for (const source of contextSources(build)) {
      expect(source).not.toMatch(/(^|\/)\.|\.test\.tsx?$|node_modules|e2e|playwright|vitest/u);
    }
    // Every workspace package the app builds with brings its sources.
    for (const folder of buildsWith(app)) {
      expect(
        contextSources(build).some((source) => source.startsWith(`${folder}/`) && !source.endsWith("package.json")),
        folder,
      ).toBe(true);
    }
  });

  it("builds the app, puts its public and static files beside the server, and leaves no .env in the output", () => {
    const standalone = `apps/${app}/.next/standalone`;
    expect(named(build, "RUN")[2]).toBe(
      `/usr/local/lib/node_modules/@pnpm/exe.linux-x64/pnpm --filter @monbro/${app} build ` +
        `&& cp -R apps/${app}/public ${standalone}/apps/${app}/public ` +
        `&& cp -R apps/${app}/.next/static ${standalone}/apps/${app}/.next/static ` +
        `&& find ${standalone} -name '.env*' -exec rm -f {} +`,
    );
  });

  it("runs Next's standalone server alone, as node, from files root owns, with production settings and no secret", () => {
    expect(image.map((instruction) => `${instruction.name} ${instruction.args}`)).toEqual([
      "FROM --platform=linux/amd64 ${NODE_IMAGE}",
      "ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0",
      "WORKDIR /app",
      `COPY --from=build /app/apps/${app}/.next/standalone ./`,
      "USER node",
      `WORKDIR /app/apps/${app}`,
      "EXPOSE 3000",
      `CMD ${JSON.stringify(WEB_COMMAND).replaceAll(",", ", ")}`,
    ]);
  });

  it("is built from an app whose next.config.ts asks for standalone output traced from the repository's root", () => {
    // The web lane's setting (apps/<app>/next.config.ts); the paths above depend on both.
    const config = read(`apps/${app}/next.config.ts`);
    expect(config).toMatch(/^\s*output: "standalone",$/mu);
    expect(config).toMatch(/^\s*outputFileTracingRoot: join\(import\.meta\.dirname, "\.\.\/\.\."\),$/mu);
  });
});

describe.each(WEB)("infra/%s/Dockerfile.dockerignore", (app) => {
  const rules = () =>
    read(`infra/${app}/Dockerfile.dockerignore`)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("#"));

  it("allows exactly what the Dockerfile copies, after refusing everything", () => {
    const sources = contextSources(stages(`infra/${app}/Dockerfile`)[0] ?? []);
    const allowed = rules()
      .filter((rule) => rule.startsWith("!"))
      .map((rule) => rule.slice(1));
    expect(rules()[0]).toBe("*");
    expect(allowed).toEqual(sources);
  });

  it("then drops tests, installed packages and every dotfile, even inside an allowed folder", () => {
    expect(rules().slice(-4)).toEqual(["**/*.test.ts", "**/*.test.tsx", "**/node_modules", "**/.*"]);
    expect(rules()).toHaveLength(1 + contextSources(stages(`infra/${app}/Dockerfile`)[0] ?? []).length + 4);
  });
});
