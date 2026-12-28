// The files that make the API's image, read as files (docs/plans/stage-0-image.md; ADR-024; T57):
// infra/api/Dockerfile and its allowlist, Dockerfile.dockerignore. Checked against what the
// repository says elsewhere: the Node and pnpm it pins, the packages the API needs, and the files
// their code reads. The image itself is built and checked by `ci`'s `web` step (scripts/image.ts).
// Adapted from Tadayo's tools/ops/src/deploy-files.test.ts (beurni2/tadayo at 9e4fda0, ADR-018).

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { devToolPaths, pinnedNode, strayFiles } from "../scripts/image.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const DOCKERFILE = "infra/api/Dockerfile";
const IGNORE = "infra/api/Dockerfile.dockerignore";
const INSTALL =
  '/usr/local/lib/node_modules/@pnpm/exe.linux-x64/pnpm install --frozen-lockfile --prod --filter "@monbro/api..."';

interface Instruction {
  readonly name: string;
  readonly args: string;
}

/** The Dockerfile's instructions, comments dropped and continued lines joined with one space. */
function dockerfile(): Instruction[] {
  const instructions: Instruction[] = [];
  let pending = "";
  for (const raw of read(DOCKERFILE).split("\n")) {
    const line = raw.trim();
    if (pending === "" && (line === "" || line.startsWith("#"))) continue;
    const joined = pending + line;
    if (joined.endsWith("\\")) {
      pending = `${joined.slice(0, -1)} `;
      continue;
    }
    pending = "";
    const [name = "", ...rest] = joined.split(/\s+/);
    instructions.push({ name: name.toUpperCase(), args: rest.join(" ") });
  }
  return instructions;
}

/** The instructions of each stage, in order: the first builds node_modules, the last is the image. */
function stages(): Instruction[][] {
  const found: Instruction[][] = [];
  for (const instruction of dockerfile()) {
    if (instruction.name === "FROM") found.push([]);
    found.at(-1)?.push(instruction);
  }
  return found;
}

interface Copy {
  readonly from: string | undefined;
  readonly sources: string[];
  readonly destination: string;
}

function copies(stage: Instruction[]): Copy[] {
  return stage
    .filter((instruction) => instruction.name === "COPY")
    .map((instruction) => {
      const words = instruction.args.split(" ");
      const from = words[0]?.startsWith("--from=") ? words.shift()?.slice("--from=".length) : undefined;
      const destination = words.pop() ?? "";
      return { from, sources: words, destination };
    });
}

interface Manifest {
  readonly name: string;
  readonly dependencies: Record<string, string>;
}

/** The workspace's packages by folder, from pnpm-workspace.yaml's `packages`. */
function workspace(): Map<string, Manifest> {
  const patterns = [...read("pnpm-workspace.yaml").matchAll(/^ {2}- (\S+)$/gm)].map((match) => match[1] ?? "");
  const folders = patterns.flatMap((pattern) =>
    pattern.endsWith("/*")
      ? readdirSync(join(ROOT, pattern.slice(0, -2)))
          .map((name) => `${pattern.slice(0, -2)}/${name}`)
          .filter((folder) => existsSync(join(ROOT, folder, "package.json")))
      : [pattern],
  );
  return new Map(
    folders.map((folder) => {
      const manifest = JSON.parse(read(`${folder}/package.json`)) as Partial<Manifest>;
      return [folder, { name: String(manifest.name), dependencies: manifest.dependencies ?? {} }];
    }),
  );
}

/** The folders of @monbro/api and of every workspace package it needs at run time, transitively. */
function needed(): string[] {
  const packages = workspace();
  const byName = new Map([...packages].map(([folder, manifest]) => [manifest.name, folder]));
  const found = new Set<string>();
  const visit = (name: string) => {
    const folder = byName.get(name);
    expect(folder, name).toBeDefined();
    if (folder === undefined || found.has(folder)) return;
    found.add(folder);
    const manifest = packages.get(folder);
    for (const [dependency, version] of Object.entries(manifest?.dependencies ?? {})) {
      if (version.startsWith("workspace:")) visit(dependency);
    }
  };
  visit("@monbro/api");
  return [...found].sort();
}

const rules = () =>
  read(IGNORE)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
const allowed = () =>
  rules()
    .filter((rule) => rule.startsWith("!"))
    .map((rule) => rule.slice(1));

