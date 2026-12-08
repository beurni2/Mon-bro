# check=skip=FromPlatformFlagConstDisallowed
# The image of Founder Studio (S01 to S14) (docs/plans/stage-0-deploy.md section 2; docs/TECH-DESIGN.md sections 1, 3
# and 8), built from the repository's root: `docker build --file infra/studio/Dockerfile .`, as `ops
# deploy` does (tools/ops/src/deploy.ts), which then checks it (tools/ops/src/web-image.ts). Its
# context is the allowlist beside it (Dockerfile.dockerignore). Next's standalone output
# (apps/studio/next.config.ts) is the whole of what runs: the server, the files it traced, and the
# public and static files copied beside it, with no dependency installed in the image. Same base,
# platform and checked pnpm as the API's image (infra/api/Dockerfile), whose comments say why; the
# `# check=` line above silences the builder's warning against a fixed `--platform`.
ARG NODE_IMAGE=node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389

FROM --platform=linux/amd64 ${NODE_IMAGE} AS build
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
# The workspace's files and the manifests of the app and the workspace packages it builds with,
# with the root's, whose TypeScript and Node types the build's type check uses.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/domain/package.json packages/domain/
COPY apps/studio/package.json apps/studio/
RUN /usr/local/lib/node_modules/@pnpm/exe.linux-x64/pnpm install --frozen-lockfile --filter monbro --filter "@monbro/studio..."
# The sources the build reads, each tracked by git: no test, no test configuration, no dotfile (the
# allowlist). next-env.d.ts is git-ignored, so `next build` writes it here.
COPY packages/contracts/src packages/contracts/src
COPY packages/contracts/strings packages/contracts/strings
COPY packages/design-tokens/generated packages/design-tokens/generated
COPY packages/domain/src packages/domain/src
COPY apps/studio/next.config.ts apps/studio/next.config.ts
COPY apps/studio/tsconfig.json apps/studio/tsconfig.json
COPY apps/studio/proxy.ts apps/studio/proxy.ts
COPY apps/studio/instrumentation.ts apps/studio/instrumentation.ts
COPY apps/studio/app apps/studio/app
COPY apps/studio/public apps/studio/public
COPY apps/studio/src apps/studio/src
COPY apps/studio/strings apps/studio/strings
# The build, then what server.js serves beside it. No `.env` reaches the context, so none is copied
# into the output; the find makes sure.
RUN /usr/local/lib/node_modules/@pnpm/exe.linux-x64/pnpm --filter @monbro/studio build \
    && cp -R apps/studio/public apps/studio/.next/standalone/apps/studio/public \
    && cp -R apps/studio/.next/static apps/studio/.next/standalone/apps/studio/.next/static \
    && find apps/studio/.next/standalone -name '.env*' -exec rm -f {} +

FROM --platform=linux/amd64 ${NODE_IMAGE}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
# Everything belongs to root, so the server can change none of it.
COPY --from=build /app/apps/studio/.next/standalone ./
USER node
WORKDIR /app/apps/studio
EXPOSE 3000
# `--disable-sigusr1` keeps a signal from opening Node's inspector (docs/plans/stage-0-image.md).
CMD ["node", "--disable-sigusr1", "server.js"]
