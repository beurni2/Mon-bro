# check=skip=FromPlatformFlagConstDisallowed
# The image of the API (docs/plans/stage-0-image.md; docs/TECH-DESIGN.md sections 1, 3 and 8;
# ADR-024), built from the repository's root: `docker build --file infra/api/Dockerfile .`, as
# `pnpm --filter @monbro/api build` does (services/api/scripts/image.ts). Its context is the allowlist
# beside it (Dockerfile.dockerignore). Node 26 runs the TypeScript as it is (type stripping), so there
# is no build step: the image is the production dependencies and the source. Adapted from Tadayo's
# Dockerfile (beurni2/tadayo at 9e4fda0, ADR-018), without its worker's privilege drop: Mon Bro's
# image runs one process, the API (ADR-024's `server.ts`), as `node` from the start. The worker
# joins it as a second command with its first job (ADR-024). Both stages are x86-64 Linux, as Fly's
# machines are, so the pnpm binary checked below is the one that runs, whatever builds the image.
#
# The base is a tag for the reader and a digest for the build, changed together, by hand, in a pull
# request of its own, when Node's patch moves or Docker rebuilds the tag for Debian's security
# fixes; its major is .nvmrc's. The pnpm version is the root
# package.json's `packageManager`, and its tarballs the ones pnpm-lock.yaml pins. All three are
# checked by services/api/src/image.test.ts. There is no `# syntax=` line: it would pull a floating
# frontend image at every build. The `# check=` line above, a parser directive that must come first,
# silences the builder's warning against a fixed `--platform`: the fixed platform is the point.
ARG NODE_IMAGE=node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389

FROM --platform=linux/amd64 ${NODE_IMAGE} AS deps
WORKDIR /app
# Node 26 ships no corepack, so pnpm comes from npm, at the version the repository pins, and only once
# its two tarballs are the ones pnpm-lock.yaml pins: `pnpm@12.26.0`, a wrapper, and
# `@pnpm/exe.linux-x64@12.26.0`, the binary. Both are checked against the lockfile's integrity, here in
# hexadecimal, then installed from the files with npm offline, so nothing the registry serves is taken
# on its own word. The install below runs that checked binary by its path, not the wrapper, whose
# install script npm may skip and whose fallback could fetch a binary the lockfile doesn't pin.
RUN npm pack --silent pnpm@12.26.0 @pnpm/exe.linux-x64@12.26.0 > /dev/null \
    && printf '%s\n' \
        "5b4e5e08e703dcbc8bfe091e747d1cf70b3449d96da39137b050cb4904f3eaa4ce3cf9e45fb09a3290a64f03d8e8b370f95b90ef9a937fd00fb39f83348345a9  pnpm-12.26.0.tgz" \
        "31988c493902f1bb87dc419f903a28b5cd96bc4ff9b54cd786b33a855702803592ed66d4ec079f8cb029ee1123070ef813cf095e0969eddf80d0149b46df75c8  pnpm-exe.linux-x64-12.26.0.tgz" \
        | sha512sum --check --strict --quiet \
    && npm install --global --offline ./pnpm-12.26.0.tgz ./pnpm-exe.linux-x64-12.26.0.tgz \
    && rm pnpm-12.26.0.tgz pnpm-exe.linux-x64-12.26.0.tgz
# The workspace's files and the manifests of the API and the workspace packages it needs: pnpm installs
# from the lockfile those two alone, without the other packages' folders.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY services/api/package.json services/api/
# Only what the API needs to run: no dev tools, no Prism, no tests.
RUN /usr/local/lib/node_modules/@pnpm/exe.linux-x64/pnpm install --frozen-lockfile --prod --filter "@monbro/api..."

FROM --platform=linux/amd64 ${NODE_IMAGE}
ENV NODE_ENV=production
WORKDIR /app
# The manifests and node_modules as pnpm laid them: its symlinks are what make a workspace import
# resolve, to a folder outside node_modules, where Node strips types.
COPY --from=deps /app/ ./
# The source of what runs and what it reads: the contract's error messages are a JSON file beside it;
# the domain's shared rules (a phone number in published text, T13) are TypeScript alone.
COPY packages/contracts/src packages/contracts/src
COPY packages/contracts/strings packages/contracts/strings
COPY packages/domain/src packages/domain/src
COPY services/api/src services/api/src
# Everything above belongs to root, so the API can change none of it.
USER node
WORKDIR /app/services/api
EXPOSE 8080
CMD ["node", "--disable-sigusr1", "src/server.ts"]