/** Every file under a folder of the repository, as paths from the root. */
function files(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .map((path) => `${folder}/${path}`)
    .filter((path) => statSync(join(ROOT, path)).isFile());
}

describe("Dockerfile", () => {
  it("has one base, pinned by digest, at .nvmrc's major, for both stages", () => {
    const args = dockerfile().filter((instruction) => instruction.name === "ARG");
    expect(args).toHaveLength(1);
    expect(args[0]?.args).toMatch(/^NODE_IMAGE=node:\d+\.\d+\.\d+-trixie-slim@sha256:[0-9a-f]{64}$/);
    const version = pinnedNode(read(DOCKERFILE));
    // .nvmrc names a major (ci and the workflows take the release of it their runner holds, which can
    // be an older one); the image moves by hand.
    expect(version.split(".")[0]).toBe(read(".nvmrc").trim());
    // x86-64 Linux, as Fly's machines are, so the checked pnpm binary is the one that runs.
    expect(stages().map((stage) => stage[0]?.args)).toEqual([
      "--platform=linux/amd64 ${NODE_IMAGE} AS deps",
      "--platform=linux/amd64 ${NODE_IMAGE}",
    ]);
  });

  it("installs pnpm and its x86-64 Linux binary only from the tarballs the lockfile pins, and runs nothing else but the frozen install", () => {
    const manifest = JSON.parse(read("package.json")) as { packageManager?: string };
    const version = /^pnpm@(\d+\.\d+\.\d+)$/.exec(String(manifest.packageManager))?.[1];
    expect(version).toBeDefined();
    const lockfile = read("pnpm-lock.yaml");
    // pnpm-lock.yaml's own record of pnpm (its importer's `packageManagerDependencies`), as hexadecimal.
    const integrity = (name: string): string => {
      const key = name.startsWith("@") ? `'${name}@${String(version)}'` : `${name}@${String(version)}`;
      const escaped = key.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
      const locked = new RegExp(
        `^ {2}${escaped}:\\n {4}resolution: \\{integrity: sha512-([A-Za-z0-9+/=]+)\\}`,
        "m",
      ).exec(lockfile)?.[1];
      expect(locked, name).toBeDefined();
      const hex = Buffer.from(String(locked), "base64").toString("hex");
      expect(hex, name).toMatch(/^[0-9a-f]{128}$/);
      return hex;
    };
    const wrapper = `pnpm-${String(version)}.tgz`;
    const binary = `pnpm-exe.linux-x64-${String(version)}.tgz`;
    // The parser joins words with one space; the file keeps sha512sum's own two-space form.
    expect(read(DOCKERFILE)).toContain(
      `"${integrity("pnpm")}  ${wrapper}" \\\n        "${integrity("@pnpm/exe.linux-x64")}  ${binary}"`,
    );
    const runs = stages().map((stage) =>
      stage.filter((instruction) => instruction.name === "RUN").map((instruction) => instruction.args),
    );
    expect(runs).toEqual([
      [
        `npm pack --silent pnpm@${String(version)} @pnpm/exe.linux-x64@${String(version)} > /dev/null ` +
          `&& printf '%s\\n' "${integrity("pnpm")} ${wrapper}" "${integrity("@pnpm/exe.linux-x64")} ${binary}" ` +
          `| sha512sum --check --strict --quiet ` +
          `&& npm install --global --offline ./${wrapper} ./${binary} && rm ${wrapper} ${binary}`,
        INSTALL,
      ],
      // The image itself runs nothing as it's built.
      [],
    ]);
  });

  it("copies the workspace's files and the manifests of the API and the packages it needs before it installs", () => {
    const [deps = []] = stages();
    const names = deps.map((instruction) => instruction.name);
    const install = deps.findIndex((instruction) => instruction.name === "RUN" && instruction.args === INSTALL);
    expect(install).toBeGreaterThan(0);
    // Every manifest is in place before the install reads them, and nothing is copied after it.
    expect(names.lastIndexOf("COPY")).toBeLessThan(install);
    expect(names.indexOf("COPY")).toBeGreaterThan(names.indexOf("RUN"));
    const sources = copies(deps).flatMap((copy) => copy.sources);
    expect(sources).toEqual([
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      ...needed()
        .filter((folder) => folder !== "services/api")
        .map((folder) => `${folder}/package.json`),
      "services/api/package.json",
    ]);
  });

  it("copies into the image pnpm's tree once, then each needed package's source and the files it reads, each to its own place", () => {
    const image = stages().at(-1) ?? [];
    const copied = copies(image);
    expect(copied[0]).toEqual({ from: "deps", sources: ["/app/"], destination: "./" });
    const own = copied.slice(1);
    expect(own.every((copy) => copy.from === undefined && copy.sources.length === 1)).toBe(true);
    for (const copy of own) expect(copy.destination, copy.sources[0]).toBe(copy.sources[0]);
    const sources = own.map((copy) => copy.sources[0] ?? "");
    // Each needed package's `src`, and nothing from a package the API doesn't need.
    for (const folder of needed()) expect(sources, folder).toContain(`${folder}/src`);
    for (const source of sources) {
      expect(
        needed().some((folder) => source.startsWith(`${folder}/`)),
        source,
      ).toBe(true);
    }
  });

  it("brings every file the copied code imports by a relative path, outside tests and their doubles", () => {
    const image = stages().at(-1) ?? [];
    const sources = copies(image)
      .slice(1)
      .map((copy) => copy.sources[0] ?? "");
    const inImage = (path: string) => sources.some((source) => path === source || path.startsWith(`${source}/`));
    const code = sources
      .filter((source) => source.endsWith("/src"))
      .flatMap(files)
      .filter((path) => path.endsWith(".ts") && !path.endsWith(".test.ts") && !path.endsWith("/testing.ts"));
    expect(code.length).toBeGreaterThan(20);
    for (const path of code) {
      // `from "…"`, `import("…")` and a bare `import "…"` for a module's side effects.
      for (const match of read(path).matchAll(/(?:from|import\(|import)\s*"(\.{1,2}\/[^"]+)"/g)) {
        const target = relative(ROOT, resolve(ROOT, dirname(path), match[1] ?? ""));
        expect(inImage(target), `${path} imports ${String(match[1])}`).toBe(true);
        // A test double imported by served code would be left out of the image, and the API wouldn't start.
        expect(target.endsWith("/testing.ts"), `${path} imports ${target}`).toBe(false);
      }
    }
  });

  it("has exactly the instructions each stage needs, in order", () => {
    // A new instruction (an ADD, a HEALTHCHECK, an ENTRYPOINT, a second RUN) must come with a test.
    expect(stages().map((stage) => stage.map((instruction) => instruction.name))).toEqual([
      ["FROM", "WORKDIR", "RUN", "COPY", "COPY", "COPY", "COPY", "RUN"],
      ["FROM", "ENV", "WORKDIR", "COPY", "COPY", "COPY", "COPY", "COPY", "USER", "WORKDIR", "EXPOSE", "CMD"],
    ]);
    expect(dockerfile()[0]?.name).toBe("ARG");
  });

  it("runs the API as node, in production, from its folder, with the command a bare run starts", () => {
    const image = stages().at(-1) ?? [];
    const names = image.map((instruction) => instruction.name);
    // USER after the last COPY: everything copied belongs to root, which the API isn't.
    expect(names.lastIndexOf("USER")).toBeGreaterThan(names.lastIndexOf("COPY"));
    expect(image.filter((instruction) => instruction.name === "USER").map((instruction) => instruction.args)).toEqual([
      "node",
    ]);
    expect(image.filter((instruction) => instruction.name === "ENV").map((instruction) => instruction.args)).toEqual([
      "NODE_ENV=production",
    ]);
    expect(image.filter((instruction) => instruction.name === "WORKDIR").at(-1)?.args).toBe("/app/services/api");
    const command = JSON.parse(image.find((instruction) => instruction.name === "CMD")?.args ?? "[]") as string[];
    expect(command).toEqual(["node", "--disable-sigusr1", "src/server.ts"]);
    expect(existsSync(join(ROOT, "services/api/src/server.ts"))).toBe(true);
    // server.ts listens on PORT, 8080 unless set.
    expect(read("services/api/src/server.ts")).toContain('process.env["PORT"] ?? "8080"');
    // No ENTRYPOINT of its own: the base's docker-entrypoint.sh runs the command (scripts/image.ts checks it).
    expect(names).not.toContain("ENTRYPOINT");
    expect(image.filter((instruction) => instruction.name === "EXPOSE").map((instruction) => instruction.args)).toEqual(
      ["8080"],
    );
  });

  it("names no secret, key, password or environment file in what it sets or copies, and adds nothing from outside", () => {
    const secretLike =
      /(SECRET|TOKEN|PASSWORD|API_?KEY|SERVICE_?KEY|SESSION_KEY|TOTP_KEY|PICKUP_KEY|DATABASE_URL|DEV_TEST_CODES|\.env\b|\.pem\b|id_rsa)/i;
    for (const instruction of dockerfile()) {
      expect(`${instruction.name} ${instruction.args}`).not.toMatch(secretLike);
    }
    expect(dockerfile().some((instruction) => instruction.name === "ADD")).toBe(false);
  });

  it("is what services/api's `build` script builds and checks", () => {
    const manifest = JSON.parse(read("services/api/package.json")) as { scripts?: Record<string, string> };
    expect(manifest.scripts?.["build"]).toBe("node scripts/image.ts");
    expect(read("services/api/scripts/image.ts")).toContain(`const DOCKERFILE = "${DOCKERFILE}";`);
  });
});

describe("Dockerfile.dockerignore", () => {
  it("is an allowlist: everything out, then exactly what the Dockerfile copies, then tests, their doubles, node_modules and dotfiles", () => {
    const copied = stages()
      .flatMap(copies)
      .filter((copy) => copy.from === undefined)
      .flatMap((copy) => copy.sources);
    expect([...allowed()].sort()).toEqual([...new Set(copied)].sort());
    expect(new Set(allowed()).size).toBe(allowed().length);
    // Everything out first, and no exclusion after the allowlist but the last five.
    expect(rules()).toEqual([
      "*",
      ...allowed().map((path) => `!${path}`),
      "**/*.test.ts",
      "**/testing.ts",
      "**/*.py",
      "**/node_modules",
      "**/.*",
    ]);
  });

  it("lets nothing of the repository's records, renders, history, migrations or secrets in", () => {
    for (const forbidden of [
      ".git",
      "docs",
      "design",
      "db",
      "tests",
      "apps",
      "tools",
      "infra",
      ".github",
      ".claude",
      ".env",
    ]) {
      expect(
        allowed().some((path) => path === forbidden || path.startsWith(`${forbidden}/`) || path.includes("*")),
        forbidden,
      ).toBe(false);
    }
  });

  it("sits beside the Dockerfile, named after it, where Docker's builder reads it in place of the root's", () => {
    expect(IGNORE).toBe(`${DOCKERFILE}.dockerignore`);
    expect(existsSync(join(ROOT, IGNORE))).toBe(true);
  });

  it("has a root .dockerignore that lets nothing in, for a builder that reads only the root's", () => {
    const root = read(".dockerignore")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("#"));
    expect(root).toEqual(["*"]);
  });
});

describe("strayFiles", () => {
  it("finds what isn't TypeScript, JSON, YAML, a synthetic recording or Supabase's pinned root, and any dotfile, in the image's listing", () => {
    expect(
      strayFiles(
        [
          "/app/services/api/src/server.ts",
          "/app/packages/contracts/strings/fr.json",
          "/app/pnpm-workspace.yaml",
          "/app/services/api/src/db/supabase-root-2021.crt",
          "/app/services/api/src/ai/eval/recordings/spoken-001.m4a",
          "/app/services/api/src/ai/eval/recordings/other.m4a",
          "/app/services/api/src/voice/spoken-001.m4a",
          "/app/services/api/src/db/other.crt",
          "/app/services/api/src/.env",
          "/app/services/api/src/notes.md",
          "/app/packages/contracts/src/.hidden/x.ts",
          "",
        ].join("\n"),
      ),
    ).toEqual([
      "/app/services/api/src/ai/eval/recordings/other.m4a",
      "/app/services/api/src/voice/spoken-001.m4a",
      "/app/services/api/src/db/other.crt",
      "/app/services/api/src/.env",
      "/app/services/api/src/notes.md",
      "/app/packages/contracts/src/.hidden/x.ts",
    ]);
  });
});

describe("devToolPaths", () => {
  it("looks for each dev tool as pnpm stores it and under its own name, in every node_modules folder", () => {
    const paths = devToolPaths();
    for (const pattern of [
      "-path '*/node_modules/vitest'",
      "-path '*/node_modules/.pnpm/vitest@*'",
      "-path '*/node_modules/@types'",
      "-path '*/node_modules/.pnpm/@types+*'",
      "-path '*/node_modules/typescript'",
      "-path '*/node_modules/.pnpm/@stoplight+*'",
    ]) {
      expect(paths).toContain(pattern);
    }
  });
});
